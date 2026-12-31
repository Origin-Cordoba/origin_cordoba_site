/** Write a Windows .ico file.  Each size is stored as a PNG inside the icon, which every
    browser and Windows since Vista reads, and which keeps full transparency. */
export async function makeIco(images: { size: number; png: Blob }[]): Promise<Blob> {
  const list = [...images].sort((a, b) => a.size - b.size)
  const datas = await Promise.all(list.map((i) => i.png.arrayBuffer()))
  const head = new DataView(new ArrayBuffer(6 + 16 * list.length))
  head.setUint16(0, 0, true) // reserved
  head.setUint16(2, 1, true) // 1 = icon
  head.setUint16(4, list.length, true)
  let offset = 6 + 16 * list.length
  list.forEach((img, i) => {
    const e = 6 + 16 * i
    head.setUint8(e, img.size >= 256 ? 0 : img.size) // 0 means 256
    head.setUint8(e + 1, img.size >= 256 ? 0 : img.size)
    head.setUint8(e + 2, 0) // no palette
    head.setUint8(e + 3, 0)
    head.setUint16(e + 4, 1, true) // colour planes
    head.setUint16(e + 6, 32, true) // bits per pixel
    head.setUint32(e + 8, datas[i].byteLength, true)
    head.setUint32(e + 12, offset, true)
    offset += datas[i].byteLength
  })
  return new Blob([head.buffer, ...datas], { type: 'image/x-icon' })
}
