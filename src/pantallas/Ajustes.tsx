import { useState, type FocusEvent } from 'react'
import { useRuta } from '../ruta'
import { conectar, desconectar, leerConexion, sincronizar, useSincronizacion } from '../sinc'
import { exportarExcel, guardarCopia, leerCopia, restaurarCopia } from '../archivos'
import { useInventario } from '../datos'
import { borrar, cambiado, db, local, type Campania, type Lab } from '../db'
import { Barra, useTarea } from './comunes'

function EditarLab({ lab, vacio }: { lab: Lab; vacio: boolean }) {
  const guardar = (k: 'numero' | 'nombre' | 'ambiente') => (e: FocusEvent<HTMLInputElement>) => {
    const v = e.target.value.trim()
    if (v === lab[k]) return
    if (v || k === 'ambiente') void db.labs.update(lab.id, { [k]: v, ...cambiado() })
    else e.target.value = lab[k]
  }
  return (
    <li className="editar-lab">
      <input aria-label="Número" defaultValue={lab.numero} onBlur={guardar('numero')} />
      <input aria-label="Nombre" defaultValue={lab.nombre} onBlur={guardar('nombre')} />
      <input aria-label="Código de ambiente" placeholder="Código de ambiente" defaultValue={lab.ambiente} onBlur={guardar('ambiente')} />
      {vacio && <button onClick={() => borrar('labs', [lab.id])}>Quitar</button>}
    </li>
  )
}

function Conexion() {
  const { consulta } = useRuta()
  const estado = useSincronizacion()
  const actual = leerConexion()
  const [url, setUrl] = useState(consulta.get('u') ?? actual?.url ?? '')
  const [clave, setClave] = useState(consulta.get('k') ?? actual?.clave ?? '')
  const [hoja, setHoja] = useState('')
  const t = useTarea()
  const unir = () => t.correr(async () => { setHoja(await conectar({ url, clave })) })
  const cambiada = !actual || actual.url !== url.trim() || actual.clave !== clave.trim().toUpperCase()
  return (
    <section className="conexion">
      <h2>Hoja de Google Sheets</h2>
      <p>Con la hoja conectada, todo lo que registres se envía a ella y llega a los demás celulares conectados. Si no hay señal, se envía después.</p>
      <label>Dirección del servidor<input className="mono" placeholder="https://script.google.com/macros/s/…/exec" value={url} onChange={(e) => setUrl(e.target.value)} autoComplete="off" /></label>
      <label>Clave<input className="mono" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="off" autoCapitalize="characters" /></label>
      <div className="acciones">
        {(cambiada || !actual) && <button className="principal" disabled={t.ocupado || !url.trim() || !clave.trim()} onClick={unir}>{t.ocupado ? 'Conectando…' : 'Conectar'}</button>}
        {actual && !cambiada && <button disabled={estado.fase === 'enviando'} onClick={() => sincronizar()}>{estado.fase === 'enviando' ? 'Sincronizando…' : 'Sincronizar ahora'}</button>}
        {actual && <button onClick={() => { if (confirm('¿Desconectar este equipo de la hoja? Los datos quedan en el equipo y en la hoja.')) { desconectar(); setUrl(''); setClave('') } }}>Desconectar</button>}
      </div>
      {t.error && <p className="aviso mal" role="alert">{t.error}</p>}
      {hoja && !t.error && <p className="aviso ok" role="status">Conectado a «{hoja}».</p>}
      {actual && !cambiada && estado.error && <p className="aviso mal" role="alert">{estado.error}</p>}
    </section>
  )
}

export default function Ajustes() {
  const inv = useInventario()
  const excel = useTarea()
  const copia = useTarea()
  const [hecho, setHecho] = useState('')
  if (!inv) return null

  const nuevoInventario = () => {
    const nombre = prompt('Nombre del nuevo inventario. Todos los bienes volverán a estar pendientes; exporta antes el Excel del actual.', `Inventario ${new Date().getFullYear()}`)?.trim()
    if (nombre) void db.campanias.add(local<Campania>({ id: `inv-${Date.now().toString(36)}`, nombre, creada: Date.now() }))
  }
  const restaurar = (f?: File) => f && copia.correr(async () => {
    setHecho('')
    const c = await leerCopia(f)
    if (!confirm(`La copia tiene ${c.bienes.length} bienes. Reemplazará los ${inv.bienes.length} de este equipo. ¿Continuar?`)) return
    await restaurarCopia(c)
    setHecho('Copia restaurada.')
  })

  return (
    <>
      <Barra titulo="Ajustes" />
      <main>
        <Conexion />

        <h2>Inventario actual</h2>
        <label>Nombre<input key={inv.campania.id} defaultValue={inv.campania.nombre} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== inv.campania.nombre) void db.campanias.update(inv.campania.id, { nombre: v, ...cambiado() }) }} /></label>
        <div className="acciones">
          <button disabled={excel.ocupado || !inv.bienes.length} onClick={() => excel.correr(() => exportarExcel())}>{excel.ocupado ? 'Preparando…' : 'Exportar todo a Excel'}</button>
          <button onClick={nuevoInventario}>Empezar nuevo inventario</button>
        </div>
        {excel.error && <p className="aviso mal" role="alert">{excel.error}</p>}

        <h2>Copia de seguridad</h2>
        <p>Un archivo con todos los datos y fotos de este equipo. Útil si trabajas sin hoja conectada.</p>
        <div className="acciones">
          <button disabled={copia.ocupado} onClick={() => copia.correr(guardarCopia)}>{copia.ocupado ? 'Un momento…' : 'Guardar copia'}</button>
          <label className="boton">Restaurar copia<input type="file" accept=".json,application/json" className="oculto" onChange={(e) => { void restaurar(e.target.files?.[0]); e.target.value = '' }} /></label>
        </div>
        {copia.error && <p className="aviso mal" role="alert">{copia.error}</p>}
        {hecho && <p className="aviso" role="status">{hecho}</p>}

        <h2>Laboratorios</h2>
        <ul className="lista">{inv.labs.map((l) => <EditarLab key={l.id} lab={l} vacio={inv.labs.length > 1 && !inv.bienes.some((b) => b.labId === l.id)} />)}</ul>
        <div className="acciones"><button onClick={() => db.labs.add(local<Lab>({ id: `lab-${Date.now().toString(36)}`, numero: 'Nuevo', nombre: 'Laboratorio nuevo', ambiente: '' }))}>Agregar laboratorio</button></div>
      </main>
    </>
  )
}
