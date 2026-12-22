import { useInventario } from '../datos'
import { ir } from '../ruta'
import { Avance, Barra, EstadoSinc, Icono } from './comunes'

export default function Inicio() {
  const inv = useInventario()
  if (!inv) return null
  const hechos = inv.bienes.filter((b) => b.situacion !== 'pendiente').length
  return (
    <>
      <Barra titulo={inv.campania.nombre} atras={false}>
        <button className="icono-btn" aria-label="Ajustes" onClick={() => ir('ajustes')}><Icono n="ajustes" /></button>
      </Barra>
      <main>
        <EstadoSinc />
        <section className="total">
          <p><b>{hechos}</b> de {inv.bienes.length} bienes verificados</p>
          <Avance hechos={hechos} total={inv.bienes.length} />
        </section>
        <button className="principal ancho escanear-todo" onClick={() => ir('escanear')}><Icono n="escanear" /> Escanear</button>
        <button className="ancho" onClick={() => ir('importar')}>Cargar lista general de Patrimonio</button>
        <ul className="lista">
          {inv.labs.map((l) => {
            const suyos = inv.bienes.filter((b) => b.labId === l.id)
            const ok = suyos.filter((b) => b.situacion !== 'pendiente').length
            return (
              <li key={l.id} className="lab">
                <a href={`#/lab/${l.id}`}>
                  <span className="lab-num">{l.numero}</span>
                  <span className="lab-datos">
                    <b>{l.nombre}</b>
                    <small>{suyos.length ? `${ok} de ${suyos.length} verificados` : 'Sin lista cargada'}</small>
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
