import { liveQuery } from 'dexie'
import { useSyncExternalStore } from 'react'
import { db, TABLAS, type Eliminado } from './db'
import { aDataUrl } from './imagen'

/** Conexión con la hoja de Google Sheets (servidor/Codigo.gs). Sin conexión, todo queda solo en el equipo. */
export interface Conexion { url: string; clave: string }

const CONEXION = 'inventario-conexion'
const REV = 'inventario-rev'

export const leerConexion = (): Conexion | null => {
  try { return JSON.parse(localStorage.getItem(CONEXION) ?? 'null') } catch { return null }
}

/** Si este equipo tiene la lista de la hoja: sin ella, no encontrar un código no significa que no exista. */
export const listaDeLaHoja = (): 'sinConectar' | 'sinRecibir' | 'recibida' =>
  !leerConexion() ? 'sinConectar' : localStorage.getItem(REV) === null ? 'sinRecibir' : 'recibida'

export interface Estado {
  fase: 'local' | 'listo' | 'enviando' | 'sinRed' | 'error'
  pendientes: number
  ultima?: number
  error?: string
}
let estado: Estado = { fase: leerConexion() ? 'listo' : 'local', pendientes: 0 }
const oyentes = new Set<() => void>()
const fijar = (e: Partial<Estado>) => {
  estado = { ...estado, ...e }
  oyentes.forEach((f) => f())
}
export const useSincronizacion = () =>
  useSyncExternalStore((f) => { oyentes.add(f); return () => oyentes.delete(f) }, () => estado)

class ErrorDeRed extends Error {}

async function llamar<T>(accion: string, datos: object = {}, c = leerConexion()): Promise<T> {
  if (!c) throw new Error('No hay hoja conectada.')
  let r: Response
  try {
    // Sin cabeceras propias: así el navegador no pide permiso previo (CORS) a Google.
    r = await fetch(c.url, { method: 'POST', body: JSON.stringify({ ...datos, accion, clave: c.clave }) })
  } catch {
    throw new ErrorDeRed(navigator.onLine ? 'No se pudo contactar la hoja. Revisa la dirección.' : 'Sin conexión a internet.')
  }
  if (!r.ok) throw new Error(`La hoja respondió con error ${r.status}.`)
  let j: { ok: boolean; error?: string } & T
  try {
    j = await r.json()
  } catch {
    throw new Error('Esa dirección no responde como el servidor del inventario. Debe ser la de la aplicación web (termina en /exec) y con acceso para «Cualquier usuario».')
  }
  if (!j.ok) throw new Error(j.error ?? 'Error desconocido en la hoja.')
  return j
}

export async function conectar(c: Conexion) {
  c = { url: c.url.trim(), clave: c.clave.trim().toUpperCase() }
  if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(c.url) && !/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(c.url)) {
    throw new Error('La dirección debe empezar con https://script.google.com/')
  }
  const { hoja } = await llamar<{ hoja: string }>('probar', {}, c)
  localStorage.setItem(CONEXION, JSON.stringify(c))
  localStorage.removeItem(REV)
  // Todo lo de este equipo se envía a la hoja nueva.
  await db.transaction('rw', TABLAS.map((t) => db.table(t)), () => Promise.all(TABLAS.map((t) => db.table(t).toCollection().modify({ sinc: 0 }))))
  fijar({ fase: 'listo', error: undefined })
  programar(0)
  return hoja
}
export function desconectar() {
  localStorage.removeItem(CONEXION)
  localStorage.removeItem(REV)
  fijar({ fase: 'local', error: undefined })
}

type Fila = Record<string, unknown> & { id: string; mod: number }
interface Respuesta { rev: number; cambios: Record<string, Fila[]>; eliminados: Omit<Eliminado, 'clave'>[] }

const sinCamposLocales = ({ sinc: _s, imagen: _i, ...o }: Record<string, unknown>) => o

let enCurso: Promise<void> | null = null
let otraVez = false

/** Envía lo pendiente y trae lo nuevo. Si ya hay una en curso, se repite al terminar. */
export function sincronizar(): Promise<void> {
  if (enCurso) { otraVez = true; return enCurso }
  enCurso = (async () => {
    do {
      otraVez = false
      await unaVez()
    } while (otraVez)
  })().finally(() => { enCurso = null })
  return enCurso
}

