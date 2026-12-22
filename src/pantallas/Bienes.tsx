import { useMemo, useState, useSyncExternalStore } from 'react'
import { exportarExcel } from '../archivos'
import { useInventario, type Inventario } from '../datos'
import { claveCodigo } from '../nucleo/codigos'
import { GRUPOS, grupoEstado } from '../nucleo/estado'
import { ETIQUETA, type Situacion } from '../nucleo/situacion'
import { ir, useRuta } from '../ruta'
import { Barra, Estado, Etiqueta, Icono, Marca, PestanasTipo, useTarea } from './comunes'

type BienVista = Inventario['bienes'][number]
const SITUACIONES: Situacion[] = ['pendiente', 'presente', 'nuevo', 'otro', 'baja']
const plano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Pantalla ancha (computadora o tableta horizontal): tabla en vez de tarjetas. */
const consulta = typeof matchMedia === 'function' ? matchMedia('(min-width: 900px)') : undefined
export const useAncho = () => useSyncExternalStore(
  (f) => { consulta?.addEventListener('change', f); return () => consulta?.removeEventListener('change', f) },
  () => !!consulta?.matches,
)

type Columna = 'n' | 'descripcion' | 'codigo' | 'lab' | 'estado' | 'marca' | 'serie' | 'situacion' | 'fecha'
type Filtros = Partial<Record<Columna, string>>

