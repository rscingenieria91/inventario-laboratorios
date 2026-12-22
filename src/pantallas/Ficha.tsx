import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState, type InputHTMLAttributes } from 'react'
import { useInventario, type Inventario } from '../datos'
import { borrar, buscarPorCodigo, db, eliminarBien, guardarBien, local, marcarPresente, nuevoId, quitarPresente, type Foto } from '../db'
import { reducir } from '../imagen'
import { claveCodigo } from '../nucleo/codigos'
import { GRUPOS } from '../nucleo/estado'
import type { FilaBien } from '../nucleo/importar'
import { TIPOS, tipoPorNombre, type Tipo } from '../nucleo/tipo'
import { volver } from '../ruta'
import { Barra, Icono, Marca, useTarea } from './comunes'

type Props = { bienId?: string; labId?: string; codigo?: string; metodo?: 'escaneo' | 'manual' }
const deFicha = (inv: Inventario, id?: string) => (id ? [...inv.bienes, ...inv.fuera].find((b) => b.id === id) : undefined)

export default function Ficha(p: Props) {
  const inv = useInventario()
  if (!inv) return null
  if (p.bienId && !deFicha(inv, p.bienId)) {
    return <><Barra titulo="Bien" /><main><p className="nota">Este bien ya no existe.</p></main></>
  }
  return <Formulario inv={inv} {...p} />
}

function Imagen({ blob, alt }: { blob?: Blob; alt: string }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!blob) return
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  if (!blob) return <span className="descargando">Descargando…</span>
  return url ? <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={alt} /></a> : null
}

