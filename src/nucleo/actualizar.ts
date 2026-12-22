import type { Bien } from '../db'
import { claveCodigo } from './codigos'
import type { FilaBien } from './importar'

export interface FilaDestino { bien: FilaBien; labId: string }
export interface Cambio { previo: Bien; labId: string; campos: Partial<FilaBien> }
export interface Plan {
  nuevos: FilaDestino[]
  /** Bienes con algún dato distinto en la lista. */
  cambios: Cambio[]
  /** Bienes que la lista asigna a otro laboratorio (también pueden figurar en `cambios`). */
  movidos: Cambio[]
  /** Registrados a mano que ahora están en la lista oficial. */
  adoptados: Bien[]
  /** De la lista anterior, en los laboratorios que cubre la nueva, y que ya no figuran. */
  ausentes: Bien[]
  /** Un bien nuevo y uno ausente que parecen el mismo: quizá se le cambió la etiqueta. */
  parecidos: { antes: Bien; ahora: FilaDestino }[]
  iguales: number
}

export const CAMPOS: (keyof FilaBien)[] = ['codigo', 'descripcion', 'estado', 'marca', 'modelo', 'serie', 'uso', 'observaciones']
const plano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase()
const serie = (t: string) => { const s = claveCodigo(t); return s.length >= 4 && /\d/.test(s) ? s : '' }

/** Compara la lista con lo registrado, sin guardar nada. */
export function planificar(registrados: Bien[], filas: FilaDestino[]): Plan {
  const porClave = new Map(registrados.filter((b) => b.clave).map((b) => [b.clave, b]))
  const sinCodigo = registrados.filter((b) => !b.clave)
  const vistos = new Set<string>()
  const p: Plan = { nuevos: [], cambios: [], movidos: [], adoptados: [], ausentes: [], parecidos: [], iguales: 0 }
  for (const fila of filas) {
    const { bien: f, labId } = fila
    const clave = claveCodigo(f.codigo)
    let previo = clave ? porClave.get(clave) : undefined
    if (!clave) {
      const j = sinCodigo.findIndex((b) => b.labId === labId && plano(b.descripcion) === plano(f.descripcion))
      if (j >= 0) previo = sinCodigo.splice(j, 1)[0]
    }
    if (!previo) { p.nuevos.push(fila); continue }
    vistos.add(previo.id)
    const campos: Partial<FilaBien> = Object.fromEntries(CAMPOS.filter((k) => f[k] && f[k] !== previo[k]).map((k) => [k, f[k]]))
    const cambio = { previo, labId, campos }
    const movido = previo.labId !== labId
    const adoptado = previo.origen !== 'lista'
    if (Object.keys(campos).length) p.cambios.push(cambio)
    if (movido) p.movidos.push(cambio)
    if (adoptado) p.adoptados.push(previo)
    if (!Object.keys(campos).length && !movido && !adoptado) p.iguales++
  }
  const cubiertos = new Set(filas.map((f) => f.labId))
  p.ausentes = registrados.filter((b) => b.origen === 'lista' && cubiertos.has(b.labId) && !vistos.has(b.id))
  const libres = [...p.ausentes]
  for (const ahora of p.nuevos) {
    const s = serie(ahora.bien.serie)
    let j = s ? libres.findIndex((b) => serie(b.serie) === s) : -1
    if (j < 0) j = libres.findIndex((b) => b.labId === ahora.labId && plano(b.descripcion) === plano(ahora.bien.descripcion)
      && !(s && serie(b.serie)))
    if (j >= 0) p.parecidos.push({ antes: libres.splice(j, 1)[0], ahora })
  }
  return p
}
