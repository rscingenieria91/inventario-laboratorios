import { claveCodigo, limpiarCodigo } from './codigos'

export interface FilaBien {
  codigo: string
  descripcion: string
  estado: string
  marca: string
  modelo: string
  serie: string
  uso: string
  observaciones: string
}
export interface Lectura {
  bienes: FilaBien[]
  /** Ambiente o ubicación de cada bien, si la lista lo trae (listas generales de Patrimonio). */
  ubicaciones: string[]
  omitidas: { fila: number; motivo: string }[]
}

const sinTildes = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const titulo = (v: unknown) => sinTildes(texto(v)).toLowerCase()

export const texto = (v: unknown): string => {
  if (v === null || v === undefined) return ''
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  if (typeof v === 'object') {
    const o = v as { richText?: { text: string }[]; result?: unknown; text?: unknown }
    if (o.richText) return o.richText.map((r) => r.text).join('').trim()
    return texto(o.result ?? o.text)
  }
  return String(v).replace(/[ \t]+/g, ' ').trim()
}

type Campo = keyof FilaBien | 'ubicacion'
const COLUMNAS: [Campo, RegExp][] = [
  ['codigo', /^(cod(?!.*(amb|ubic|local|lab))|id ?bien)/],
  ['descripcion', /^(descripcion|denominacion|nombre(?!.*(amb|lab|local|ubic))|bien|activo)/],
  ['ubicacion', /^(ambiente|ubicacion|local|cod.*(amb|ubic|local))/],
  ['estado', /^estado/],
  ['marca', /^marca/],
  ['modelo', /^modelo/],
  ['serie', /serie/],
  ['uso', /^(uso|practica)/],
  ['observaciones', /^obs/],
]

type Mapa = Partial<Record<Campo, number>>

export function buscarEncabezado(filas: unknown[][]): { indice: number; mapa: Mapa } | null {
  for (let i = 0; i < Math.min(filas.length, 25); i++) {
    const mapa: Mapa = {}
    ;(filas[i] ?? []).forEach((celda, c) => {
      const t = titulo(celda)
      const col = COLUMNAS.find(([k, re]) => mapa[k] === undefined && re.test(t))
      if (t && col) mapa[col[0]] = c
    })
    if (mapa.codigo !== undefined && mapa.descripcion !== undefined) return { indice: i, mapa }
  }
  return null
}

/** Convierte las filas crudas de una hoja en bienes; devuelve null si no hay encabezado reconocible. */
export function leerFilas(filas: unknown[][]): Lectura | null {
  const enc = buscarEncabezado(filas)
  if (!enc) return null
  const bienes: FilaBien[] = []
  const ubicaciones: string[] = []
  const omitidas: Lectura['omitidas'] = []
  const vistos = new Set<string>()
  for (let i = enc.indice + 1; i < filas.length; i++) {
    const f = filas[i] ?? []
    const de = (k: Campo) => {
      const c = enc.mapa[k]
      return c === undefined ? '' : texto(f[c])
    }
    // Patrimonio deja un « - :» suelto cuando el bien no tiene detalle.
    const descripcion = de('descripcion').replace(/\s+/g, ' ').replace(/\s*-\s*:?\s*$/, '')
    const codigo = limpiarCodigo(de('codigo'))
    if (!descripcion) {
      if (codigo) omitidas.push({ fila: i + 1, motivo: `Código ${codigo} sin descripción` })
      continue
    }
    const clave = claveCodigo(codigo)
    // Leyendas al pie de la hoja ("VALOR", 1, 2, 3…), no son bienes.
    if (codigo && (!/\d/.test(clave) || clave.length < 4)) {
      omitidas.push({ fila: i + 1, motivo: `«${codigo}» no parece un código` })
      continue
    }
    if (clave && vistos.has(clave)) {
      omitidas.push({ fila: i + 1, motivo: `Código ${codigo} repetido: ${descripcion}` })
      continue
    }
    if (clave) vistos.add(clave)
    ubicaciones.push(de('ubicacion'))
    bienes.push({
      codigo,
      descripcion,
      estado: de('estado').replace(/^(\d)\.0$/, '$1').toUpperCase(),
      marca: de('marca'),
      modelo: de('modelo'),
      serie: de('serie'),
      uso: de('uso'),
      observaciones: de('observaciones'),
    })
  }
  return { bienes, ubicaciones, omitidas }
}
