import { useState } from 'react'
import { exportarExcel } from '../archivos'
import { useInventario } from '../datos'
import { claveCodigo } from '../nucleo/codigos'
import { ETIQUETA, type Situacion } from '../nucleo/situacion'
import { ir } from '../ruta'
import { Barra, Etiqueta, Icono, Marca, useTarea } from './comunes'

const plano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export default function Laboratorio({ labId }: { labId: string }) {
  const inv = useInventario()
  const [filtro, setFiltro] = useState<Situacion | 'todos'>('todos')
  const [busca, setBusca] = useState('')
  const { ocupado, error, correr } = useTarea()
  const lab = inv?.labs.find((l) => l.id === labId)
  if (!inv || !lab) return null

  const suyos = inv.bienes.filter((b) => b.labId === labId)
  const ajenos = inv.bienes.filter((b) => b.labId !== labId && inv.verif.get(b.id)?.labId === labId)
  const cuenta = (s: Situacion) => suyos.filter((b) => b.situacion === s).length
  const q = plano(busca.trim())
  const qc = claveCodigo(busca)
  const visibles = suyos.filter((b) =>
    (filtro === 'todos' || b.situacion === filtro) &&
    (!q || plano(`${b.descripcion} ${b.marca} ${b.modelo} ${b.serie}`).includes(q) || (!!qc && b.clave.includes(qc))))

  return (
    <>
      <Barra titulo={`${lab.numero} ${lab.nombre}`} detalle={lab.ambiente && `Ambiente ${lab.ambiente}`} />
      <main className="con-pie">
        <div className="acciones">
          <button onClick={() => ir(`importar/${labId}`)}>Cargar lista</button>
          <button onClick={() => ir(`nuevo/${labId}`)}>Agregar bien</button>
          <button disabled={ocupado || !suyos.length} onClick={() => correr(() => exportarExcel(labId))}>{ocupado ? 'Preparando…' : 'Exportar Excel'}</button>
        </div>
        {error && <p className="aviso mal" role="alert">{error}</p>}
        {suyos.length === 0 ? (
          <div className="vacio">
            <h2>Este laboratorio aún no tiene bienes</h2>
            <p>Carga la lista de Patrimonio en Excel, o empieza a escanear y registra cada bien sobre la marcha.</p>
          </div>
        ) : (
          <>
            <input type="search" placeholder="Buscar por nombre, código o serie" aria-label="Buscar" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <div className="filtros">
              <button aria-pressed={filtro === 'todos'} onClick={() => setFiltro('todos')}>Todos {suyos.length}</button>
              {(['pendiente', 'presente', 'nuevo', 'otro'] as const).filter((s) => cuenta(s) || filtro === s).map((s) => (
                <button key={s} aria-pressed={filtro === s} onClick={() => setFiltro(s)}>{ETIQUETA[s]} {cuenta(s)}</button>
              ))}
            </div>
            <ul className="lista">
              {visibles.map((b) => (
                <li key={b.id}>
                  <a className="bien" href={`#/bien/${b.id}`}><span>{b.descripcion}</span><Etiqueta codigo={b.codigo} /><Marca s={b.situacion} /></a>
                </li>
              ))}
            </ul>
            {!visibles.length && <p className="nota">Ningún bien coincide.</p>}
          </>
        )}
        {ajenos.length > 0 && (
          <>
            <h2>Encontrados aquí, asignados a otro ambiente</h2>
            <ul className="lista">
              {ajenos.map((b) => (
                <li key={b.id}><a className="bien" href={`#/bien/${b.id}`}><span>{b.descripcion}</span><Etiqueta codigo={b.codigo} />
                  <span className="marca otro">Del {inv.labs.find((l) => l.id === b.labId)?.numero}</span></a></li>
              ))}
            </ul>
          </>
        )}
      </main>
      <footer className="pie"><button className="principal" onClick={() => ir(`escanear/${labId}`)}><Icono n="escanear" /> Escanear</button></footer>
    </>
  )
}
