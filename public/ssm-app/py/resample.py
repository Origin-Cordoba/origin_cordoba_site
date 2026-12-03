"""Image resizing implemented by hand, for comparing methods in the report.

Every method is separable: a 1-D weight matrix per axis, then
    out = Wy @ image @ Wx^T
so the whole family (nearest, bilinear, bicubic, Lanczos, area, Gaussian) differs only
in how the weights are built.

Pixel centres follow the half-pixel convention (the same one OpenCV and Pillow use):
output pixel i samples the source at (i + 0.5) * scale - 0.5.

Alpha is handled as premultiplied by default.  Resizing straight RGBA mixes the colour
stored under transparent pixels (often white from the old background) into the edge,
which is what causes light halos around dark sprites.
"""
import math

import numpy as np

METHODS = ("nearest", "bilinear", "bicubic", "lanczos", "area", "gaussian")


# ---------------------------------------------------------------- kernels
def _triangle(x):
    return np.clip(1.0 - np.abs(x), 0.0, None)


def _keys_cubic(x, a=-0.5):
    """Keys cubic convolution kernel (a = -0.5 is Catmull-Rom), support 2."""
    ax = np.abs(x)
    near = (a + 2) * ax ** 3 - (a + 3) * ax ** 2 + 1
    far = a * ax ** 3 - 5 * a * ax ** 2 + 8 * a * ax - 4 * a
    return np.where(ax <= 1, near, np.where(ax < 2, far, 0.0))


def _sinc(x):
    out = np.ones_like(x, dtype=np.float64)
    nz = x != 0
    out[nz] = np.sin(math.pi * x[nz]) / (math.pi * x[nz])
    return out


def _lanczos3(x):
    return np.where(np.abs(x) < 3, _sinc(x) * _sinc(x / 3.0), 0.0)


def _gaussian_kernel_1d(sigma):
    r = max(1, int(math.ceil(3 * sigma)))
    x = np.arange(-r, r + 1, dtype=np.float64)
    k = np.exp(-(x ** 2) / (2 * sigma ** 2))
    return k / k.sum()


# ---------------------------------------------------------------- weight matrices
def _matrix_kernel(n_in, n_out, kernel, radius, antialias):
    """Weights for a continuous kernel.  When shrinking, the kernel is stretched by the
    scale factor so it acts as its own low-pass filter (antialias=True)."""
    s = n_in / n_out
    f = max(1.0, s) if antialias else 1.0
    r = radius * f
    W = np.zeros((n_out, n_in))
    for i in range(n_out):
        c = (i + 0.5) * s - 0.5
        idx = np.arange(int(math.floor(c - r)), int(math.ceil(c + r)) + 1)
        w = kernel((idx - c) / f)
        total = w.sum()
        if total == 0:
            w = np.zeros_like(w)
            w[np.argmin(np.abs(idx - c))] = 1.0
            total = 1.0
        np.add.at(W[i], np.clip(idx, 0, n_in - 1), w / total)   # edge replication
    return W


def _matrix_nearest(n_in, n_out):
    s = n_in / n_out
    W = np.zeros((n_out, n_in))
    for i in range(n_out):
        W[i, min(n_in - 1, int(math.floor((i + 0.5) * s)))] = 1.0
    return W


def _matrix_area(n_in, n_out):
    """Box filter with fractional coverage: each output pixel is the exact mean of the
    source interval it covers.  Falls back to bilinear when enlarging (as OpenCV does)."""
    s = n_in / n_out
    if s <= 1:
        return _matrix_kernel(n_in, n_out, _triangle, 1.0, False)
    W = np.zeros((n_out, n_in))
    for i in range(n_out):
        a, b = i * s, (i + 1) * s
        for j in range(int(math.floor(a)), min(n_in, int(math.ceil(b)))):
            W[i, j] = (min(b, j + 1) - max(a, j)) / s
    return W


