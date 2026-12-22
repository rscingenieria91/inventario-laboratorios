import type { Bien } from '../db'
import { claveCodigo } from './codigos'
import type { FilaBien } from './importar'

export interface FilaDestino { bien: FilaBien; labId: string }
export interface Cambio { previo: Bien; labId: string; campos: Partial<FilaBien> }
/**
 * 'patrimonio': lista oficial. Manda en qué bienes existen y en qué laboratorio están; del resto solo completa lo vacío.
 * 'detalle': lista propia. Manda en descripción, estado, marca, uso…; no mueve bienes ni da por faltantes a los que no trae.
 */
export type TipoLista = 'patrimonio' | 'detalle'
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
  /** Datos registrados que se mantienen aunque Patrimonio diga otra cosa (en `campos`, lo que dice la lista). */
  conservados: { previo: Bien; campos: Partial<FilaBien> }[]
  iguales: number
}

export const CAMPOS: (keyof FilaBien)[] = ['codigo', 'descripcion', 'estado', 'marca', 'modelo', 'serie', 'uso', 'observaciones']
const plano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\s\-:.,]+/g, ' ').trim().toUpperCase()
/** «Sin marca», «S/M», «No registrado»… equivalen a no tener el dato. */
const vacio = (t: string) => /^(|S ?\/ ?[MSN]|SIN (MARCA|MODELO|SERIE)|NO REGISTRAD[OA])$/.test(plano(t))
const serie = (t: string) => { const s = claveCodigo(t); return s.length >= 4 && /\d/.test(s) ? s : '' }

/** Compara la lista con lo registrado, sin guardar nada. */
export function planificar(registrados: Bien[], filas: FilaDestino[], tipo: TipoLista = 'patrimonio'): Plan {
  const oficial = tipo === 'patrimonio'
  const porClave = new Map(registrados.filter((b) => b.clave).map((b) => [b.clave, b]))
  const sinCodigo = registrados.filter((b) => !b.clave)
  const vistos = new Set<string>()
  const p: Plan = { nuevos: [], cambios: [], movidos: [], adoptados: [], ausentes: [], parecidos: [], conservados: [], iguales: 0 }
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
    const elegir = (ks: (keyof FilaBien)[]): Partial<FilaBien> => Object.fromEntries(ks.map((k) => [k, f[k]]))
    const distintos = CAMPOS.filter((k) => f[k] && f[k] !== previo[k])
    const seMantiene = (k: keyof FilaBien) => oficial && k !== 'codigo' && !vacio(previo[k])
    const campos = elegir(distintos.filter((k) => !seMantiene(k) && !(oficial && vacio(f[k]))))
    const otros = distintos.filter((k) => seMantiene(k) && !vacio(f[k]) && plano(f[k]) !== plano(previo[k]))
    if (otros.length) p.conservados.push({ previo, campos: elegir(otros) })
    const cambio = { previo, labId: oficial ? labId : previo.labId, campos }
    const movido = cambio.labId !== previo.labId
    const adoptado = oficial && previo.origen !== 'lista'
    if (Object.keys(campos).length) p.cambios.push(cambio)
    if (movido) p.movidos.push(cambio)
    if (adoptado) p.adoptados.push(previo)
    if (!Object.keys(campos).length && !movido && !adoptado) p.iguales++
  }
  if (!oficial) return p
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
