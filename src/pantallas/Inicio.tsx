import { useInventario } from '../datos'
import type { CSSProperties } from 'react'
import { GRUPOS, grupoEstado } from '../nucleo/estado'
import type { Situacion } from '../nucleo/situacion'
import { ir } from '../ruta'
import { Avance, Barra, EstadoSinc, Icono } from './comunes'

export default function Inicio() {
  const inv = useInventario()
  if (!inv) return null
  const total = inv.bienes.length
  const de = (s: Situacion) => inv.bienes.filter((b) => b.situacion === s).length
  const pendientes = de('pendiente')
  const hechos = total - pendientes
  const pct = total ? Math.round((hechos / total) * 100) : 0
  return (
    <>
      <Barra titulo={inv.campania.nombre} detalle="Laboratorios · Universidad Andina del Cusco" atras={false}>
        <button className="icono-btn" aria-label="Ajustes" onClick={() => ir('ajustes')}><Icono n="ajustes" /></button>
      </Barra>
      <main className="ancho-total inicio">
        <EstadoSinc />
        <section className="tarjeta panel">
          <div className="anillo" style={{ '--p': pct } as CSSProperties} role="img" aria-label={`${pct}% verificado`}><span>{pct}%</span></div>
          <div className="panel-datos">
            <p className="cifra"><b>{hechos}</b> <span>de {total} bienes verificados</span></p>
            <dl className="kpis">
              <div className="presente"><dt>Presentes</dt><dd>{de('presente')}</dd></div>
              <div className="pendiente"><dt>Pendientes</dt><dd>{pendientes}</dd></div>
              <div className="nuevo"><dt>Nuevos</dt><dd>{de('nuevo')}</dd></div>
              <div className="otro"><dt>Otro ambiente</dt><dd>{de('otro')}</dd></div>
            </dl>
          </div>
          <div className="panel-acciones">
            <button className="principal escanear-todo" onClick={() => ir('escanear')}><Icono n="escanear" /> Escanear</button>
            <div className="fila">
              <button className="secundario" onClick={() => ir('bienes')}><Icono n="lista" /> Ver bienes</button>
              <button className="secundario" onClick={() => ir('importar')}><Icono n="subir" /> Cargar lista</button>
            </div>
          </div>
        </section>

        {inv.bajas.length > 0 && <a className="aviso bajas" href="#/bienes/bajas"><b>{inv.bajas.length}</b> {inv.bajas.length === 1 ? 'baja pendiente' : 'bajas pendientes'} de verificar <Icono n="sig" /></a>}
        {total > 0 && (
          <>
            <h2 className="seccion">Estado de los equipos</h2>
            <div className="estados">
              {GRUPOS.map((g) => (
                <a key={g.id} className={`tarjeta equipo ${g.id}`} href={`#/bienes?estado=${g.id}`}>
                  <b>{inv.bienes.filter((b) => grupoEstado(b.estado) === g.id).length}</b><span>{g.nombre}</span></a>
              ))}
            </div>
          </>
        )}

        <h2 className="seccion">Laboratorios</h2>
        <ul className="labs">
          {inv.labs.map((l) => {
            const suyos = inv.bienes.filter((b) => b.labId === l.id)
            const ok = suyos.filter((b) => b.situacion !== 'pendiente').length
            const p = suyos.length ? Math.round((ok / suyos.length) * 100) : 0
            return (
              <li key={l.id} className="tarjeta lab">
                <a href={`#/lab/${l.id}`}>
                  <span className="lab-num">{l.numero}</span>
                  <span className="lab-datos">
                    <b>{l.nombre}</b>
                    <small>{suyos.length ? `${ok} de ${suyos.length} verificados · ${p}%` : 'Sin lista cargada'}</small>
                    <Avance hechos={ok} total={suyos.length} />
                  </span>
                </a>
                <button className="escanear" aria-label={`Escanear en ${l.numero}`} onClick={() => ir(`escanear/${l.id}`)}><Icono n="escanear" /></button>
              </li>
            )
          })}
        </ul>
      </main>
    </>
  )
}
