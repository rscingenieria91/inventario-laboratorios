import { exportarExcel } from '../archivos'
import { useInventario } from '../datos'
import { ir } from '../ruta'
import { ListaBienes } from './Bienes'
import { Avance, Barra, Etiqueta, Icono, useTarea } from './comunes'

export default function Laboratorio({ labId }: { labId: string }) {
  const inv = useInventario()
  const { ocupado, error, correr } = useTarea()
  const lab = inv?.labs.find((l) => l.id === labId)
  if (!inv || !lab) return null

  const suyos = inv.bienes.filter((b) => b.labId === labId)
  const ajenos = inv.bienes.filter((b) => b.labId !== labId && inv.verif.get(b.id)?.labId === labId)
  const hechos = suyos.filter((b) => b.situacion !== 'pendiente').length
  const pct = suyos.length ? Math.round((hechos / suyos.length) * 100) : 0

  return (
    <>
      <Barra titulo={`${lab.numero} · ${lab.nombre}`} detalle={lab.ambiente && `Ambiente ${lab.ambiente}`} />
      <main className="con-pie ancho-total">
        <section className="tarjeta resumen-lab">
          <div>
            <p className="cifra"><b>{hechos}</b> <span>de {suyos.length} verificados</span></p>
            <Avance hechos={hechos} total={suyos.length} />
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
        ) : <ListaBienes inv={inv} bienes={suyos} conLab={false} />}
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
