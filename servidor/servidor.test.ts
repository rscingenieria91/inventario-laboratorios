import { describe, expect, it } from 'vitest'
// @ts-expect-error módulo JS sin tipos
import { crearServidor } from './simulador.mjs'

const fila = (id: string, mod: number, extra = {}) => ({ id, mod, ...extra })

describe('servidor en Google Sheets', () => {
  it('rechaza una clave incorrecta', () => {
    const s = crearServidor()
    expect(s.pedir({ accion: 'probar', clave: 'X' })).toMatchObject({ ok: false, error: expect.stringContaining('clave') })
  })

  it('guarda, devuelve solo lo nuevo y gana el cambio más reciente', () => {
    const s = crearServidor()
    const k = s.clave
    const a = s.pedir({ accion: 'sincronizar', clave: k, desde: 0, cambios: { bienes: [fila('b-1', 10, { codigo: '0672275190001', descripcion: 'Torno' })] } })
    expect(a.cambios.bienes).toHaveLength(1)
    // Los códigos quedan como texto, con sus ceros.
    expect(s.hojas.get('Bienes').celdas[1]).toContain('0672275190001')

    const b = s.pedir({ accion: 'sincronizar', clave: k, desde: a.rev, cambios: { bienes: [fila('b-1', 5, { descripcion: 'Viejo' })] } })
    expect(b.cambios.bienes).toHaveLength(0)
    const c = s.pedir({ accion: 'sincronizar', clave: k, desde: a.rev, cambios: { bienes: [fila('b-1', 20, { descripcion: 'Torno paralelo' })] } })
    expect(c.cambios.bienes[0]).toMatchObject({ descripcion: 'Torno paralelo', codigo: '0672275190001', mod: 20 })
  })

  it('propaga eliminaciones y arma la pestaña Inventario actual', () => {
    const s = crearServidor()
    const k = s.clave
    s.pedir({
      accion: 'sincronizar', clave: k, desde: 0, cambios: {
        labs: [fila('lab-101', 0, { numero: '101' }), fila('lab-104', 0, { numero: '104' })],
        campanias: [fila('inv-2026', 0, { nombre: 'Inventario 2026', creada: 1 })],
        bienes: [fila('b-1', 1, { labId: 'lab-101', descripcion: 'Torno', origen: 'lista', creado: 1 }), fila('b-2', 1, { labId: 'lab-101', descripcion: 'Fresa', origen: 'lista', creado: 2 }), fila('b-3', 1, { labId: 'lab-101', descripcion: 'Baja', origen: 'excluido', creado: 3 }), fila('b-4', 1, { labId: 'lab-104', descripcion: 'Soldadora', origen: 'excluido', creado: 4 })],
        verificaciones: [fila('inv-2026|b-1', 1, { campaniaId: 'inv-2026', bienId: 'b-1', labId: 'lab-104', fecha: 1 }), fila('inv-2026|b-4', 1, { campaniaId: 'inv-2026', bienId: 'b-4', labId: 'lab-104', fecha: 1 })],
      },
    })
    const vista = s.hojas.get('Inventario actual').celdas
    expect(vista.slice(2).map((f: string[]) => [f[2], f[3]])).toEqual([['Torno', 'EN OTRO AMBIENTE'], ['Fresa', 'NO ENCONTRADO'], ['Soldadora', 'BAJA PENDIENTE DE VERIFICAR']])

    const r = s.pedir({ accion: 'sincronizar', clave: k, desde: 0, eliminados: [{ tabla: 'verificaciones', id: 'inv-2026|b-1', mod: 2 }] })
    expect(r.cambios.verificaciones).toHaveLength(1)
    expect(r.eliminados).toEqual([{ tabla: 'verificaciones', id: 'inv-2026|b-1', mod: 2 }])
    expect(s.hojas.get('Inventario actual').celdas[2][3]).toBe('NO ENCONTRADO')
  })

  it('sube una foto a Drive y la devuelve', () => {
    const s = crearServidor()
    const base64 = Buffer.from('jpeg-de-prueba').toString('base64')
    const r = s.pedir({ accion: 'subirFoto', clave: s.clave, base64, nombre: 'x.jpg', foto: fila('f1', 3, { bienId: 'b-1', fecha: 3 }) })
    expect(r.foto).toMatchObject({ id: 'f1', archivoId: 'archivo1' })
    expect(s.pedir({ accion: 'bajarFoto', clave: s.clave, archivoId: 'archivo1' }).base64).toBe(base64)
  })
})
