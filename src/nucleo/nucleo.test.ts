import { describe, expect, it } from 'vitest'
import type { Bien, Lab, Verificacion } from '../db'
import { claveCodigo, interpretarLectura, labDeUbicacion, limpiarCodigo } from './codigos'
import { crearReporte, leerExcel } from './excel'
import { leerFilas } from './importar'
import { planificar } from './actualizar'
import { grupoEstado } from './estado'
import { tipoDe, tipoPorNombre } from './tipo'
import { situacion } from './situacion'

describe('códigos', () => {
  it('recupera códigos que Excel guardó en notación científica o con decimales', () => {
    expect(limpiarCodigo('9.90000010142E11')).toBe('990000010142')
    expect(limpiarCodigo('672275190001.0')).toBe('672275190001')
    expect(limpiarCodigo(170000003562)).toBe('170000003562')
  })
  it('trata S/C y espacios como sin código', () => {
    for (const v of ['S/C', ' s/n ', '\n          ', '-', null, undefined]) expect(limpiarCodigo(v)).toBe('')
  })
  it('compara sin importar guiones, minúsculas ni ceros a la izquierda', () => {
    expect(claveCodigo('bi-0045881')).toBe(claveCodigo('BI0045881'))
    expect(claveCodigo('001234567')).toBe(claveCodigo(1234567))
    expect(claveCodigo('BI0045881')).not.toBe(claveCodigo('BI45881'))
  })
})

describe('etiquetas con QR', () => {
  it('un QR puede traer solo el código', () => {
    expect(interpretarLectura('210000000085')).toEqual({ candidatos: ['210000000085'], ambiente: '' })
  })
  it('saca el código y el ambiente de un QR con varios datos', () => {
    const r = interpretarLectura('INV-2026\n210000000085\nBOMBA DE ACCIONAMIENTO MAGNETICO\n001LA3507')
    expect(r.ambiente).toBe('001LA3507')
    expect(r.candidatos[0]).toBe('210000000085')
    expect(interpretarLectura('https://inventario.uandina.edu.pe/bien?cod=210000000085&amb=001LA3507')).toMatchObject({ candidatos: ['210000000085'], ambiente: '001LA3507' })
    expect(interpretarLectura('CODIGO: 210000000085 | AMBIENTE: 001LA3507').candidatos[0]).toBe('210000000085')
  })
  it('reconoce la etiqueta de un ambiente sola', () => {
    expect(interpretarLectura('001LA3507')).toEqual({ candidatos: [], ambiente: '001LA3507' })
  })
  it('ubica el laboratorio por ambiente o por número', () => {
    const ls = [{ numero: '101', ambiente: '001LA3101' }, { numero: '504', ambiente: '001LA3507' }]
    expect(labDeUbicacion('001LA3507', ls)?.numero).toBe('504')
    expect(labDeUbicacion('TALLER DE ELECTRICIDAD ING-504', ls)?.numero).toBe('504')
    expect(labDeUbicacion('001LA9999', ls)).toBeUndefined()
    expect(labDeUbicacion('PISO 2', ls)).toBeUndefined()
  })
})

describe('lectura de listas', () => {
  it('lee el formato de Patrimonio (IDBIEN)', () => {
    const r = leerFilas([[null, 'IDBIEN', 'DESCRIPCION', 'RESPONSABLE', 'AMBIENTE', 'AMBIENTE DETALLE'],
      [null, 210000000085, 'BOMBA MAGNETICA - :', 'X', '001LA3101', 'TALLER ING - 101']])!
    expect(r.bienes[0]).toMatchObject({ codigo: '210000000085', descripcion: 'BOMBA MAGNETICA' })
    expect(r.ubicaciones).toEqual(['001LA3101'])
  })
  it('lee la columna de ambiente de una lista general sin confundirla con el código', () => {
    const r = leerFilas([
      ['COD. AMBIENTE', 'NOMBRE AMBIENTE', 'CODIGO PATRIMONIAL', 'DESCRIPCION'],
      ['001LA3507', 'TALLER ING-504', '210000000085', 'BOMBA'],
      ['001LA9999', 'OTRO', '210000000086', 'MESA'],
    ])!
    expect(r.bienes.map((b) => b.codigo)).toEqual(['210000000085', '210000000086'])
    expect(r.bienes[0].descripcion).toBe('BOMBA')
    expect(r.ubicaciones).toEqual(['001LA3507', '001LA9999'])
  })
  it('lee la lista, conserva bienes sin código y omite leyendas, totales y repetidos', () => {
    const r = leerFilas([
      ['TALLER 108'],
      ['NRO', 'CODIGO', 'DESCRIPCIÓN', 'ESTADO EN FUENTE', 'MARCA', 'OBSERVACIONES'],
      ['1.0', '9.90000010142E11', '01 CAJA DE JUEGO DE DADO', '5.0', 'Stanley'],
      ['\n    ', '\n    ', 'TALADRO BOSCH', '5.0'],
      [2, 'BI0045881', 'BRAZO ROBOT', 'BUENO'],
      [2, 'BI0045881', 'ARTIFICIAL - :', 'BUENO'],
      [null, 'VALOR', 'ESTADO DE LOS EQUIPOS'],
      [null, '1.0', 'Totalmente inoperativo'],
      [null, null, null, 'Total informado', { formula: 'SUM(D1)', result: 34 }],
    ])!
    expect(r.bienes.map((b) => [b.codigo, b.descripcion, b.estado])).toEqual([
      ['990000010142', '01 CAJA DE JUEGO DE DADO', '5'],
      ['', 'TALADRO BOSCH', '5'],
      ['BI0045881', 'BRAZO ROBOT', 'BUENO'],
    ])
    expect(r.omitidas.map((o) => o.fila)).toEqual([6, 7, 8])
  })
  it('devuelve null sin encabezado', () => expect(leerFilas([['a', 'b'], [1, 2]])).toBeNull())
})

