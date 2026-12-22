import Dexie, { type EntityTable } from 'dexie'
import { claveCodigo, interpretarLectura, labDeUbicacion, limpiarCodigo } from './nucleo/codigos'
import { planificar, type FilaDestino, type Plan, type TipoLista } from './nucleo/actualizar'
import type { FilaBien } from './nucleo/importar'
import type { Tipo } from './nucleo/tipo'

/** `mod`: momento del último cambio (gana el más reciente). `sinc`: 0 = falta enviarlo a la hoja. */
export interface Sinc { mod: number; sinc: 0 | 1 }
export interface Lab extends Sinc { id: string; numero: string; nombre: string; ambiente: string }
export interface Bien extends FilaBien, Sinc {
  id: string
  clave: string
  labId: string
  /**
   * 'lista' = vino de una lista; 'manual' = registrado en el recorrido; 'excluido' = ya no figura en la última
   * lista de Patrimonio: no cuenta ni se muestra, pero se conserva por si vuelve.
   */
  origen: 'lista' | 'manual' | 'excluido'
  campaniaId: string
  creado: number
  /** Solo si se eligió a mano; vacío = según la descripción (ver tipoDe). */
  tipo?: Tipo | ''
}
export interface Campania extends Sinc { id: string; nombre: string; creada: number }
export interface Verificacion extends Sinc {
  id: string
  campaniaId: string
  bienId: string
  /** Ambiente donde se encontró, que puede no ser el asignado. */
  labId: string
  /** 'general': se verificó sin decir dónde estaba; se supone que en su laboratorio asignado. */
  metodo: 'escaneo' | 'manual' | 'general'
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
  const vigentes = hallados.filter((b) => b.origen !== 'excluido')
  return vigentes.find((b) => b.labId === labId) ?? vigentes[0] ?? hallados[0]
}

/** Busca el bien de una lectura (QR o código escrito) y el laboratorio que indica la etiqueta, si lo indica. */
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
/** Si el bien se verificó sin observar el lugar, la verificación acompaña el cambio de laboratorio. */
async function seguirTraslado(bienId: string, de: string, a: string) {
  const v = await db.verificaciones.get(`${(await campaniaActual()).id}|${bienId}`)
  if (v?.metodo === 'general' && v.labId === de) await db.verificaciones.put({ ...v, labId: a, ...cambiado() })
}
export async function quitarPresente(bienId: string) {
  await borrar('verificaciones', [`${(await campaniaActual()).id}|${bienId}`])
}

/** Bienes con código usan un identificador derivado del código: dos celulares que cargan la misma lista no la duplican. */
const idPara = (clave: string, usados: (id: string) => boolean) => (clave && !usados(`b-${clave}`) ? `b-${clave}` : nuevoId())

/** `incluir`: un bien excluido vuelve a contar en el inventario, como registrado a mano. */
export async function guardarBien(datos: FilaBien & { id?: string; labId: string; tipo?: Tipo | '' }, incluir = false): Promise<Bien> {
  const codigo = limpiarCodigo(datos.codigo)
  const clave = claveCodigo(codigo)
  const previo = datos.id ? await db.bienes.get(datos.id) : undefined
  const id = datos.id ?? (clave && !(await db.bienes.get(`b-${clave}`)) ? `b-${clave}` : nuevoId())
  const nuevo = { origen: 'manual' as const, campaniaId: (await campaniaActual()).id, creado: Date.now() }
  const bien = local<Bien>({
    ...(incluir && previo?.origen === 'excluido' ? { ...previo, ...nuevo } : previo ?? nuevo),
    ...datos, id, codigo, clave,
  })
  await db.bienes.put(bien)
  if (previo && previo.labId !== bien.labId) await seguirTraslado(id, previo.labId, bien.labId)
  return bien
}

export async function cambiarEstado(id: string, estado: string) {
  await db.bienes.update(id, { estado, ...cambiado() })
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
      } else if (previo.origen === 'excluido') {
        const datos = Object.fromEntries(Object.entries(f).filter(([, v]) => v))
        guardar.push({ ...previo, ...datos, labId, origen: 'lista', ...cambiado() })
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

/**
 * Aplica una lista, sea la oficial de Patrimonio o la propia con más detalle (ver TipoLista).
 * No borra nada: lo que la oficial ya no trae queda como 'excluido', y sus campos vacíos no pisan lo anotado.
 */
export async function actualizarConLista(filas: FilaDestino[], tipo: TipoLista): Promise<Plan> {
  return db.transaction('rw', [db.bienes, db.verificaciones, db.campanias], async () => {
    const campaniaId = (await campaniaActual()).id
    const todos = await db.bienes.toArray()
    const plan = planificar(todos, filas, tipo)
    const ids = new Set(todos.map((b) => b.id))
    const guardar = new Map<string, Bien>()
    plan.nuevos.forEach(({ bien, labId }, i) => {
      const clave = claveCodigo(bien.codigo)
      const id = idPara(clave, (x) => ids.has(x))
      ids.add(id)
      guardar.set(id, local<Bien>({ ...bien, id, clave, labId, origen: 'lista', campaniaId, creado: Date.now() + i }))
    })
    for (const { previo, labId, campos } of [...plan.cambios, ...plan.movidos]) {
      guardar.set(previo.id, { ...previo, ...campos, labId, origen: tipo === 'patrimonio' ? 'lista' : previo.origen, clave: claveCodigo(campos.codigo ?? previo.codigo), ...cambiado() })
    }
    for (const b of plan.adoptados) if (!guardar.has(b.id)) guardar.set(b.id, { ...b, origen: 'lista', ...cambiado() })
    for (const b of plan.ausentes) guardar.set(b.id, { ...b, origen: 'excluido', ...cambiado() })
    await db.bienes.bulkPut([...guardar.values()])
    for (const { previo, labId } of plan.movidos) await seguirTraslado(previo.id, previo.labId, labId)
    return plan
  })
}
