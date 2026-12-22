/** Estado físico del equipo. En los datos se guardan los términos de Patrimonio (BUENO, REGULAR…). */
export type Grupo = 'funcional' | 'regular' | 'malo' | 'obsoleto' | 'sin'
export const GRUPOS: { id: Grupo; nombre: string; valor: string }[] = [
  { id: 'funcional', nombre: 'Funcional', valor: 'BUENO' },
  { id: 'regular', nombre: 'Regular', valor: 'REGULAR' },
  { id: 'malo', nombre: 'En mal estado', valor: 'MALO' },
  { id: 'obsoleto', nombre: 'Obsoleto', valor: 'OBSOLETO' },
  { id: 'sin', nombre: 'Sin indicar', valor: '' },
]
export const nombreGrupo = (g: Grupo) => GRUPOS.find((x) => x.id === g)!.nombre

/** Reúne las distintas formas de escribir un estado: «Bueno», «REGULAR (antigüedad…)», «INOPERATIVO»… */
export function grupoEstado(texto: string): Grupo {
  const t = texto.toUpperCase()
  if (/OBSOLETO|BAJA/.test(t)) return 'obsoleto'
  if (/MALO|MAL ESTADO|INOPERATIVO|NO FUNCIONA|MALOGRAD/.test(t)) return 'malo'
  if (/REGULAR/.test(t)) return 'regular'
  if (/BUENO|NUEVO|OPERATIVO|FUNCIONAL/.test(t)) return 'funcional'
  return 'sin'
}
