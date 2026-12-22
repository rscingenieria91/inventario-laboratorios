import Dexie, { type EntityTable } from 'dexie'
import { claveCodigo, interpretarLectura, labDeUbicacion, limpiarCodigo } from './nucleo/codigos'
import type { FilaBien } from './nucleo/importar'

/** `mod`: momento del último cambio (gana el más reciente). `sinc`: 0 = falta enviarlo a la hoja. */
export interface Sinc { mod: number; sinc: 0 | 1 }
export interface Lab extends Sinc { id: string; numero: string; nombre: string; ambiente: string }
export interface Bien extends FilaBien, Sinc {
  id: string
  clave: string
  labId: string
  /** 'lista' = vino del Excel de Patrimonio; 'manual' = registrado en el recorrido. */
  origen: 'lista' | 'manual'
  campaniaId: string
  creado: number
}
export interface Campania extends Sinc { id: string; nombre: string; creada: number }
export interface Verificacion extends Sinc {
  id: string
  campaniaId: string
  bienId: string
  /** Ambiente donde se encontró, que puede no ser el asignado. */
  labId: string
  metodo: 'escaneo' | 'manual'
  fecha: number
}
/** La imagen falta mientras no se descargue de Drive; `archivoId` falta mientras no se suba. */
export interface Foto extends Sinc { id: string; bienId: string; imagen?: Blob; archivoId?: string; enlace?: string; fecha: number }
export interface Eliminado { clave: string; tabla: TablaSinc; id: string; mod: number }

export const TABLAS = ['labs', 'bienes', 'campanias', 'verificaciones', 'fotos'] as const
export type TablaSinc = (typeof TABLAS)[number]

export const db = new Dexie('inventario-laboratorios') as Dexie & {
  labs: EntityTable<Lab, 'id'>
  bienes: EntityTable<Bien, 'id'>
  campanias: EntityTable<Campania, 'id'>
  verificaciones: EntityTable<Verificacion, 'id'>
  fotos: EntityTable<Foto, 'id'>
  eliminados: EntityTable<Eliminado, 'clave'>
}
db.version(1).stores({
  labs: 'id, numero',
  bienes: 'id, clave, labId',
  campanias: 'id, creada',
  verificaciones: 'id, campaniaId, bienId',
  fotos: 'id, bienId',
})
db.version(2).stores({
  labs: 'id, numero, sinc',
  bienes: 'id, clave, labId, sinc',
  campanias: 'id, creada, sinc',
  verificaciones: 'id, campaniaId, bienId, sinc',
  fotos: 'id, bienId, sinc',
  eliminados: 'clave',
}).upgrade((tx) => Promise.all(TABLAS.map((t) => tx.table(t).toCollection().modify((o) => { o.mod ??= Date.now(); o.sinc = 0 }))))

// Ambientes según "Lista Laboratorios Patrimonio.xlsx". Identificadores fijos: así cada celular
// nuevo coincide con lo que ya hay en la hoja en vez de duplicarlo.
db.on('populate', (tx) => {
  const labs: [string, string, string][] = [
    ['101', 'Taller de Control de Procesos', '001LA3101'],
    ['104', 'Taller de Producción Agroindustrial', '001LA3104'],
    ['108', 'Taller de Maquinarias y Herramientas', '001LA3110'],
    ['305', 'Laboratorio de Software Industrial', '001LA3307'],
    ['504', 'Taller de Electricidad y Electrónica', '001LA3507'],
  ]
  tx.table('labs').bulkAdd(labs.map(([numero, nombre, ambiente]) => ({ id: `lab-${numero}`, numero, nombre, ambiente, mod: 0, sinc: 0 })))
  const anio = new Date().getFullYear()
  tx.table('campanias').add({ id: `inv-${anio}`, nombre: `Inventario ${anio}`, creada: 0, mod: 0, sinc: 0 })
})

// randomUUID no existe si la página se abre por http en la red local.
export const nuevoId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')

/** Marca un registro como cambiado en este equipo, pendiente de enviar. */
export const local = <T extends Sinc>(o: Omit<T, keyof Sinc> & Partial<Sinc>): T => ({ ...o, mod: Date.now(), sinc: 0 }) as T
export const cambiado = () => ({ mod: Date.now(), sinc: 0 as const })

