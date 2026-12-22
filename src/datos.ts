import { useLiveQuery } from 'dexie-react-hooks'
import { campaniaActual, db } from './db'
import { situacion } from './nucleo/situacion'

/** Todo lo necesario para listas y avances (unos cientos de bienes caben en memoria sin problema). */
export function useInventario() {
  return useLiveQuery(async () => {
    const [labs, todos, campania] = await Promise.all([db.labs.orderBy('numero').toArray(), db.bienes.toArray(), campaniaActual()])
    const vs = await db.verificaciones.where('campaniaId').equals(campania.id).toArray()
    const verif = new Map(vs.map((v) => [v.bienId, v]))
    const bienes = todos.filter((b) => b.origen !== 'excluido')
    return {
      /** Los que ya no figuran en la lista de Patrimonio. */
      fuera: todos.filter((b) => b.origen === 'excluido'),
      labs, campania, verif,
      bienes: bienes.sort((a, b) => a.creado - b.creado).map((b) => ({ ...b, situacion: situacion(b, verif.get(b.id), campania.id) })),
    }
  })
}
export type Inventario = NonNullable<ReturnType<typeof useInventario>>