const labs: Lab[] = [
  { id: 'a', numero: '101', nombre: 'Control', ambiente: 'X', mod: 0, sinc: 0 },
  { id: 'b', numero: '104', nombre: 'Agro', ambiente: 'Y', mod: 0, sinc: 0 },
]
const bien = (id: string, extra: Partial<Bien> = {}): Bien => ({
  id, clave: id, mod: 0, sinc: 0, codigo: `67227519000${id}`, descripcion: `Bien ${id}`, estado: 'BUENO', marca: '', modelo: '', serie: '', uso: '',
  observaciones: '', labId: 'a', origen: 'lista', campaniaId: 'c', creado: +id, ...extra,
})
const verif = (bienId: string, labId = 'a', campaniaId = 'c'): Verificacion => ({ id: bienId + campaniaId, bienId, labId, campaniaId, metodo: 'escaneo', fecha: 1, mod: 0, sinc: 0 })

describe('lista actualizada', () => {
  const fila = (b: Bien, labId = b.labId, extra: Partial<Bien> = {}) => {
    const { codigo, descripcion, estado, marca, modelo, serie, uso, observaciones } = { ...b, ...extra }
    return { labId, bien: { codigo, descripcion, estado, marca, modelo, serie, uso, observaciones } }
  }
  const reg = (id: string, extra: Partial<Bien> = {}) => { const b = bien(id, extra); return { ...b, clave: claveCodigo(b.codigo) } }
  it('separa nuevos, cambios, traslados, adoptados, ausentes e iguales', () => {
    const r = [reg('1'), reg('2', { estado: '' }), reg('3'), reg('4', { origen: 'manual' }), reg('5'), reg('6', { labId: 'b' })]
    const p = planificar(r, [fila(r[0]), fila(r[1], 'a', { estado: 'MALO', marca: '' }), fila(r[2], 'b'), fila(r[3]), fila(reg('9'))])
    expect(p.iguales).toBe(1)
    expect(p.cambios.map((c) => [c.previo.id, c.campos])).toEqual([['2', { estado: 'MALO' }]])
    expect(p.movidos.map((c) => [c.previo.id, c.labId])).toEqual([['3', 'b']])
    expect(p.adoptados.map((b) => b.id)).toEqual(['4'])
    expect(p.nuevos.map((n) => n.bien.codigo)).toEqual(['672275190009'])
    expect(p.ausentes.map((b) => b.id)).toEqual(['5', '6'])
    expect(p.parecidos).toEqual([])
  })
  it('la lista de Patrimonio respeta la descripción propia y la propia no mueve ni da faltantes', () => {
    const r = [reg('1', { descripcion: 'COCINA A GAS CON HORNO' }), reg('2')]
    const p = planificar(r, [fila(r[0], 'a', { descripcion: 'COCINA A GAS', estado: '' }), fila(r[1])])
    expect([p.cambios.length, p.iguales, p.conservados.map((c) => c.campos)]).toEqual([0, 2, [{ descripcion: 'COCINA A GAS' }]])
    const q = planificar([reg('3', { estado: 'BUENO', marca: 'Sin marca', modelo: '', serie: 'ab-1' })], [fila(reg('3'), 'a', { estado: 'REGULAR', marca: 'HP', modelo: 'X1', serie: 'AB 1' })])
    expect([q.cambios[0].campos, q.conservados[0].campos]).toEqual([{ marca: 'HP', modelo: 'X1' }, { estado: 'REGULAR' }])
    const d = planificar(r, [fila(r[0], 'b', { descripcion: 'COCINA', estado: 'MALO' })], 'detalle')
    expect(d.cambios[0].campos).toEqual({ descripcion: 'COCINA', estado: 'MALO' })
    expect([d.movidos.length, d.ausentes.length]).toEqual([0, 0])
  })
  it('un bien excluido vuelve si la lista lo trae y no se da por ausente otra vez', () => {
    const p = planificar([reg('1', { origen: 'excluido' }), reg('2', { origen: 'excluido' })], [fila(reg('1'))])
    expect([p.adoptados.map((b) => b.id), p.nuevos.length, p.ausentes.length]).toEqual([['1'], 0, 0])
  })
  it('avisa de un bien que parece reetiquetado', () => {
    const r = [reg('1', { serie: 'SN-4401' }), reg('2')]
    const p = planificar(r, [fila(r[0], 'b', { codigo: '210000000001', descripcion: 'Otro nombre' }), fila(r[1], 'a', { codigo: '210000000002' })])
    expect(p.parecidos.map((x) => [x.antes.id, x.ahora.bien.codigo])).toEqual([['1', '210000000001'], ['2', '210000000002']])
  })
})