/** Borra y deja constancia, para que el borrado llegue a la hoja y a los demás equipos. */
export async function borrar(tabla: TablaSinc, ids: string[]) {
  if (!ids.length) return
  const mod = Date.now()
  await db.transaction('rw', db.table(tabla), db.eliminados, async () => {
    await db.table(tabla).bulkDelete(ids)
    await db.eliminados.bulkPut(ids.map((id) => ({ clave: `${tabla}|${id}`, tabla, id, mod })))
  })
}

export const campaniaActual = async () => (await db.campanias.orderBy('creada').last())!

export async function buscarPorCodigo(codigo: string, labId?: string): Promise<Bien | undefined> {
  const clave = claveCodigo(codigo)
  if (!clave) return undefined
  const hallados = await db.bienes.where('clave').equals(clave).toArray()
  return hallados.find((b) => b.labId === labId) ?? hallados[0]
}

/** Busca el bien de una lectura (código de barras o QR) y el laboratorio que indica la etiqueta, si lo indica. */
export async function buscarLectura(texto: string, labId?: string) {
  const { candidatos, ambiente } = interpretarLectura(texto)
  const labEtiqueta = ambiente ? labDeUbicacion(ambiente, await db.labs.toArray()) : undefined
  for (const c of candidatos) {
    const bien = await buscarPorCodigo(c, labId)
    if (bien) return { bien, codigo: bien.codigo, ambiente, labEtiqueta }
  }
  return { bien: undefined, codigo: candidatos[0] ?? '', ambiente, labEtiqueta }
}

export async function marcarPresente(bien: Bien, labId: string, metodo: Verificacion['metodo']) {
  const c = await campaniaActual()
  await db.verificaciones.put(local<Verificacion>({ id: `${c.id}|${bien.id}`, campaniaId: c.id, bienId: bien.id, labId, metodo, fecha: Date.now() }))
}
export async function quitarPresente(bienId: string) {
  await borrar('verificaciones', [`${(await campaniaActual()).id}|${bienId}`])
}

/** Bienes con código usan un identificador derivado del código: dos celulares que cargan la misma lista no la duplican. */
const idPara = (clave: string, usados: (id: string) => boolean) => (clave && !usados(`b-${clave}`) ? `b-${clave}` : nuevoId())

export async function guardarBien(datos: FilaBien & { id?: string; labId: string }): Promise<Bien> {
  const codigo = limpiarCodigo(datos.codigo)
  const clave = claveCodigo(codigo)
  const previo = datos.id ? await db.bienes.get(datos.id) : undefined
  const id = datos.id ?? (clave && !(await db.bienes.get(`b-${clave}`)) ? `b-${clave}` : nuevoId())
  const bien = local<Bien>({
    ...(previo ?? { origen: 'manual' as const, campaniaId: (await campaniaActual()).id, creado: Date.now() }),
    ...datos, id, codigo, clave,
  })
  await db.bienes.put(bien)
  return bien
}

export const eliminarBien = (id: string) =>
  db.transaction('rw', [db.bienes, db.verificaciones, db.fotos, db.eliminados], async () => {
    await borrar('verificaciones', await db.verificaciones.where('bienId').equals(id).primaryKeys())
    await borrar('fotos', await db.fotos.where('bienId').equals(id).primaryKeys())
    await borrar('bienes', [id])
  })

export interface ResultadoImportacion { nuevos: number; completados: number; enOtroLab: string[] }

