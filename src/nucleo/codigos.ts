/** Limpia un código tal como llega de Excel, de la cámara o del teclado. */
export function limpiarCodigo(valor: unknown): string {
  if (valor === null || valor === undefined) return ''
  let t = String(valor).trim()
  // Excel a veces guarda los códigos largos como 9.90000010142E11 o 672275190001.0
  if (/^\d+(\.\d+)?e\+?\d+$/i.test(t) || /^\d+\.0+$/.test(t)) {
    const n = Number(t)
    if (Number.isSafeInteger(n)) t = String(n)
  }
  t = t.replace(/\s+/g, '').toUpperCase()
  return /^(S\/?C|S\/?N|SINCODIGO|SINCÓDIGO|-+)$/.test(t) ? '' : t
}

/** Clave de comparación: ignora guiones, espacios y ceros a la izquierda (Excel los borra). */
export function claveCodigo(valor: unknown): string {
  return limpiarCodigo(valor).replace(/[^A-Z0-9]/g, '').replace(/^0+(?=.)/, '')
}