def _matrices(n_in, n_out, method, antialias):
    if method == "nearest":
        return _matrix_nearest(n_in, n_out)
    if method == "area":
        return _matrix_area(n_in, n_out)
    if method == "bilinear":
        return _matrix_kernel(n_in, n_out, _triangle, 1.0, antialias)
    if method == "bicubic":
        return _matrix_kernel(n_in, n_out, _keys_cubic, 2.0, antialias)
    if method == "lanczos":
        return _matrix_kernel(n_in, n_out, _lanczos3, 3.0, antialias)
    if method == "gaussian":    # sampling step only; the blur is applied before it
        return _matrix_kernel(n_in, n_out, _triangle, 1.0, False)
    raise ValueError(f"Unknown resize method '{method}'. Use one of {METHODS}")


def _apply(img, Wy, Wx):
    tmp = np.tensordot(Wy, img, axes=([1], [0]))          # out_h x W x C
    out = np.tensordot(Wx, tmp, axes=([1], [1]))          # out_w x out_h x C
    return out.transpose(1, 0, 2)


def _convolve1d_nearest(a, k, axis):
    """1-D convolution along one axis, edges repeated (scipy's convolve1d, mode 'nearest')."""
    k = np.asarray(k, dtype=np.float64)[::-1]
    r = len(k) // 2
    a = np.moveaxis(np.asarray(a), axis, 0)
    n = a.shape[0]
    p = np.concatenate([np.repeat(a[:1], r, 0), a, np.repeat(a[-1:], len(k) - 1 - r, 0)], 0)
    out = np.zeros(a.shape, dtype=np.result_type(a, np.float64))
    for i, w in enumerate(k):
        out += w * p[i:i + n]
    return np.moveaxis(out, 0, axis)


def gaussian_prefilter(img, scale_y, scale_x, sigma_factor=0.5):
    """Separable Gaussian low-pass before decimation.  sigma = factor * shrink scale."""
    out = img
    for axis, s in ((0, scale_y), (1, scale_x)):
        if s > 1:
            k = _gaussian_kernel_1d(sigma_factor * s)
            out = _convolve1d_nearest(out, k, axis)
    return out


def resize_float(img, out_w, out_h, method="lanczos", antialias=True):
    """Resize an H x W x C float array."""
    h, w = img.shape[:2]
    if method == "gaussian":
        img = gaussian_prefilter(img, h / out_h, w / out_w)
    return _apply(img, _matrices(h, out_h, method, antialias),
                  _matrices(w, out_w, method, antialias))


def resize_rgba(img, out_w, out_h, method="lanczos", premultiplied=True,
                antialias=True, alpha_threshold=None):
    """Resize a uint8 RGBA image.

    premultiplied : resize colour * alpha, then divide alpha back out (no halos).
    antialias     : stretch bilinear / bicubic / Lanczos kernels when shrinking.
    alpha_threshold : if set (1..255), output alpha becomes 0 or 255 (pixel-art look).
                      Colour is the un-premultiplied colour, never recoloured.
    """
    if out_w < 1 or out_h < 1:
        raise ValueError("output size must be at least 1x1")
    if img.shape[1] == out_w and img.shape[0] == out_h and alpha_threshold is None:
        return img.copy()
    f = img.astype(np.float64) / 255.0
    if premultiplied:
        f[..., :3] *= f[..., 3:4]
    r = np.clip(resize_float(f, out_w, out_h, method, antialias), 0.0, 1.0)
    a = r[..., 3:4]
    if premultiplied:
        rgb = np.minimum(r[..., :3], a)             # overshoot clamp: colour never exceeds alpha
        rgb = np.where(a > 1e-6, rgb / np.maximum(a, 1e-6), 0.0)
    else:
        rgb = r[..., :3]
    out = np.concatenate([rgb, a], axis=2)
    out = np.rint(np.clip(out, 0, 1) * 255).astype(np.uint8)
    if alpha_threshold is not None:
        keep = out[..., 3] >= int(alpha_threshold)
        out[..., 3] = np.where(keep, 255, 0)
        out[~keep] = 0
    return out