function Formulario({ inv, bienId, labId = '', codigo = '', metodo = 'manual' }: Props & { inv: Inventario }) {
  const bien = deFicha(inv, bienId)
  const [d, setD] = useState<FilaBien & { labId: string }>(() => {
    const { descripcion = '', estado = 'BUENO', marca = '', modelo = '', serie = '', uso = '', observaciones = '' } = bien ?? inv.fuera.find((b) => codigo && b.clave === claveCodigo(codigo)) ?? {}
    return { codigo: bien?.codigo ?? codigo, descripcion, estado, marca, modelo, serie, uso, observaciones, labId: bien?.labId ?? labId }
  })
  // Sin elegir nada, el grupo sale de la descripción.
  const [tipo, setTipo] = useState<Tipo | ''>(() => {
    const b = bien ?? inv.fuera.find((x) => codigo && x.clave === claveCodigo(codigo))
    return b && b.tipo !== tipoPorNombre(b.descripcion) ? b.tipo : ''
  })
  const grupo = tipo || tipoPorNombre(d.descripcion)
  // Las fotos se escriben en la base recién al guardar.
  const guardadas = useLiveQuery(() => db.fotos.where('bienId').equals(bienId ?? '').toArray(), [bienId]) ?? []
  const [nuevas, setNuevas] = useState<{ id: string; imagen?: Blob }[]>([])
  const [quitadas, setQuitadas] = useState<string[]>([])
  const { ocupado, error, correr } = useTarea()
  const nombres = useMemo(() => [...new Set(inv.bienes.map((b) => b.descripcion))].sort(), [inv.bienes])
  const fotos = [...guardadas.filter((f) => !quitadas.includes(f.id)), ...nuevas]
  const v = bien && inv.verif.get(bien.id)

  const campo = (k: keyof FilaBien, etiqueta: string, extra: InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label>{etiqueta}<input value={d[k]} autoComplete="off" onChange={(e) => setD({ ...d, [k]: e.target.value })} {...extra} /></label>
  )
  const agregarFotos = (fs: FileList | null) => {
    const archivos = [...(fs ?? [])]
    return correr(async () => {
      for (const f of archivos) {
        const { blob } = await reducir(f, 1280).catch(() => { throw new Error('No se pudo leer esa imagen. Prueba con una foto JPG o PNG.') })
        setNuevas((n) => [...n, { id: nuevoId(), imagen: blob }])
      }
    })
  }
  const guardar = (incluir = !bienId) => correr(async () => {
    if (!d.descripcion.trim()) throw new Error('Escribe el nombre o tipo de activo.')
    const otro = await buscarPorCodigo(d.codigo, d.labId)
    const recuperado = !bienId && otro?.origen === 'excluido' ? otro.id : undefined
    if (otro && otro.origen !== 'excluido' && otro.id !== bienId) throw new Error(`Ese código ya lo tiene «${otro.descripcion}».`)
    await db.transaction('rw', [db.bienes, db.fotos, db.verificaciones, db.campanias, db.eliminados], async () => {
      const b = await guardarBien({ ...d, tipo: tipo === tipoPorNombre(d.descripcion) ? '' : tipo, descripcion: d.descripcion.trim(), id: bienId ?? recuperado }, incluir)
      await borrar('fotos', quitadas)
      await db.fotos.bulkAdd(nuevas.map((f) => local<Foto>({ ...f, bienId: b.id, fecha: Date.now() })))
      if (!bienId) await marcarPresente(b, d.labId, metodo)
    })
    volver(`lab/${d.labId}`)
  })

  return (
    <>
      <Barra titulo={bien ? 'Ficha del bien' : 'Registrar bien'} detalle={bien ? undefined : 'Quedará como nuevo y presente'} />
      <main className="con-pie">
        {bien && (
          <div className="estado-actual">
            {bien.origen === 'excluido' && !v ? <span className="marca pendiente">Fuera del inventario</span> : <Marca s={bien.situacion} />}
            <span className="nota">{v ? `${new Date(v.fecha).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}, en el ${inv.labs.find((l) => l.id === v.labId)?.numero}` : 'Aún no verificado'}</span>
            {v ? <button onClick={() => quitarPresente(bien.id)}>Quitar</button> : <button onClick={() => marcarPresente(bien, bien.labId, 'manual')}>Marcar presente</button>}
          </div>
        )}
        {bien?.origen === 'excluido' && (
          <div className="aviso">
            <p>No figura en la última lista de Patrimonio, así que no cuenta en el total. Si Patrimonio confirma que sigue asignado, inclúyelo.</p>
            <button disabled={ocupado} onClick={() => guardar(true)}>Incluir en el inventario</button>
          </div>
        )}
        <form id="ficha" onSubmit={(e) => { e.preventDefault(); void guardar() }}>
          {campo('descripcion', 'Nombre o tipo de activo', { list: 'nombres', placeholder: 'Ej.: Taladro de banco', required: true })}
          <datalist id="nombres">{nombres.map((n) => <option key={n} value={n} />)}</datalist>
          {campo('codigo', 'Código', { placeholder: 'Déjalo vacío si no tiene', autoCapitalize: 'characters', className: 'mono' })}

          <fieldset>
            <legend>Fotos</legend>
            <div className="fotos">
              {fotos.map((f, i) => (
                <div key={f.id} className="foto"><Imagen blob={f.imagen} alt={`Foto ${i + 1}`} />
                  <button type="button" aria-label={`Quitar foto ${i + 1}`} onClick={() => nuevas.some((n) => n.id === f.id) ? setNuevas(nuevas.filter((n) => n.id !== f.id)) : setQuitadas([...quitadas, f.id])}><Icono n="cerrar" /></button>
                </div>
              ))}
              <label className="foto agregar"><Icono n="camara" />Tomar foto
                <input type="file" accept="image/*" capture="environment" className="oculto" onChange={(e) => { void agregarFotos(e.target.files); e.target.value = '' }} /></label>
              <label className="foto agregar"><Icono n="mas" />Galería
                <input type="file" accept="image/*" multiple className="oculto" onChange={(e) => { void agregarFotos(e.target.files); e.target.value = '' }} /></label>
            </div>
          </fieldset>

          <label>Grupo<select value={grupo} onChange={(e) => setTipo(e.target.value as Tipo)}>
            {TIPOS.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}</select>
            {grupo === 'mobiliario' && <small className="nota">No cuenta en el porcentaje de avance.</small>}</label>
          <div className="dos">
            <label>Estado<select value={d.estado} onChange={(e) => setD({ ...d, estado: e.target.value })}>
              {!GRUPOS.some((g) => g.valor === d.estado) && <option value={d.estado}>{d.estado}</option>}
              {GRUPOS.map((g) => <option key={g.id} value={g.valor}>{g.nombre}</option>)}</select></label>
            <label>Laboratorio<select value={d.labId} onChange={(e) => setD({ ...d, labId: e.target.value })}>
              {inv.labs.map((l) => <option key={l.id} value={l.id}>{l.numero} {l.nombre}</option>)}</select></label>
            {campo('marca', 'Marca')}{campo('modelo', 'Modelo')}
          </div>
          {campo('serie', 'Serie')}{campo('uso', 'Uso o actividad')}
          <label>Observaciones<textarea rows={3} value={d.observaciones} onChange={(e) => setD({ ...d, observaciones: e.target.value })} /></label>
        </form>
        {bien && <button className="peligro" onClick={() => {
          if (confirm(`¿Eliminar «${bien.descripcion}» con sus fotos? No se puede deshacer.`)) void correr(async () => { await eliminarBien(bien.id); volver(`lab/${bien.labId}`) })
        }}>Eliminar bien</button>}
      </main>
      <footer className="pie">
        {error && <p className="aviso mal" role="alert">{error}</p>}
        <button className="principal" form="ficha" disabled={ocupado}>{ocupado ? 'Un momento…' : bien ? 'Guardar cambios' : 'Guardar y marcar presente'}</button>
      </footer>
    </>
  )
}
