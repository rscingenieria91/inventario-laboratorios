import type { Workbook } from 'exceljs'
import type { Bien, Campania, Lab, Verificacion } from '../db'
import { GRUPOS, grupoEstado } from './estado'
import { leerFilas, type Lectura } from './importar'
import { ETIQUETA, situacion, type Situacion } from './situacion'
import { tipoDe } from './tipo'

const cargar = async () => (await import('exceljs')).default

export async function leerExcel(datos: ArrayBuffer): Promise<{ hoja: string; lectura: Lectura }[]> {
  const libro = new (await cargar()).Workbook()
  await libro.xlsx.load(datos)
  return libro.worksheets.flatMap((h) => {
    const filas: unknown[][] = []
    h.eachRow({ includeEmpty: true }, (fila) => {
      filas.push(Array.isArray(fila.values) ? fila.values.slice(1) : [])
    })
    const lectura = leerFilas(filas)
    return lectura?.bienes.length ? [{ hoja: h.name, lectura }] : []
  })
}

export interface DatosReporte {
  campania: Campania
  labs: Lab[]
  bienes: Bien[]
  verificaciones: Verificacion[]
  /** JPEG en base64 por bien, con sus dimensiones. */
  fotos: Map<string, { base64: string; ancho: number; alto: number }>
}

const COLOR: Record<Situacion, string> = { presente: 'FFD5EFDD', nuevo: 'FFD6E6F7', otro: 'FFFCE8C5', pendiente: 'FFF8D7D3', baja: 'FFF6D5D2' }
const fechaHora = (t: number) => new Date(t).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })

export async function crearReporte(d: DatosReporte, todosLosLabs: Lab[] = d.labs): Promise<Workbook> {
  const libro = new (await cargar()).Workbook()
  const porBien = new Map(d.verificaciones.filter((v) => v.campaniaId === d.campania.id).map((v) => [v.bienId, v]))
  const lab = new Map(todosLosLabs.map((l) => [l.id, l]))
  const cabecera = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B4F4A' } } as const

  const resumen = libro.addWorksheet('Resumen')
  resumen.addRow([d.campania.nombre]).font = { bold: true, size: 14 }
  resumen.addRow([`Generado: ${fechaHora(Date.now())}`])
  resumen.addRow([])
  const pintar = (n: number) => {
    const f = resumen.getRow(n)
    f.eachCell((c) => { c.fill = cabecera; c.font = { bold: true, color: { argb: 'FFFFFFFF' } } })
  }
  resumen.addRow(['LAB', 'NOMBRE', 'AMBIENTE', 'EQUIPOS', 'PRESENTES', 'NUEVOS', 'EN OTRO AMBIENTE', 'NO ENCONTRADOS', 'BAJA POR VERIFICAR', ...GRUPOS.map((g) => g.nombre.toUpperCase()), 'MOBILIARIO', 'MOBILIARIO VERIFICADO'])
  pintar(4)
  resumen.columns.forEach((c, i) => (c.width = [10, 42, 14, 10, 12, 10, 20, 18, 20][i] ?? 16))

  for (const l of d.labs) {
    const cuenta: Record<Situacion, number> = { presente: 0, nuevo: 0, otro: 0, pendiente: 0, baja: 0 }
    const nombre = `${l.numero} ${l.nombre}`.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31)
    const h = libro.addWorksheet(nombre, { views: [{ state: 'frozen', ySplit: 1 }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToHeight: 0 } })
    h.columns = [
      ['NRO', 6], ['CODIGO', 17], ['DESCRIPCION', 48], ['SITUACION', 18], ['ESTADO', 14], ['MARCA', 14], ['MODELO', 14], ['SERIE', 14],
      ['USO O ACTIVIDAD', 28], ['OBSERVACIONES', 34], ['ENCONTRADO EN', 16], ['VERIFICADO', 18], ['METODO', 11], ['FOTO', 16], ['GRUPO', 14],
    ].map(([header, width]) => ({ header: header as string, width: width as number }))
    h.getRow(1).eachCell((c) => { c.fill = cabecera; c.font = { bold: true, color: { argb: 'FFFFFFFF' } } })
    h.autoFilter = 'A1:O1'
    const suyos = d.bienes.filter((b) => b.labId === l.id).sort((a, b) => +(a.origen === 'excluido') - +(b.origen === 'excluido') || +(tipoDe(a) === 'mobiliario') - +(tipoDe(b) === 'mobiliario') || a.creado - b.creado)
    // El resumen cuenta solo los equipos; el mobiliario va en sus propias columnas.
    const muebles = suyos.filter((b) => b.origen !== 'excluido' && tipoDe(b) === 'mobiliario')
    const equipos = suyos.filter((b) => b.origen !== 'excluido' && tipoDe(b) === 'equipo')
    suyos.forEach((b, i) => {
      const v = porBien.get(b.id)
      const s = situacion(b, v, d.campania.id)
      if (s === 'baja' || tipoDe(b) === 'equipo') cuenta[s]++
      const donde = v && lab.get(v.labId)
      const f = h.addRow([
        i + 1, b.codigo || 'SIN CÓDIGO', b.descripcion, s === 'pendiente' ? 'NO ENCONTRADO' : ETIQUETA[s].toUpperCase(), b.estado, b.marca,
        b.modelo, b.serie, b.uso, b.observaciones, donde ? donde.numero : '', v ? fechaHora(v.fecha) : '', v ? (v.metodo === 'general' ? 'ESCANEO' : v.metodo.toUpperCase()) : '', '', tipoDe(b).toUpperCase(),
      ])
      f.alignment = { vertical: 'top', wrapText: true }
      f.getCell(4).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR[s] } }
      const foto = d.fotos.get(b.id)
      if (foto) {
        const escala = Math.min(100 / foto.ancho, 100 / foto.alto)
        f.height = 80
        h.addImage(libro.addImage({ base64: foto.base64, extension: 'jpeg' }), {
          tl: { col: 13.05, row: f.number - 0.97 },
          ext: { width: foto.ancho * escala, height: foto.alto * escala },
        })
      }
    })
    resumen.addRow([l.numero, l.nombre, l.ambiente, equipos.length, cuenta.presente, cuenta.nuevo, cuenta.otro, cuenta.pendiente, cuenta.baja,
      ...GRUPOS.map((g) => equipos.filter((b) => grupoEstado(b.estado) === g.id).length), muebles.length, muebles.filter((b) => porBien.has(b.id)).length])
  }
  return libro
}
