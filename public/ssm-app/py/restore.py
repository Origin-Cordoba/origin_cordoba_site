"""Frame restoration: denoising and deblurring.

All single-frame functions take and return an H x W x 3 uint8 RGB image.
Alpha is carried through untouched by restore_frames().
Order matters: denoise first, because deblurring amplifies noise.
"""
import cv2
import numpy as np


# ---------------------------------------------------------------- denoising

def denoise_gaussian(rgb, sigma=1.0):
    return cv2.GaussianBlur(rgb, (0, 0), sigma)


def denoise_median(rgb, k=3):
    return cv2.medianBlur(rgb, k)


def denoise_bilateral(rgb, d=7, sigma_color=40, sigma_space=5):
    return cv2.bilateralFilter(rgb, d, sigma_color, sigma_space)


def denoise_nlm(rgb, h=8):
    """Non-local means: averages similar patches, keeps edges well."""
    return cv2.fastNlMeansDenoisingColored(rgb, None, h, h, 7, 21)


def denoise_temporal(frames_rgb, window=1, motion_thresh=25):
    """Motion-adaptive temporal averaging across neighbouring frames.

    A neighbour pixel is only averaged in if it is similar to the current
    pixel (after a light blur), so moving parts do not ghost. Treats the
    clip as a loop, which is right for animation cycles.
    """
    n = len(frames_rgb)
    f32 = [f.astype(np.float32) for f in frames_rgb]
    blurred = [cv2.GaussianBlur(f, (0, 0), 1.5) for f in f32]
    out = []
    for i in range(n):
        acc, wsum = f32[i].copy(), np.ones(f32[i].shape[:2], np.float32)
        for d in range(-window, window + 1):
            if d == 0:
                continue
            j = (i + d) % n
            still = np.abs(blurred[j] - blurred[i]).max(axis=2) < motion_thresh
            acc += still[..., None] * f32[j]
            wsum += still
        out.append(np.clip(acc / wsum[..., None], 0, 255).astype(np.uint8))
    return out


DENOISERS = {"gaussian": denoise_gaussian, "median": denoise_median,
             "bilateral": denoise_bilateral, "nlm": denoise_nlm}


# ---------------------------------------------------------------- deblurring

def _clip8(x):
    return np.clip(x, 0, 255).astype(np.uint8)


def _finish(out, src, clamp=True, k=3):
    """Convert to uint8 and suppress ringing.

    Deconvolution and sharpening overshoot at edges (light and dark ripples).
    With clamp on, each output pixel may not leave the min/max range of the
    k x k neighbourhood of the INPUT, which removes the halo but keeps the
    sharper edge.
    """
    out8 = _clip8(out)
    if not clamp:
        return out8
    kern = np.ones((k, k), np.uint8)
    lo, hi = cv2.erode(src, kern), cv2.dilate(src, kern)
    return np.minimum(np.maximum(out8, lo), hi)


def unsharp(rgb, sigma=1.5, amount=1.0, clamp=True):
    f = rgb.astype(np.float32)
    return _finish(f + amount * (f - cv2.GaussianBlur(f, (0, 0), sigma)), rgb, clamp)


def laplacian_sharpen(rgb, sigma=None, amount=0.5, clamp=True):
    f = rgb.astype(np.float32)
    return _finish(f - amount * cv2.Laplacian(f, cv2.CV_32F, ksize=1), rgb, clamp)


def gaussian_psf(sigma):
    r = max(1, int(np.ceil(3 * sigma)))
    ax = np.arange(-r, r + 1, dtype=np.float32)
    g = np.exp(-(ax[:, None] ** 2 + ax[None, :] ** 2) / (2 * sigma ** 2))
    return g / g.sum()


def wiener(rgb, sigma=1.5, k=0.01, clamp=True):
    """Wiener deconvolution in the frequency domain, assuming a Gaussian blur.

    F_hat = conj(H) / (|H|^2 + K) * G.  K trades ringing against sharpness.
    """
    psf = gaussian_psf(sigma)
    ps = psf.shape[0]
    pad = ps
    img = np.pad(rgb.astype(np.float32), ((pad, pad), (pad, pad), (0, 0)), mode="edge")
    big = np.zeros(img.shape[:2], np.float32)
    big[:ps, :ps] = psf
    big = np.roll(big, (-(ps // 2), -(ps // 2)), axis=(0, 1))  # centre PSF at origin
    H = np.fft.fft2(big)
    filt = np.conj(H) / (np.abs(H) ** 2 + k)
    out = np.empty_like(img)
    for c in range(3):
        out[..., c] = np.real(np.fft.ifft2(np.fft.fft2(img[..., c]) * filt))
    return _finish(out[pad:-pad, pad:-pad], rgb, clamp)


def richardson_lucy(rgb, sigma=1.5, iters=15, clamp=True):
    """Iterative Richardson-Lucy deconvolution with a Gaussian PSF."""
    psf = gaussian_psf(sigma)  # symmetric, so flipping it changes nothing
    eps = 1e-6
    obs = rgb.astype(np.float32) / 255.0 + eps
    est = obs.copy()
    for _ in range(iters):
        conv = cv2.filter2D(est, -1, psf, borderType=cv2.BORDER_REFLECT)
        est = est * cv2.filter2D(obs / (conv + eps), -1, psf,
                                 borderType=cv2.BORDER_REFLECT)
    return _finish(est * 255.0, rgb, clamp)


DEBLURRERS = {"unsharp": unsharp, "laplacian": laplacian_sharpen,
              "wiener": wiener, "rl": richardson_lucy}


# ---------------------------------------------------------------- pipeline

def restore_frames(frames, denoise="none", deblur="none",
                   denoise_kw=None, deblur_kw=None):
    """Denoise then deblur a list of RGBA frames. Alpha is preserved."""
    denoise_kw, deblur_kw = denoise_kw or {}, deblur_kw or {}
    rgb = [np.ascontiguousarray(f[..., :3]) for f in frames]
    alpha = [f[..., 3:] for f in frames]

    if denoise == "temporal":
        rgb = denoise_temporal(rgb, **denoise_kw)
    elif denoise != "none":
        if denoise not in DENOISERS:
            raise ValueError(f"Unknown denoiser '{denoise}'")
        rgb = [DENOISERS[denoise](r, **denoise_kw) for r in rgb]

    if deblur != "none":
        if deblur not in DEBLURRERS:
            raise ValueError(f"Unknown deblurrer '{deblur}'")
        rgb = [DEBLURRERS[deblur](np.ascontiguousarray(r), **deblur_kw) for r in rgb]

    return [np.concatenate([r, a], axis=2) for r, a in zip(rgb, alpha)]
