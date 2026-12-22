import { useEffect, useRef, useState } from 'react'
import { useInventario } from '../datos'
import { buscarLectura, campaniaActual, db, marcarPresente, quitarPresente, type Bien, type Lab } from '../db'
import { avisar, Confirmador, errorDeCamara, leerImagen } from '../lector'
import { ir, volver } from '../ruta'
import { Etiqueta, Icono } from './comunes'

type Resultado =
  | { tipo: 'ok' | 'ya' | 'otro'; bien: Bien }
  | { tipo: 'desconocido'; codigo: string; labEtiqueta?: Lab; ambiente: string }

/**
 * Sin `labId` es el escaneo general: cada bien se ubica solo en el laboratorio que tiene asignado.
 * Con `labId` se recorre un laboratorio y se avisa de lo que pertenece a otro.
 */
export default function Escaner({ labId = '' }: { labId?: string }) {
  const inv = useInventario()
  const video = useRef<HTMLVideoElement>(null)
  const pista = useRef<MediaStreamTrack | null>(null)
  const pausa = useRef(false)
  const reciente = useRef({ codigo: '', hasta: 0 })
  const [res, setRes] = useState<Resultado | null>(null)
  const [error, setError] = useState('')
  const [luz, setLuz] = useState<boolean | null>(null)
  const [manual, setManual] = useState('')
  const [aviso, setAviso] = useState('')
  const general = !labId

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
    let turno = 0
    const lienzo = document.createElement('canvas')
    const ctx = lienzo.getContext('2d', { willReadFrequently: true })!
    const confirmador = new Confirmador()

    const ciclo = async () => {
      const v = video.current
      if (vivo && v && v.videoWidth && !pausa.current && !document.hidden) {
        const w = v.videoWidth
        const h = v.videoHeight
        const lado = Math.min(w, h) * 0.75
        // Se alternan dos recortes: la franja central (códigos de barras, sin leer la etiqueta vecina)
        // y un cuadrado central (códigos QR, que no caben en la franja).
        const [x, y, rw, rh] = turno++ % 2 === 0 ? [0, h * 0.3, w, h * 0.4] : [(w - lado) / 2, (h - lado) / 2, lado, lado]
        lienzo.width = Math.round(rw)
        lienzo.height = Math.round(rh)
        ctx.drawImage(v, x, y, rw, rh, 0, 0, lienzo.width, lienzo.height)
        try {
          const t = confirmador.recibir(await leerImagen(ctx.getImageData(0, 0, lienzo.width, lienzo.height)))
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
      if (vivo) espera = setTimeout(ciclo, 60)
    }

    void (async () => {
      try {
        flujo = await navigator.mediaDevices.getUserMedia({
          audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        })
        if (!vivo) return flujo.getTracks().forEach((t) => t.stop())
        const p = flujo.getVideoTracks()[0]
        pista.current = p
        const cap = (p.getCapabilities?.() ?? {}) as { torch?: boolean; focusMode?: string[] }
        if (cap.torch) setLuz(false)
        if (cap.focusMode?.includes('continuous')) void p.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => {})
        video.current!.srcObject = flujo
        await video.current!.play()
        void ciclo()
      } catch (e) {
        if (vivo) setError(errorDeCamara(e))
      }
    })()
    return () => {
      vivo = false
      clearTimeout(espera)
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
      await pista.current?.applyConstraints({ advanced: [{ torch: !luz } as MediaTrackConstraintSet] })
      setLuz(!luz)
    } catch { setLuz(null) }
  }
  const desdeFoto = async (f?: File) => {
    if (!f) return
    const t = await leerImagen(f).catch(() => null)
    if (t) await procesar(t, 'escaneo')
    else setAviso('No se distingue un código en la foto. Acércate más o escríbelo.')
  }
  const suyos = general ? inv.bienes : inv.bienes.filter((b) => b.labId === labId)
  const hechos = suyos.filter((b) => b.situacion !== 'pendiente').length
  const labDe = (id: string) => inv.labs.find((l) => l.id === id)
  const v = res && 'bien' in res ? inv.verif.get(res.bien.id) : undefined
  const registrar = (codigo: string, destino: string) => ir(`nuevo/${destino}?codigo=${encodeURIComponent(codigo)}`)
  const ubicacion = (b: Bien) => {
    const l = labDe(b.labId)
    return l && <p className="ubicacion"><b>{l.numero}</b> {l.nombre}</p>
  }

  return (
    <div className="visor">
      <video ref={video} playsInline muted />
      {error ? null : <div className={`mira ${res?.tipo ?? ''}`} />}
      <header>
        <button className="icono-btn" aria-label="Cerrar escáner" onClick={() => volver(general ? '' : `lab/${labId}`)}><Icono n="cerrar" /></button>
        <div className="barra-texto">
          <b>{general ? 'Escaneo general' : `${lab!.numero} ${lab!.nombre}`}</b>
          <p>{hechos} de {suyos.length} verificados</p>
        </div>
        {luz !== null && <button className="icono-btn" aria-label="Linterna" aria-pressed={luz} onClick={alternarLuz}><Icono n="luz" /></button>}
      </header>
      {error && <p className="visor-error" role="alert">{error}</p>}

      <section className="hoja" aria-live="polite">
        {!res && (
          <>
            {aviso && <p className="aviso mal">{aviso}</p>}
            <p className="nota">Apunta al código de barras o al QR de la etiqueta{general ? '; cada bien se ubica solo en su laboratorio.' : '.'}</p>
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
        {res?.tipo === 'desconocido' && (
          <>
            <h2 className="desconocido">No está en la base de datos</h2>
            <Etiqueta codigo={res.codigo} />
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