async function unaVez() {
  if (!leerConexion()) return
  fijar({ fase: 'enviando' })
  try {
    // 1. Cambios de datos (las fotos sin subir van aparte, con su imagen).
    const cambios: Record<string, object[]> = {}
    for (const t of TABLAS) {
      const filas = (await db.table(t).where('sinc').equals(0).toArray()) as Fila[]
      const listas = t === 'fotos' ? filas.filter((f) => f.archivoId) : filas
      if (listas.length) cambios[t] = listas.map(sinCamposLocales)
    }
    const eliminados = await db.eliminados.toArray()
    const r = await llamar<Respuesta>('sincronizar', {
      desde: Number(localStorage.getItem(REV)) || 0,
      cambios,
      eliminados: eliminados.map(({ tabla, id, mod }) => ({ tabla, id, mod })),
    })
    await aplicar(r, eliminados)
    localStorage.setItem(REV, String(r.rev))

    // 2. Fotos nuevas: a Drive.
    for (const f of await db.fotos.where('sinc').equals(0).filter((f) => !f.archivoId && !!f.imagen).toArray()) {
      const bien = await db.bienes.get(f.bienId)
      const { foto } = await llamar<{ foto: Fila }>('subirFoto', {
        foto: sinCamposLocales(f as unknown as Record<string, unknown>),
        nombre: `${bien?.codigo || 'sin-codigo'}_${f.id}.jpg`,
        base64: (await aDataUrl(f.imagen!)).split(',')[1],
      })
      await db.fotos.where('id').equals(f.id).modify((x) => {
        Object.assign(x, { archivoId: foto.archivoId, enlace: foto.enlace })
        if (x.mod === f.mod) x.sinc = 1
      })
    }
    // 3. Fotos tomadas en otros equipos: se descargan.
    for (const f of await db.fotos.filter((f) => !f.imagen && !!f.archivoId).toArray()) {
      const { base64 } = await llamar<{ base64: string }>('bajarFoto', { archivoId: f.archivoId })
      const imagen = await (await fetch(`data:image/jpeg;base64,${base64}`)).blob()
      await db.fotos.update(f.id, { imagen })
    }
    fijar({ fase: 'listo', ultima: Date.now(), error: undefined })
  } catch (e) {
    const red = e instanceof ErrorDeRed
    fijar({ fase: red ? 'sinRed' : 'error', error: (e as Error).message })
    programar(red ? 20_000 : 60_000)
  }
}

async function aplicar(r: Respuesta, enviados: Eliminado[]) {
  await db.transaction('rw', [...TABLAS.map((t) => db.table(t)), db.eliminados], async () => {
    for (const t of TABLAS) {
      const filas = r.cambios[t] ?? []
      if (!filas.length) continue
      const locales = (await db.table(t).bulkGet(filas.map((f) => f.id))) as (Fila & { sinc: number })[]
      const borrados = await db.eliminados.bulkGet(filas.map((f) => `${t}|${f.id}`))
      const poner = filas.flatMap((f, i) => {
        const l = locales[i]
        if (borrados[i] && borrados[i]!.mod >= f.mod) return []
        // Un cambio hecho aquí después del que llega no se pisa.
        if (l && l.sinc === 0 && l.mod > f.mod) return []
        return [{ ...l, ...f, sinc: l && l.sinc === 0 && l.mod > f.mod ? 0 : 1 }]
      })
      await db.table(t).bulkPut(poner)
    }
    for (const e of r.eliminados) {
      const l = (await db.table(e.tabla).get(e.id)) as Fila | undefined
      if (l && l.mod <= e.mod) await db.table(e.tabla).delete(e.id)
    }
    for (const e of enviados) {
      const actual = await db.eliminados.get(e.clave)
      if (actual?.mod === e.mod) await db.eliminados.delete(e.clave)
    }
  })
}

let temporizador: ReturnType<typeof setTimeout> | undefined
export function programar(ms = 2500) {
  if (!leerConexion()) return
  clearTimeout(temporizador)
  temporizador = setTimeout(() => void sincronizar(), ms)
}

/** Arranca la sincronización automática: tras cada cambio, al volver a la app y cada minuto. */
export function iniciarSincronizacion() {
  liveQuery(async () => {
    const n = await Promise.all(TABLAS.map((t) => db.table(t).where('sinc').equals(0).count()))
    return n.reduce((a, b) => a + b, 0) + (await db.eliminados.count())
  }).subscribe((pendientes) => {
    fijar({ pendientes })
    if (pendientes && estado.fase !== 'enviando') programar()
  })
  addEventListener('online', () => programar(0))
  document.addEventListener('visibilitychange', () => { if (!document.hidden) programar(0) })
  setInterval(() => { if (!document.hidden && estado.fase === 'listo') programar(0) }, 60_000)
  programar(0)
}

