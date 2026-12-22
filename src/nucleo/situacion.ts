import type { Bien, Verificacion } from '../db'

export type Situacion = 'presente' | 'otro' | 'nuevo' | 'pendiente'

export const ETIQUETA: Record<Situacion, string> = {
  presente: 'Presente',
  otro: 'En otro ambiente',
  nuevo: 'Nuevo',
  pendiente: 'Pendiente',
}

/** Situación de un bien en la campaña a la que pertenece `v` (o la actual, si no se verificó). */
export function situacion(b: Bien, v: Verificacion | undefined, campaniaId: string): Situacion {
  if (!v) return 'pendiente'
  if (v.labId !== b.labId) return 'otro'
  return b.origen === 'manual' && b.campaniaId === campaniaId ? 'nuevo' : 'presente'
}
