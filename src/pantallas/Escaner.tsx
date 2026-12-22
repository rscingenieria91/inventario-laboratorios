import { useEffect, useRef, useState } from 'react'
import { useInventario } from '../datos'
import { buscarPorCodigo, campaniaActual, db, marcarPresente, quitarPresente, type Bien } from '../db'
import { avisar, Confirmador, errorDeCamara, leerImagen } from '../lector'
import { limpiarCodigo } from '../nucleo/codigos'
import { ir, volver } from '../ruta'
import { Etiqueta, Icono } from './comunes'

type Resultado = { tipo: 'ok' | 'ya' | 'otro'; bien: Bien } | { tipo: 'desconocido'; codigo: string }

export default function Escaner({ labId }: { labId: string }) {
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

  const procesar = async (texto: string, metodo: 'escaneo' | 'manual') => {
    const codigo = limpiarCodigo(texto)
    if (!codigo) return
    setAviso('')
    const bien = await buscarPorCodigo(codigo, labId)
    if (!bien) {
      pausa.current = true
      avisar('alerta')
      setRes({ tipo: 'desconocido', codigo })
    } else if (await db.verificaciones.get(`${(await campaniaActual()).id}|${bien.id}`)) {
      setRes({ tipo: 'ya', bien })
    } else if (bien.labId !== labId) {
      pausa.current = true
      avisar('alerta')
      setRes({ tipo: 'otro', bien })
    } else {
      await marcarPresente(bien, labId, metodo)
      avisar('ok')
      setRes({ tipo: 'ok', bien })
    }
  }
  const procesarRef = useRef(procesar)
  useEffect(() => { procesarRef.current = procesar })

  // La cámara se abre cuando el <video> ya está en pantalla.
  const lab = inv?.labs.find((l) => l.id === labId)
  const listo = !!lab
  useEffect(() => {
    if (!listo) return
    let vivo = true
    let flujo: MediaStream | undefined
    let espera: ReturnType<typeof setTimeout>
    const lienzo = document.createElement('canvas')
    const ctx = lienzo.getContext('2d', { willReadFrequently: true })!
    const confirmador = new Confirmador()

    const ciclo = async () => {
      const v = video.current
      if (vivo && v && v.videoWidth && !pausa.current && !document.hidden) {
        // Solo la franja central, la que marca el visor: evita leer la etiqueta vecina.
        lienzo.width = v.videoWidth
        lienzo.height = Math.round(v.videoHeight * 0.4)
        ctx.drawImage(v, 0, v.videoHeight * 0.3, lienzo.width, lienzo.height, 0, 0, lienzo.width, lienzo.height)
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
      if (vivo) espera = setTimeout(ciclo, 90)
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

  if (!inv || !lab) return null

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
  const suyos = inv.bienes.filter((b) => b.labId === labId)
  const hechos = suyos.filter((b) => b.situacion !== 'pendiente').length
  const num = (id: string) => inv.labs.find((l) => l.id === id)?.numero
  const v = res && 'bien' in res ? inv.verif.get(res.bien.id) : undefined

  return (
    <div className="visor">
      <video ref={video} playsInline muted />
      {error ? null : <div className={`mira ${res?.tipo ?? ''}`} />}
      <header>
        <button className="icono-btn" aria-label="Cerrar escáner" onClick={() => volver(`lab/${labId}`)}><Icono n="cerrar" /></button>
        <div className="barra-texto"><b>{lab.numero} {lab.nombre}</b><p>{hechos} de {suyos.length} verificados</p></div>
        {luz !== null && <button className="icono-btn" aria-label="Linterna" aria-pressed={luz} onClick={alternarLuz}><Icono n="luz" /></button>}
      </header>
      {error && <p className="visor-error" role="alert">{error}</p>}

      <section className="hoja" aria-live="polite">
        {!res && (
          <>
            {aviso && <p className="aviso mal">{aviso}</p>}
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
            <p>{res.bien.descripcion}</p>
            <Etiqueta codigo={res.bien.codigo} />
            {res.tipo === 'ya' && v && <p className="nota">{new Date(v.fecha).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}, en el {num(v.labId)}</p>}
            <div className="fila">
              <button onClick={() => ir(`bien/${res.bien.id}`)}>Ficha y foto</button>
              {res.tipo === 'ok' && <button onClick={async () => { await quitarPresente(res.bien.id); seguir() }}>Deshacer</button>}
              <button className="principal" onClick={seguir}>Siguiente</button>
            </div>
          </>
        )}
        {res?.tipo === 'otro' && (
          <>
            <h2 className="otro">Es del {num(res.bien.labId)}, no del {lab.numero}</h2>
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
            <div className="fila">
              <button onClick={seguir}>Volver a escanear</button>
              <button className="principal" onClick={() => ir(`nuevo/${labId}?codigo=${encodeURIComponent(res.codigo)}`)}>Registrar bien</button>
            </div>
          </>
        )}
      </section>
    </div>
  )
}