/** Lista de bienes con búsqueda y filtros: tabla en pantalla ancha, tarjetas en el celular. */
export function ListaBienes({ inv, bienes, conLab }: { inv: Inventario; bienes: BienVista[]; conLab: boolean }) {
  const ancho = useAncho()
  const { consulta: ruta } = useRuta()
  const [f, setF] = useState<Filtros>(() => ({ estado: ruta.get('estado') ?? '' }))
  const [orden, setOrden] = useState<{ col: Columna; asc: boolean }>({ col: 'n', asc: true })
  const num = (id: string) => inv.labs.find((l) => l.id === id)?.numero ?? ''
  const fecha = (b: BienVista) => inv.verif.get(b.id)?.fecha ?? 0
  const filas = useMemo(() => bienes.map((b, i) => ({ b, n: i + 1 })), [bienes])
  const cuenta = (s: Situacion) => bienes.filter((b) => b.situacion === s).length

  const contiene = (valor: string, filtro?: string) => !filtro || plano(valor).includes(plano(filtro.trim()))
  const qc = claveCodigo(f.codigo ?? '')
  const visibles = filas.filter(({ b }) =>
    (!f.situacion || b.situacion === f.situacion) &&
    (!f.lab || b.labId === f.lab) &&
    (!f.estado || grupoEstado(b.estado) === f.estado) && contiene(`${b.marca} ${b.modelo}`, f.marca) && contiene(b.serie, f.serie) &&
    (!qc || b.clave.includes(qc)) &&
    (!f.descripcion || contiene(`${b.descripcion} ${b.marca} ${b.modelo} ${b.serie}`, f.descripcion) || (!!claveCodigo(f.descripcion) && b.clave.includes(claveCodigo(f.descripcion)))))
  const valor = ({ b, n }: (typeof filas)[number], c: Columna): string | number => ({
    n, descripcion: plano(b.descripcion), codigo: b.codigo, lab: num(b.labId), estado: GRUPOS.findIndex((g) => g.id === grupoEstado(b.estado)), marca: plano(b.marca),
    serie: b.serie, situacion: SITUACIONES.indexOf(b.situacion), fecha: fecha(b),
  })[c]
  const ordenadas = [...visibles].sort((x, y) => {
    const a = valor(x, orden.col), c = valor(y, orden.col)
    const r = typeof a === 'number' ? a - (c as number) : String(a).localeCompare(String(c), 'es', { numeric: true })
    return orden.asc ? r : -r
  })
  const pon = (c: Columna, v: string) => setF({ ...f, [c]: v })
  const hayFiltro = Object.values(f).some(Boolean)

  const chips = (
    <div className="filtros" role="group" aria-label="Situación">
      <button aria-pressed={!f.situacion} onClick={() => pon('situacion', '')}>Todos <b>{bienes.length}</b></button>
      {SITUACIONES.filter((s) => cuenta(s) || f.situacion === s).map((s) => (
        <button key={s} className={s} aria-pressed={f.situacion === s} onClick={() => pon('situacion', s)}>{ETIQUETA[s]} <b>{cuenta(s)}</b></button>
      ))}
    </div>
  )

  const chipsEstado = (
    <div className="filtros" role="group" aria-label="Estado del equipo">
      {GRUPOS.map((g) => ({ ...g, n: bienes.filter((b) => grupoEstado(b.estado) === g.id).length })).filter((g) => g.n || f.estado === g.id).map((g) => (
        <button key={g.id} className={`equipo ${g.id}`} aria-pressed={f.estado === g.id} onClick={() => pon('estado', f.estado === g.id ? '' : g.id)}>{g.nombre} <b>{g.n}</b></button>
      ))}
    </div>
  )

  if (!ancho) {
    return (
      <>
        <div className="buscador"><Icono n="buscar" />
          <input type="search" placeholder="Buscar por nombre, código o serie" aria-label="Buscar" value={f.descripcion ?? ''} onChange={(e) => pon('descripcion', e.target.value)} /></div>
        {chips}
        {chipsEstado}
        <ul className="lista tarjetas-bienes">
          {ordenadas.map(({ b }) => (
            <li key={b.id}>
              <a className="bien" href={`#/bien/${b.id}`}>
                <span>{b.descripcion}</span>
                <span className="bien-pie"><Etiqueta codigo={b.codigo} />{conLab && <span className="lab-chip">{num(b.labId)}</span>}<Estado texto={b.estado} /></span>
                <Marca s={b.situacion} />
              </a>
            </li>
          ))}
        </ul>
        {!ordenadas.length && <p className="nota centro">Ningún bien coincide.</p>}
      </>
    )
  }

  const enc = (c: Columna, children: string, clase?: string) => (
    <th key={c} className={clase} aria-sort={orden.col === c ? (orden.asc ? 'ascending' : 'descending') : 'none'}>
      <button className="ordenar" onClick={() => setOrden({ col: c, asc: orden.col === c ? !orden.asc : true })}>
        {children}<span aria-hidden="true">{orden.col === c ? (orden.asc ? '↑' : '↓') : ''}</span></button>
    </th>
  )
  const filtro = (c: Columna, ph = '') => (
    <td key={c}><input aria-label={`Filtrar ${c}`} placeholder={ph} value={f[c] ?? ''} onChange={(e) => pon(c, e.target.value)} /></td>
  )
  return (
    <>
      <div className="tabla-cabeza">
        {chips}
        <span className="nota">{ordenadas.length === bienes.length ? `${bienes.length} bienes` : `${ordenadas.length} de ${bienes.length} bienes`}</span>
        {hayFiltro && <button className="enlace" onClick={() => setF({})}>Limpiar filtros</button>}
      </div>
      <div className="tabla-marco">
        <table className="tabla">
          <thead>
            <tr>
              {enc('n', 'N°', 'num')}
              {enc('descripcion', 'Descripción')}
              {enc('codigo', 'Código')}
              {conLab && enc('lab', 'Lab.')}
              {enc('estado', 'Estado')}
              {enc('marca', 'Marca / modelo')}
              {enc('serie', 'Serie')}
              {enc('situacion', 'Situación')}
              {enc('fecha', 'Verificado')}
            </tr>
            <tr className="fila-filtros">
              <td />
              {filtro('descripcion', 'Buscar…')}
              {filtro('codigo')}
              {conLab && <td><select aria-label="Filtrar laboratorio" value={f.lab ?? ''} onChange={(e) => pon('lab', e.target.value)}>
                <option value="">Todos</option>{inv.labs.map((l) => <option key={l.id} value={l.id}>{l.numero}</option>)}</select></td>}
              <td><select aria-label="Filtrar estado" value={f.estado ?? ''} onChange={(e) => pon('estado', e.target.value)}>
                <option value="">Todos</option>{GRUPOS.map((g) => <option key={g.id} value={g.id}>{g.nombre}</option>)}</select></td>
              {filtro('marca')}
              {filtro('serie')}
              <td><select aria-label="Filtrar situación" value={f.situacion ?? ''} onChange={(e) => pon('situacion', e.target.value)}>
                <option value="">Todas</option>{SITUACIONES.map((s) => <option key={s} value={s}>{ETIQUETA[s]}</option>)}</select></td>
              <td />
            </tr>
          </thead>
          <tbody>
            {ordenadas.map(({ b, n }) => {
              const v = inv.verif.get(b.id)
              return (
                <tr key={b.id} onClick={() => ir(`bien/${b.id}`)}>
                  <td className="num tenue">{n}</td>
                  <td className="desc"><a href={`#/bien/${b.id}`} onClick={(e) => e.stopPropagation()}>{b.descripcion}</a></td>
                  <td><Etiqueta codigo={b.codigo} /></td>
                  {conLab && <td><span className="lab-chip">{num(b.labId)}</span></td>}
                  <td><Estado texto={b.estado} /></td>
                  <td>{[b.marca, b.modelo].filter(Boolean).join(' · ')}</td>
                  <td className="tenue">{b.serie}</td>
                  <td><Marca s={b.situacion} />{v && v.labId !== b.labId && <small> en {num(v.labId)}</small>}</td>
                  <td className="tenue nowrap">{v ? new Date(v.fecha).toLocaleString('es-PE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {!ordenadas.length && <p className="nota centro">Ningún bien coincide con los filtros.</p>}
      </div>
    </>
  )
}

/** Todos los bienes de todos los laboratorios, con pestañas por laboratorio. */
export default function Bienes({ labId = '' }: { labId?: string }) {
  const inv = useInventario()
  const { ocupado, error, correr } = useTarea()
  const tipo = useRuta().consulta.get('tipo') === 'mobiliario' ? 'mobiliario' : 'equipo'
  if (!inv) return null
  const delTipo = tipo === 'equipo' ? inv.equipos : inv.mobiliario
  const sufijo = tipo === 'mobiliario' ? '?tipo=mobiliario' : ''
  const enBajas = labId === 'bajas'
  const todos = labId ? inv.bienes.filter((b) => b.labId === labId) : inv.bienes
  const bienes = enBajas ? inv.bajas : todos.filter((b) => b.tipo === tipo)
  return (
    <>
      <Barra titulo="Bienes" detalle={inv.campania.nombre} />
      <nav className="pestanas" aria-label="Laboratorios">
        <a href={`#/bienes${sufijo}`} aria-current={!labId ? 'page' : undefined}>Todos <span>{delTipo.length}</span></a>
        {inv.labs.filter((l) => l.id === labId || inv.bienes.some((b) => b.labId === l.id)).map((l) => (
          <a key={l.id} href={`#/bienes/${l.id}${sufijo}`} aria-current={labId === l.id ? 'page' : undefined} title={l.nombre}>
            {l.numero} <span>{delTipo.filter((b) => b.labId === l.id).length}</span></a>
        ))}
        {(inv.bajas.length > 0 || enBajas) && <a href="#/bienes/bajas" aria-current={enBajas ? 'page' : undefined}>Bajas por verificar <span>{inv.bajas.length}</span></a>}
      </nav>
      <main className="ancho-total">
        <div className="titulo-acciones">
          <h2>{enBajas ? 'Bajas pendientes de verificar' : labId ? inv.labs.find((l) => l.id === labId)?.nombre : 'Todos los laboratorios'}</h2>
          {!enBajas && <div className="acciones">
            <button className="principal" onClick={() => ir(labId ? `escanear/${labId}` : 'escanear')}><Icono n="escanear" /> Escanear</button>
            <button className="secundario" onClick={() => ir(labId ? `nuevo/${labId}` : 'importar')}><Icono n={labId ? 'mas' : 'subir'} /> {labId ? 'Agregar bien' : 'Cargar lista'}</button>
            <button className="secundario" disabled={ocupado || !todos.length} onClick={() => correr(() => exportarExcel(labId || undefined))}><Icono n="bajar" /> {ocupado ? 'Preparando…' : 'Excel'}</button>
          </div>}
        </div>
        {error && <p className="aviso mal" role="alert">{error}</p>}
        {enBajas && <p className="nota">No figuran en la última lista de Patrimonio, pero se encontraron en el recorrido. No cuentan en el total hasta confirmar qué pasó con ellos.</p>}
        {!enBajas && todos.length > 0 && <PestanasTipo tipo={tipo} bienes={todos} ruta={labId ? `bienes/${labId}` : 'bienes'} />}
        {bienes.length ? <ListaBienes key={labId + tipo} inv={inv} bienes={bienes} conLab={!labId || enBajas} />
          : <div className="vacio">{enBajas ? <h2>No hay bajas por verificar</h2> : todos.length ? <h2>{tipo === 'equipo' ? 'Sin equipos aquí' : 'Sin mobiliario aquí'}</h2> : <><h2>Aún no hay bienes</h2><p>Carga la lista de Patrimonio o empieza a escanear.</p></>}</div>}
      </main>
    </>
  )
}
