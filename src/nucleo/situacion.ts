import type { Bien, Verificacion } from '../db'

export type Situacion = 'presente' | 'otro' | 'nuevo' | 'pendiente' | 'baja'

export const ETIQUETA: Record<Situacion, string> = {
  presente: 'Presente',
  otro: 'En otro ambiente',
  nuevo: 'Nuevo',
  pendiente: 'Pendiente',
  baja: 'Baja pendiente de verificar',
}

/** Situación de un bien en la campaña a la que pertenece `v` (o la actual, si no se verificó). */
export function situacion(b: Bien, v: Verificacion | undefined, campaniaId: string): Situacion {
  if (!v) return 'pendiente'
  // Ya no figura en la lista de Patrimonio, pero alguien lo encontró.
  if (b.origen === 'excluido') return 'baja'
  if (v.labId !== b.labId) return 'otro'
  return b.origen === 'manual' && b.campaniaId === campaniaId ? 'nuevo' : 'presente'
}
