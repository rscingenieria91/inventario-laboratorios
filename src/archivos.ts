import { db, campaniaActual, TABLAS, type Foto } from './db'
import { aDataUrl, reducir } from './imagen'
import { crearReporte, type DatosReporte } from './nucleo/excel'

/** En el celular abre "Compartir" (WhatsApp, Drive…); si no se puede, descarga. */
async function entregar(blob: Blob, nombre: string) {
  const archivo = new File([blob], nombre, { type: blob.type })
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [archivo] })) {
    try {
      await navigator.share({ files: [archivo] })
      return
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = nombre
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}

const hoy = () => new Date().toLocaleDateString('sv')

export async function exportarExcel(labId?: string) {
  const usados = new Set((await db.bienes.toArray()).filter((b) => b.origen !== 'excluido').map((b) => b.labId))
  const labs = (await db.labs.orderBy('numero').toArray()).filter((l) => (labId ? l.id === labId : usados.has(l.id)))
  const ids = new Set(labs.map((l) => l.id))
  const campania = await campaniaActual()
  const verificaciones = await db.verificaciones.toArray()
  const vistos = new Set(verificaciones.filter((v) => v.campaniaId === campania.id).map((v) => v.bienId))
  const bienes = (await db.bienes.toArray()).filter((b) => ids.has(b.labId) && (b.origen !== 'excluido' || vistos.has(b.id)))
  const fotos: DatosReporte['fotos'] = new Map()
  for (const b of bienes) {
    const f = await db.fotos.where('bienId').equals(b.id).filter((x) => !!x.imagen).first()
    if (!f) continue
    const r = await reducir(f.imagen!, 360, 0.75)
    fotos.set(b.id, { base64: await aDataUrl(r.blob), ancho: r.ancho, alto: r.alto })
  }
  const libro = await crearReporte({
    campania,
    // El reporte de un solo laboratorio también debe nombrar los otros ambientes.
    labs, bienes, verificaciones, fotos,
  }, await db.labs.toArray())
  const datos = await libro.xlsx.writeBuffer()
  const nombre = labId ? `Inventario_${labs[0].numero}_${hoy()}.xlsx` : `Inventario_general_${hoy()}.xlsx`
  await entregar(new Blob([datos], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), nombre)
}

const FORMATO = 'inventario-laboratorios/1'

export async function crearCopia(): Promise<Blob> {
  const fotos = []
  for (const f of await db.fotos.toArray()) fotos.push({ ...f, imagen: f.imagen && (await aDataUrl(f.imagen)) })
  return new Blob([JSON.stringify({
    formato: FORMATO,
    labs: await db.labs.toArray(),
    bienes: await db.bienes.toArray(),
    campanias: await db.campanias.toArray(),
    verificaciones: await db.verificaciones.toArray(),
    fotos,
  })], { type: 'application/json' })
}
export const guardarCopia = async () => entregar(await crearCopia(), `copia-inventario-${hoy()}.json`)

export async function leerCopia(archivo: Blob) {
  let c
  try { c = JSON.parse(await archivo.text()) } catch { /* se informa abajo */ }
  if (c?.formato !== FORMATO || !c.labs?.length || !c.campanias?.length) throw new Error('El archivo no es una copia de seguridad de esta app.')
  return c
}
/** Reemplaza todo el contenido por el de la copia. */
export async function restaurarCopia(c: Awaited<ReturnType<typeof leerCopia>>) {
  const fotos: Foto[] = []
  for (const f of c.fotos) fotos.push({ ...f, imagen: f.imagen ? await (await fetch(f.imagen)).blob() : undefined })
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear()
    await db.labs.bulkAdd(c.labs)
    await db.bienes.bulkAdd(c.bienes)
    await db.campanias.bulkAdd(c.campanias)
    await db.verificaciones.bulkAdd(c.verificaciones)
    await db.fotos.bulkAdd(fotos)
    // Lo restaurado se vuelve a enviar a la hoja, si hay una conectada.
    await Promise.all(TABLAS.map((t) => db.table(t).toCollection().modify({ sinc: 0, mod: Date.now() })))
  })
}
