import { useEffect, useRef, useState } from 'react'
import { Camara } from '../camara'
import { useInventario } from '../datos'
import { buscarLectura, cambiarEstado, campaniaActual, db, marcarPresente, quitarPresente, type Bien, type Lab } from '../db'
import { avisar, errorDeCamara, leerImagen } from '../lector'
import { GRUPOS, grupoEstado } from '../nucleo/estado'
import { tipoDe } from '../nucleo/tipo'
import { ir, volver } from '../ruta'
import { listaDeLaHoja, useSincronizacion } from '../sinc'
import { Etiqueta, Icono } from './comunes'

type Resultado =
  | { tipo: 'ok' | 'ya' | 'otro' | 'baja'; bien: Bien }
  | { tipo: 'desconocido'; codigo: string; labEtiqueta?: Lab; ambiente: string }

/**
 * Sin `labId` es el escaneo general: cada bien se ubica solo en el laboratorio que tiene asignado.
 * Con `labId` se recorre un laboratorio y se avisa de lo que pertenece a otro.
 */
export default function Escaner({ labId = '' }: { labId?: string }) {
  const inv = useInventario()
  const video = useRef<HTMLVideoElement>(null)
  const camara = useRef<Camara | null>(null)
  const pausa = useRef(false)
  const reciente = useRef({ codigo: '', hasta: 0 })
  const [res, setRes] = useState<Resultado | null>(null)
  const [error, setError] = useState('')
  const [luz, setLuz] = useState<boolean | null>(null)
  const [zoom, setZoom] = useState<1 | 2 | null>(null)
  const [enfocando, setEnfocando] = useState(false)
  const [manual, setManual] = useState('')
  const [aviso, setAviso] = useState('')
  const general = !labId
  useSincronizacion() // vuelve a dibujar cuando llega la lista
  const lista = listaDeLaHoja()

  const procesar = async (texto: string, metodo: 'escaneo' | 'manual') => {
    const r = await buscarLectura(texto, labId || undefined)
    setAviso('')
    if (!r.bien && !r.codigo) {
      setAviso(r.labEtiqueta ? `Esa es la etiqueta del ambiente ${r.ambiente} (${r.labEtiqueta.numero}), no de un bien.`
        : 'La etiqueta no trae un código de bien reconocible. Escríbelo abajo.')
      return
    }
    const bien = r.bien
    if (!bien) {
      pausa.current = true
      avisar('alerta')
      setRes({ tipo: 'desconocido', codigo: r.codigo, labEtiqueta: r.labEtiqueta, ambiente: r.ambiente })
    } else if (bien.origen === 'excluido') {
      // Se anota que se encontró: queda como baja pendiente de verificar.
      pausa.current = true
      if (!(await db.verificaciones.get(`${(await campaniaActual()).id}|${bien.id}`))) await marcarPresente(bien, labId || bien.labId, general ? 'general' : metodo)
      avisar('alerta')
      setRes({ tipo: 'baja', bien })
    } else if (await db.verificaciones.get(`${(await campaniaActual()).id}|${bien.id}`)) {
      setRes({ tipo: 'ya', bien })
    } else if (!general && bien.labId !== labId) {
      pausa.current = true
      avisar('alerta')
      setRes({ tipo: 'otro', bien })
    } else {
      await marcarPresente(bien, bien.labId, general ? 'general' : metodo)
      avisar('ok')
      setRes({ tipo: 'ok', bien })
    }
  }
  const procesarRef = useRef(procesar)
  useEffect(() => { procesarRef.current = procesar })

  // La cámara se abre cuando el <video> ya está en pantalla.
  const lab = inv?.labs.find((l) => l.id === labId)
  const listo = !!inv && (general || !!lab)
  useEffect(() => {
    if (!listo) return
    let vivo = true
    let flujo: MediaStream | undefined
    let espera: ReturnType<typeof setTimeout>
    const lienzo = document.createElement('canvas')
    const ctx = lienzo.getContext('2d', { willReadFrequently: true })!

    const ciclo = async () => {
      const v = video.current
      if (vivo && v && v.videoWidth && !pausa.current && !document.hidden) {
        // Cuadrado central, para no leer la etiqueta vecina.
        const lado = Math.round(Math.min(v.videoWidth, v.videoHeight) * 0.85)
        if (lienzo.width !== lado) lienzo.width = lienzo.height = lado
        ctx.drawImage(v, (v.videoWidth - lado) / 2, (v.videoHeight - lado) / 2, lado, lado, 0, 0, lado, lado)
        try {
          // Basta una lectura: el QR trae su propia corrección de errores.
          const t = await leerImagen(ctx.getImageData(0, 0, lado, lado))
          const r = reciente.current
          if (t && vivo && !pausa.current) {
            const repetido = t === r.codigo && Date.now() < r.hasta
            reciente.current = { codigo: t, hasta: Date.now() + 3000 }
            if (!repetido) await procesarRef.current(t, 'escaneo')
          }
        } catch (e) {
          if (vivo) setError(`El lector de códigos falló: ${(e as Error).message}`)
          return
        }
      }
      if (vivo) espera = setTimeout(ciclo, 15)
    }

    void (async () => {
      try {
        flujo = await navigator.mediaDevices.getUserMedia({
          audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        })
        if (!vivo) return flujo.getTracks().forEach((t) => t.stop())
        video.current!.srcObject = flujo
        await video.current!.play()
        // Con la cámara ya en marcha: antes, algunos celulares no informan sus ajustes.
        const c = camara.current = new Camara(flujo.getVideoTracks()[0])
        if (c.conLuz) setLuz(false)
        void c.zoom(2).then(() => { if (vivo && c.conZoom) setZoom(2) }).catch(() => { if (vivo && c.conZoom) setZoom(1) })
        void ciclo()
      } catch (e) {
        if (vivo) setError(errorDeCamara(e))
      }
    })()
    return () => {
      vivo = false
      clearTimeout(espera)
      camara.current?.cerrar()
      flujo?.getTracks().forEach((t) => t.stop())
    }
  }, [listo])

  if (!inv || !listo) return null

  const seguir = () => {
    reciente.current.hasta = Date.now() + 1500
    pausa.current = false
    setRes(null)
  }
  const alternarLuz = async () => {
    try {
      await camara.current?.luz(!luz)
      setLuz(!luz)
    } catch { setLuz(null) }
  }
  const alternarZoom = async () => {
    const z = zoom === 2 ? 1 : 2
    try {
      await camara.current?.zoom(z)
      setZoom(z)
    } catch { setZoom(null) }
  }
  const enfocar = async () => {
    const c = camara.current
    if (!c || enfocando) return
    if (!c.conEnfoque) return setAviso('Este celular enfoca solo. Aléjalo a unos 20 cm y acércalo despacio.')
    setEnfocando(true)
    await c.enfocar().catch(() => setAviso('La cámara no aceptó enfocar. Aléjala a unos 20 cm y acércala despacio.'))
    setTimeout(() => setEnfocando(false), 800)
  }
  const desdeFoto = async (f?: File) => {
    if (!f) return
    const t = await leerImagen(f).catch(() => null)
    if (t) await procesar(t, 'escaneo')
    else setAviso('No se distingue un QR en la foto. Acércate más o escríbelo.')
  }
  const suyos = general ? inv.equipos : inv.equipos.filter((b) => b.labId === labId)
  const hechos = suyos.filter((b) => b.situacion !== 'pendiente').length
  const labDe = (id: string) => inv.labs.find((l) => l.id === id)
  const v = res && 'bien' in res ? inv.verif.get(res.bien.id) : undefined
  const registrar = (codigo: string, destino: string) => ir(`nuevo/${destino}?codigo=${encodeURIComponent(codigo)}`)
  const ubicacion = (b: Bien) => {
    const l = labDe(b.labId)
    return l && <p className="ubicacion"><b>{l.numero}</b> {l.nombre}</p>
  }

  const estadoEquipo = (b: Bien) => (
    <div className="filtros elegir-estado" role="group" aria-label="Estado del equipo">
      {GRUPOS.filter((g) => g.valor).map((g) => (
        <button key={g.id} className={`equipo ${g.id}`} aria-pressed={grupoEstado(b.estado) === g.id} onClick={async () => {
          if (grupoEstado(b.estado) === g.id) return
          await cambiarEstado(b.id, g.valor)
          setRes((r) => (r && 'bien' in r && r.bien.id === b.id ? { ...r, bien: { ...r.bien, estado: g.valor } } : r))
        }}>{g.nombre}</button>
      ))}
    </div>
  )
  const faltaLista = lista !== 'recibida' && (
    <div className="aviso mal">
      <p>{lista === 'sinConectar' ? 'Este equipo no está conectado a la hoja de Google' : 'Este equipo aún no ha recibido la lista de la hoja'}: solo busca entre los {inv.bienes.length} bienes guardados aquí.</p>
      <button onClick={() => ir('ajustes')}>{lista === 'sinConectar' ? 'Conectar la hoja' : 'Ver la conexión'}</button>
    </div>
  )

  return (
    <div className="visor">
      <video ref={video} playsInline muted onClick={enfocar} />
      {error ? null : <div className={`mira ${res?.tipo ?? ''} ${enfocando ? 'enfocando' : ''}`} />}
      <header>
        <button className="icono-btn" aria-label="Cerrar escáner" onClick={() => volver(general ? '' : `lab/${labId}`)}><Icono n="cerrar" /></button>
        <div className="barra-texto">
          <b>{general ? 'Escaneo general' : `${lab!.numero} ${lab!.nombre}`}</b>
          <p>{hechos} de {suyos.length} equipos verificados</p>
        </div>
        {zoom && <button className="icono-btn" aria-label="Zoom 2×" aria-pressed={zoom === 2} onClick={alternarZoom}>{zoom}×</button>}
        {luz !== null && <button className="icono-btn" aria-label="Linterna" aria-pressed={luz} onClick={alternarLuz}><Icono n="luz" /></button>}
      </header>
      {error && <p className="visor-error" role="alert">{error}</p>}

      <section className="hoja" aria-live="polite">
        {!res && (
          <>
            {faltaLista}
            {aviso && <p className="aviso mal">{aviso}</p>}
            <p className="nota">Apunta al QR de la etiqueta{general ? '; cada bien se ubica solo en su laboratorio.' : '.'} Si se ve borroso, toca la imagen para enfocar.</p>
            <form className="fila" onSubmit={(e) => { e.preventDefault(); void procesar(manual, 'manual'); setManual('') }}>
              <input placeholder="O escribe el código" aria-label="Código" autoComplete="off" autoCapitalize="characters" value={manual} onChange={(e) => setManual(e.target.value)} />
              <button disabled={!manual.trim()}>Buscar</button>
              <label className="boton"><Icono n="camara" /><span className="oculto">Leer desde una foto</span>
                <input type="file" accept="image/*" capture="environment" className="oculto" onChange={(e) => { void desdeFoto(e.target.files?.[0]); e.target.value = '' }} />
              </label>
            </form>
          </>
        )}
        {(res?.tipo === 'ok' || res?.tipo === 'ya') && (
          <>
            <h2 className={res.tipo}>{res.tipo === 'ok' ? <><Icono n="visto" /> OK, presente</> : 'Ya estaba verificado'}</h2>
            {general && ubicacion(res.bien)}
            <p>{res.bien.descripcion}</p>
            <Etiqueta codigo={res.bien.codigo} />
            {tipoDe(res.bien) === 'mobiliario' && <p className="nota">Mobiliario: queda registrado, pero no cuenta en el porcentaje.</p>}
            {estadoEquipo(res.bien)}
            {res.tipo === 'ya' && v && <p className="nota">{new Date(v.fecha).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}, en el {labDe(v.labId)?.numero}</p>}
            <div className="fila">
              <button onClick={() => ir(`bien/${res.bien.id}`)}>Ficha y foto</button>
              {res.tipo === 'ok' && <button onClick={async () => { await quitarPresente(res.bien.id); seguir() }}>Deshacer</button>}
              <button className="principal" onClick={seguir}>Siguiente</button>
            </div>
          </>
        )}
        {res?.tipo === 'otro' && lab && (
          <>
            <h2 className="otro">Es del {labDe(res.bien.labId)?.numero}, no del {lab.numero}</h2>
            <p>{res.bien.descripcion}</p>
            <Etiqueta codigo={res.bien.codigo} />
            <div className="fila">
              <button onClick={seguir}>Ignorar</button>
              <button className="principal" onClick={async () => { await marcarPresente(res.bien, labId, 'escaneo'); avisar('ok'); pausa.current = false; setRes({ tipo: 'ok', bien: res.bien }) }}>Está aquí</button>
            </div>
          </>
        )}
        {res?.tipo === 'baja' && (
          <>
            <h2 className="baja">Baja pendiente de verificar</h2>
            <p>{res.bien.descripcion}</p>
            <Etiqueta codigo={res.bien.codigo} />
            <p className="nota">No figura en la lista de Patrimonio (antes estaba en el {labDe(res.bien.labId)?.numero}). Queda anotado que lo encontraste.</p>
            {estadoEquipo(res.bien)}
            <div className="fila">
              <button onClick={() => ir(`bien/${res.bien.id}`)}>Ficha y foto</button>
              <button onClick={async () => { await quitarPresente(res.bien.id); seguir() }}>Deshacer</button>
              <button className="principal" onClick={seguir}>Siguiente</button>
            </div>
          </>
        )}
        {res?.tipo === 'desconocido' && (
          <>
            <h2 className="desconocido">{faltaLista ? 'No está en este equipo' : 'No está en la base de datos'}</h2>
            <Etiqueta codigo={res.codigo} />
            {faltaLista}
            {general && res.labEtiqueta ? (
              <>
                <p className="nota">Su etiqueta indica el ambiente {res.ambiente}:</p>
                <p className="ubicacion"><b>{res.labEtiqueta.numero}</b> {res.labEtiqueta.nombre}</p>
              </>
            ) : general && res.ambiente ? (
              <p className="nota">Su etiqueta indica el ambiente {res.ambiente}, que no es ninguno de tus laboratorios.</p>
            ) : null}
            {general && !res.labEtiqueta ? (
              <>
                <p className="nota">¿En qué laboratorio lo registras?</p>
                <div className="elegir-lab">
                  {inv.labs.map((l) => <button key={l.id} onClick={() => registrar(res.codigo, l.id)}><b>{l.numero}</b> {l.nombre}</button>)}
                </div>
                <button onClick={seguir}>Volver a escanear</button>
              </>
            ) : (
              <div className="fila">
                <button onClick={seguir}>Volver a escanear</button>
                <button className="principal" onClick={() => registrar(res.codigo, general ? res.labEtiqueta!.id : labId)}>Registrar bien</button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  )
}
