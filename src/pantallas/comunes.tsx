import { useState, type ReactNode } from 'react'
import { grupoEstado, nombreGrupo } from '../nucleo/estado'
import { TIPOS, type Tipo } from '../nucleo/tipo'
import { ETIQUETA, type Situacion } from '../nucleo/situacion'
import { ir, volver } from '../ruta'
import { useSincronizacion } from '../sinc'

const TRAZOS = {
  atras: 'M15 5l-7 7 7 7',
  ajustes: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 7a2 2 0 104 0 2 2 0 10-4 0M6 17a2 2 0 104 0 2 2 0 10-4 0',
  escanear: 'M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3M8 8h3v3H8zM13 8h3v3h-3zM8 13h3v3H8zM13 13h1M16 13v3M13 16h1',
  camara: 'M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.2 3.2 0 100 6.4 3.2 3.2 0 000-6.4',
  luz: 'M13 3L6 13h5l-1 8 7-10h-5z',
  mas: 'M12 5v14M5 12h14',
  cerrar: 'M6 6l12 12M18 6L6 18',
  visto: 'M5 12.5l4.5 4.5L19 7.5',
  buscar: 'M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 000-13M15.5 15.5L20 20',
  subir: 'M12 16V4M7 9l5-5 5 5M5 20h14',
  bajar: 'M12 4v12M7 11l5 5 5-5M5 20h14',
  lista: 'M4 5h16v14H4zM4 10h16M4 15h16M9 5v14',
  sig: 'M9 5l7 7-7 7',
}
export const Icono = ({ n }: { n: keyof typeof TRAZOS }) => (
  <svg viewBox="0 0 24 24" className="icono" aria-hidden="true"><path d={TRAZOS[n]} /></svg>
)

export function Barra({ titulo, detalle, children, atras = true }: { titulo: string; detalle?: string; children?: ReactNode; atras?: boolean }) {
  return (
    <header className="barra">
      {atras && <button className="icono-btn" aria-label="Volver" onClick={() => volver()}><Icono n="atras" /></button>}
      <div className="barra-texto"><h1>{titulo}</h1>{detalle && <p>{detalle}</p>}</div>
      {children}
    </header>
  )
}
/** Estado del envío a la hoja, en una línea. */
export function EstadoSinc() {
  const e = useSincronizacion()
  const hora = e.ultima && new Date(e.ultima).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })
  const pend = e.pendientes ? `${e.pendientes} ${e.pendientes === 1 ? 'cambio' : 'cambios'} por enviar` : ''
  const texto = {
    local: 'Solo en este equipo · conectar hoja',
    enviando: 'Sincronizando…',
    listo: pend || (hora ? `Sincronizado ${hora}` : 'Hoja conectada'),
    sinRed: `Sin conexión${pend ? ` · ${pend}` : ''}`,
    error: 'Error al sincronizar · ver',
  }[e.fase]
  return <button className={`estado-sinc ${e.fase}`} onClick={() => ir('ajustes')}><i aria-hidden="true" />{texto}</button>
}

export const Etiqueta = ({ codigo }: { codigo: string }) =>
  codigo ? <span className="codigo">{codigo}</span> : <span className="codigo sin">Sin código</span>
export const Marca = ({ s }: { s: Situacion }) => <span className={`marca ${s}`}>{ETIQUETA[s]}</span>
/** Cambia entre equipos y mobiliario sin sumar pasos al botón «atrás». */
export function PestanasTipo({ tipo, bienes, ruta }: { tipo: Tipo; bienes: { tipo: Tipo }[]; ruta: string }) {
  return (
    <div className="tipos-bien" role="group" aria-label="Grupo">
      {TIPOS.map((t) => (
        <button key={t.id} aria-pressed={tipo === t.id} onClick={() => location.replace(`#/${ruta}${t.id === 'mobiliario' ? '?tipo=mobiliario' : ''}`)}>
          {t.nombre} <b>{bienes.filter((b) => b.tipo === t.id).length}</b></button>
      ))}
    </div>
  )
}
/** Estado físico del equipo, con el texto original si dice algo más. */
export const Estado = ({ texto }: { texto: string }) => {
  const g = grupoEstado(texto)
  return <span className={`equipo ${g}`} title={texto || undefined}>{nombreGrupo(g)}</span>
}
export const Avance = ({ hechos, total }: { hechos: number; total: number }) => (
  <div className="avance" role="progressbar" aria-label="Avance" aria-valuemin={0} aria-valuemax={total} aria-valuenow={hechos}>
    <i style={{ width: `${total ? (hechos / total) * 100 : 0}%` }} />
  </div>
)

/** Ejecuta una tarea lenta mostrando que está en curso y, si falla, por qué. */
export function useTarea() {
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const correr = async (f: () => Promise<unknown>) => {
    setOcupado(true)
    setError('')
    try { await f() } catch (e) { setError((e as Error).message || 'No se pudo completar.') } finally { setOcupado(false) }
  }
  return { ocupado, error, correr }
}