/** Agrega la lista a un laboratorio. No duplica ni pisa lo ya registrado: solo completa campos vacíos. */
export async function importarBienes(labId: string, filas: FilaBien[]): Promise<ResultadoImportacion> {
  const campaniaId = (await campaniaActual()).id
  return db.transaction('rw', db.bienes, async () => {
    const todos = await db.bienes.toArray()
    const ids = new Set(todos.map((b) => b.id))
    const porClave = new Map(todos.filter((b) => b.clave).map((b) => [b.clave, b]))
    const sinCodigo = todos.filter((b) => !b.clave && b.labId === labId)
    const r: ResultadoImportacion = { nuevos: 0, completados: 0, enOtroLab: [] }
    const guardar: Bien[] = []
    filas.forEach((f, i) => {
      const clave = claveCodigo(f.codigo)
      let previo = clave ? porClave.get(clave) : undefined
      if (!clave) {
        const j = sinCodigo.findIndex((b) => b.descripcion === f.descripcion)
        if (j >= 0) previo = sinCodigo.splice(j, 1)[0]
      }
      if (!previo) {
        const id = idPara(clave, (x) => ids.has(x))
        ids.add(id)
        guardar.push(local<Bien>({ ...f, id, clave, labId, origen: 'lista', campaniaId, creado: Date.now() + i }))
        r.nuevos++
      } else if (previo.labId !== labId) {
        r.enOtroLab.push(f.codigo)
      } else {
        const vacios = Object.entries(f).filter(([k, v]) => v && !previo[k as keyof FilaBien])
        if (vacios.length) {
          guardar.push({ ...previo, ...Object.fromEntries(vacios), ...cambiado() })
          r.completados++
        }
      }
    })
    await db.bienes.bulkPut(guardar)
    return r
  })
}

export interface ResultadoActualizacion {
  nuevos: number
  actualizados: number
  /** Bienes que la lista pone en otro laboratorio que el registrado. */
  movidos: { codigo: string; descripcion: string; de: string; a: string }[]
  /** Bienes de la lista anterior de esos laboratorios que ya no figuran en la nueva (no se borran). */
  ausentes: { codigo: string; descripcion: string; labId: string }[]
}

const CAMPOS: (keyof FilaBien)[] = ['codigo', 'descripcion', 'estado', 'marca', 'modelo', 'serie', 'uso', 'observaciones']

/**
 * Aplica una lista actualizada de Patrimonio: la lista manda sobre los datos y el laboratorio asignado.
 * No borra nada ni toca lo ya verificado; los campos vacíos de la lista no borran lo que se había anotado.
 */
export async function actualizarConLista(filas: { bien: FilaBien; labId: string }[]): Promise<ResultadoActualizacion> {
  const campaniaId = (await campaniaActual()).id
  return db.transaction('rw', db.bienes, async () => {
    const todos = await db.bienes.toArray()
    const ids = new Set(todos.map((b) => b.id))
    const porClave = new Map(todos.filter((b) => b.clave).map((b) => [b.clave, b]))
    const sinCodigo = todos.filter((b) => !b.clave)
    const vistos = new Set<string>()
    const r: ResultadoActualizacion = { nuevos: 0, actualizados: 0, movidos: [], ausentes: [] }
    const guardar: Bien[] = []
    filas.forEach(({ bien: f, labId }, i) => {
      const clave = claveCodigo(f.codigo)
      let previo = clave ? porClave.get(clave) : undefined
      if (!clave) {
        const j = sinCodigo.findIndex((b) => b.labId === labId && b.descripcion === f.descripcion)
        if (j >= 0) previo = sinCodigo.splice(j, 1)[0]
      }
      if (!previo) {
        const id = idPara(clave, (x) => ids.has(x))
        ids.add(id)
        vistos.add(id)
        guardar.push(local<Bien>({ ...f, id, clave, labId, origen: 'lista', campaniaId, creado: Date.now() + i }))
        r.nuevos++
        return
      }
      vistos.add(previo.id)
      const cambios: Partial<Bien> = Object.fromEntries(CAMPOS.filter((k) => f[k] && f[k] !== previo[k]).map((k) => [k, f[k]]))
      if (previo.labId !== labId) {
        r.movidos.push({ codigo: previo.codigo, descripcion: previo.descripcion, de: previo.labId, a: labId })
        cambios.labId = labId
      }
      if (previo.origen !== 'lista') cambios.origen = 'lista'
      if (Object.keys(cambios).length) {
        guardar.push({ ...previo, ...cambios, clave: claveCodigo(cambios.codigo ?? previo.codigo), ...cambiado() })
        r.actualizados++
      }
    })
    const cubiertos = new Set(filas.map((f) => f.labId))
    r.ausentes = todos
      .filter((b) => b.origen === 'lista' && cubiertos.has(b.labId) && !vistos.has(b.id))
      .map((b) => ({ codigo: b.codigo, descripcion: b.descripcion, labId: b.labId }))
    await db.bienes.bulkPut(guardar)
    return r
  })
}
