import { exportarExcel } from '../archivos'
import { useInventario } from '../datos'
import { ir, useRuta } from '../ruta'
import { ListaBienes } from './Bienes'
import { Avance, Barra, Estado, Etiqueta, Marca, Icono, PestanasTipo, useTarea } from './comunes'

export default function Laboratorio({ labId }: { labId: string }) {
  const inv = useInventario()
  const { ocupado, error, correr } = useTarea()
  const tipo = useRuta().consulta.get('tipo') === 'mobiliario' ? 'mobiliario' : 'equipo'
  const lab = inv?.labs.find((l) => l.id === labId)
  if (!inv || !lab) return null

  const suyos = inv.bienes.filter((b) => b.labId === labId)
  const ajenos = inv.bienes.filter((b) => b.labId !== labId && inv.verif.get(b.id)?.labId === labId)
  const bajas = inv.bajas.filter((b) => (inv.verif.get(b.id)?.labId ?? b.labId) === labId)
  const equipos = suyos.filter((b) => b.tipo === 'equipo')
  const muebles = suyos.filter((b) => b.tipo === 'mobiliario')
  const visibles = tipo === 'equipo' ? equipos : muebles
  const hechosDe = (bs: typeof suyos) => bs.filter((b) => b.situacion !== 'pendiente').length
  const hechos = hechosDe(equipos)
  const pct = equipos.length ? Math.round((hechos / equipos.length) * 100) : 0

  return (
    <>
      <Barra titulo={`${lab.numero} · ${lab.nombre}`} detalle={lab.ambiente && `Ambiente ${lab.ambiente}`} />
      <main className="con-pie ancho-total">
        <section className="tarjeta resumen-lab">
          <div>
            <p className="cifra"><b>{hechos}</b> <span>de {equipos.length} equipos verificados</span></p>
            <Avance hechos={hechos} total={equipos.length} />
            {muebles.length > 0 && <p className="nota">Mobiliario: {hechosDe(muebles)} de {muebles.length} (no cuenta en el porcentaje)</p>}
          </div>
          <span className="porcentaje">{pct}%</span>
        </section>
        <div className="acciones">
          <button className="secundario" onClick={() => ir(`importar/${labId}`)}><Icono n="subir" /> Cargar lista</button>
          <button className="secundario" onClick={() => ir(`nuevo/${labId}`)}><Icono n="mas" /> Agregar bien</button>
          <button className="secundario" disabled={ocupado || !suyos.length} onClick={() => correr(() => exportarExcel(labId))}><Icono n="bajar" /> {ocupado ? 'Preparando…' : 'Excel'}</button>
        </div>
        {error && <p className="aviso mal" role="alert">{error}</p>}
        {suyos.length === 0 ? (
          <div className="vacio tarjeta">
            <h2>Este laboratorio aún no tiene bienes</h2>
            <p>Carga la lista de Patrimonio en Excel, o empieza a escanear y registra cada bien sobre la marcha.</p>
          </div>
        ) : <>
          <PestanasTipo tipo={tipo} bienes={suyos} ruta={`lab/${labId}`} />
          {visibles.length ? <ListaBienes key={tipo} inv={inv} bienes={visibles} conLab={false} /> : <p className="nota centro">{tipo === 'equipo' ? 'Sin equipos en este ambiente.' : 'Sin mobiliario en este ambiente.'}</p>}
        </>}
        {bajas.length > 0 && (
          <>
            <h2 className="seccion">Baja pendiente de verificar</h2>
            <p className="nota">Se encontraron aquí, pero no figuran en la lista de Patrimonio. No cuentan en el total.</p>
            <ul className="lista">
              {bajas.map((b) => (
                <li key={b.id}><a className="bien" href={`#/bien/${b.id}`}><span>{b.descripcion}</span>
                  <span className="bien-pie"><Etiqueta codigo={b.codigo} /><Estado texto={b.estado} /></span><Marca s="baja" /></a></li>
              ))}
            </ul>
          </>
        )}
        {ajenos.length > 0 && (
          <>
            <h2 className="seccion">Encontrados aquí, asignados a otro ambiente</h2>
            <ul className="lista">
              {ajenos.map((b) => (
                <li key={b.id}><a className="bien" href={`#/bien/${b.id}`}><span>{b.descripcion}</span>
                  <span className="bien-pie"><Etiqueta codigo={b.codigo} /></span>
                  <span className="marca otro">Del {inv.labs.find((l) => l.id === b.labId)?.numero}</span></a></li>
              ))}
            </ul>
          </>
        )}
      </main>
      <footer className="pie"><button className="principal" onClick={() => ir(`escanear/${labId}`)}><Icono n="escanear" /> Escanear en el {lab.numero}</button></footer>
    </>
  )
}