describe('situación y reporte', () => {
  it('distingue presente, otro ambiente, nuevo y pendiente', () => {
    expect(situacion(bien('1'), verif('1'), 'c')).toBe('presente')
    expect(situacion(bien('1'), verif('1', 'b'), 'c')).toBe('otro')
    expect(situacion(bien('1', { origen: 'manual' }), verif('1'), 'c')).toBe('nuevo')
    expect(situacion(bien('1', { origen: 'manual', campaniaId: 'vieja' }), verif('1'), 'c')).toBe('presente')
    expect(situacion(bien('1'), undefined, 'c')).toBe('pendiente')
    expect(situacion(bien('1', { origen: 'excluido' }), verif('1', 'b'), 'c')).toBe('baja')
  })
  it('agrupa los estados del equipo aunque se escriban distinto', () => {
    expect(['Bueno', 'REGULAR (ANTIGÚEDAD MAYOR A 10 AÑOS)', 'INOPERATIVO', 'MALO', 'OBSOLETO/BAJA', ''].map(grupoEstado))
      .toEqual(['bueno', 'regular', 'malo', 'malo', 'obsoleto', 'sin'])
  })
  it('separa el mobiliario de los equipos por la descripción, salvo que se elija a mano', () => {
    for (const t of ['SILLA FIJA DE METAL', 'Sillón giratorio', 'MESA DE TRABAJO PERSONALIZADA', 'TABURETE GIRATORIO', 'PIZARRA ACRILICA 2.44X1.22', 'ESTANTE ABIERTO', 'BANCA DE MADERA']) expect([t, tipoPorNombre(t)]).toEqual([t, 'mobiliario'])
    for (const t of ['MÓDULO DE ENSAYO', 'BANCO DE PRUEBAS HIDRAULICO', 'TALADRO DE BANCO', 'ROBOT DE SOBREMESA', 'MONITOR INTERACTIVO', 'PIZARRA INTERACTIVA', 'ESMERIL DE BANCO']) expect([t, tipoPorNombre(t)]).toEqual([t, 'equipo'])
    expect([tipoDe({ descripcion: 'MESA VIBRATORIA', tipo: 'equipo' }), tipoDe({ descripcion: 'MESA', tipo: '' })]).toEqual(['equipo', 'mobiliario'])
  })
  it('exporta un Excel que se puede volver a cargar, ignorando inventarios anteriores', async () => {
    const libro = await crearReporte({
      campania: { id: 'c', nombre: 'Inventario 2026', creada: 1, mod: 0, sinc: 0 }, labs,
      bienes: [bien('1'), bien('2'), bien('3', { origen: 'manual' }), bien('4'), bien('5', { origen: 'excluido' }), bien('6', { descripcion: 'SILLA FIJA' }), bien('7', { descripcion: 'MESA', creado: 0 })],
      verificaciones: [verif('6'), verif('5'), verif('1'), verif('2', 'b'), verif('3'), verif('4', 'a', 'vieja')], fotos: new Map(),
    })
    const datos = (await libro.xlsx.writeBuffer()) as unknown as ArrayBuffer
    expect((libro.getWorksheet('Resumen')!.getRow(5).values as unknown[]).slice(4)).toEqual([4, 1, 1, 1, 1, 1, 4, 0, 0, 0, 0, 2, 1])
    const situaciones = [2, 3, 4, 5, 6, 7, 8].map((n) => libro.getWorksheet('101 Control')!.getRow(n).getCell(4).value)
    expect(situaciones).toEqual(['PRESENTE', 'EN OTRO AMBIENTE', 'NUEVO', 'NO ENCONTRADO', 'NO ENCONTRADO', 'PRESENTE', 'BAJA PENDIENTE DE VERIFICAR'])
    const [hoja] = await leerExcel(datos)
    expect(hoja.lectura.bienes.map((b) => b.codigo)).toEqual(['672275190001', '672275190002', '672275190003', '672275190004', '672275190007', '672275190006', '672275190005'])
  })
})
