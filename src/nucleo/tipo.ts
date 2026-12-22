/** Equipos de laboratorio (los que cuentan en el avance) y mobiliario (se registra, pero no cuenta). */
export type Tipo = 'equipo' | 'mobiliario'
export const TIPOS: { id: Tipo; nombre: string }[] = [
  { id: 'equipo', nombre: 'Equipos de laboratorio' },
  { id: 'mobiliario', nombre: 'Mobiliario' },
]

const MUEBLES = /^(SILLAS?|SILLON(ES)?|SOFAS?|BUTACAS?|BANCAS?|BANQUETAS?|BANQUITOS?|BANCOS? DE MADERA|TABURETES?|MES(A|ITA)S?|ESCRITORIOS?|CARPETAS?|PUPITRES?|ESTANTES?|ESTANTERIAS?|ANAQUEL(ES)?|REPISAS?|LIBREROS?|ARMARIOS?|ROPEROS?|CASILLEROS?|LOCKERS?|ARCHIVADOR(ES)?|CREDENZAS?|VITRINAS?|MOSTRADOR(ES)?|MUEBLES?|MODULOS? DE MELAMINA|PIZARRAS? (ACRILICA|DE|BLANCA)|PERCHEROS?|PODIOS?|ATRIL(ES)?|PAPELERAS?|TACHOS?|PERSIANAS?|CORTINAS?)(?![A-Z])/

/** Según la descripción: el nombre del mueble va siempre al inicio («MESA DE TRABAJO…»). */
export const tipoPorNombre = (descripcion: string): Tipo =>
  MUEBLES.test(descripcion.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase()) ? 'mobiliario' : 'equipo'

/** Lo que se eligió a mano en la ficha manda sobre la descripción. */
export const tipoDe = (b: { descripcion: string; tipo?: Tipo | '' }): Tipo => b.tipo || tipoPorNombre(b.descripcion)
