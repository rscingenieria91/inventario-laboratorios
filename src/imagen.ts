/** Reduce una foto y la devuelve como JPEG (las del celular pesan varios MB). */
export async function reducir(origen: Blob, lado: number, calidad = 0.8) {
  const img = await createImageBitmap(origen)
  const k = Math.min(1, lado / Math.max(img.width, img.height))
  const lienzo = document.createElement('canvas')
  lienzo.width = Math.round(img.width * k)
  lienzo.height = Math.round(img.height * k)
  lienzo.getContext('2d')!.drawImage(img, 0, 0, lienzo.width, lienzo.height)
  img.close()
  const blob = await new Promise<Blob>((ok, mal) =>
    lienzo.toBlob((b) => (b ? ok(b) : mal(new Error('No se pudo procesar la foto'))), 'image/jpeg', calidad))
  return { blob, ancho: lienzo.width, alto: lienzo.height }
}
export const aDataUrl = (b: Blob) =>
  new Promise<string>((ok, mal) => {
    const r = new FileReader()
    r.onload = () => ok(r.result as string)
    r.onerror = () => mal(r.error)
    r.readAsDataURL(b)
  })
