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

/** Código de ambiente de Patrimonio, como 001LA3507 (va impreso en la etiqueta y en las listas). */
const AMBIENTE = /(?<![A-Z0-9])\d{3}[A-Z]{2}\d{4}(?![A-Z0-9])/

export interface Lectura { candidatos: string[]; ambiente: string }

/**
 * Interpreta lo que leyó la cámara. Un código de barras trae solo el código; un QR puede traer
 * además la descripción, el ambiente o una dirección web. Devuelve los posibles códigos del bien,
 * del más probable al menos (los más largos en dígitos primero), y el ambiente si aparece.
 */
export function interpretarLectura(texto: string): Lectura {
  const t = texto.trim().toUpperCase()
  if (/^[A-Z0-9][A-Z0-9\-/.]*$/.test(t)) {
    const c = limpiarCodigo(t)
    return AMBIENTE.test(c) && c.length === 9 ? { candidatos: [], ambiente: c } : { candidatos: c ? [c] : [], ambiente: '' }
  }
  const ambiente = t.match(AMBIENTE)?.[0] ?? ''
  const digitos = (s: string) => s.replace(/\D/g, '').length
  const fichas = (t.match(/[A-Z0-9][A-Z0-9-]{3,}/g) ?? [])
    .map((s) => s.replace(/-+$/, ''))
    .filter((s) => s !== ambiente && digitos(s) >= 4)
  const candidatos = [...new Set(fichas)].sort((a, b) => digitos(b) - digitos(a))
  return { candidatos, ambiente }
}

/** Identifica el laboratorio por su código de ambiente o, si no, por su número (ING-504, AULA 305…). */
export function labDeUbicacion<L extends { numero: string; ambiente: string }>(texto: string, labs: L[]): L | undefined {
  const t = texto.toUpperCase()
  const amb = t.match(AMBIENTE)?.[0]
  if (amb) return labs.find((l) => l.ambiente.toUpperCase() === amb)
  const numeros: string[] = t.match(/(?<!\d)\d{3}(?!\d)/g) ?? []
  return labs.find((l) => numeros.includes(l.numero))
}
