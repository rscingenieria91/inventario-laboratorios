import { useLiveQuery } from 'dexie-react-hooks'
import { campaniaActual, db } from './db'
import { situacion } from './nucleo/situacion'
import { tipoDe } from './nucleo/tipo'

/** Todo lo necesario para listas y avances (unos cientos de bienes caben en memoria sin problema). */
export function useInventario() {
  return useLiveQuery(async () => {
    const [labs, todos, campania] = await Promise.all([db.labs.orderBy('numero').toArray(), db.bienes.toArray(), campaniaActual()])
    const vs = await db.verificaciones.where('campaniaId').equals(campania.id).toArray()
    const verif = new Map(vs.map((v) => [v.bienId, v]))
    const vistos = todos.sort((a, b) => a.creado - b.creado).map((b) => ({ ...b, tipo: tipoDe(b), situacion: situacion(b, verif.get(b.id), campania.id) }))
    const fuera = vistos.filter((b) => b.origen === 'excluido')
    const bienes = vistos.filter((b) => b.origen !== 'excluido')
    return {
      /** Los que ya no figuran en la lista de Patrimonio. */
      fuera,
      /** De esos, los que se encontraron en el recorrido: baja pendiente de verificar. No cuentan en el total. */
      bajas: fuera.filter((b) => b.situacion === 'baja'),
      labs, campania, verif,
      bienes,
      /** Los que cuentan en el avance. El mobiliario se registra, pero no cuenta. */
      equipos: bienes.filter((b) => b.tipo === 'equipo'),
      mobiliario: bienes.filter((b) => b.tipo === 'mobiliario'),
    }
  })
}
export type Inventario = NonNullable<ReturnType<typeof useInventario>>
