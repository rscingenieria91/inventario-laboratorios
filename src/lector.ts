import { prepareZXingModule, readBarcodes, type ReaderOptions } from 'zxing-wasm/reader'
import rutaWasm from 'zxing-wasm/reader/zxing_reader.wasm?url'

// El lector viaja dentro de la app (funciona sin internet) y se prepara al abrirla, no en el primer escaneo.
void prepareZXingModule({ overrides: { locateFile: () => rutaWasm }, fireImmediately: true })?.catch(() => { /* se reintenta al leer */ })

// Las etiquetas de Patrimonio solo llevan QR. Buscar también códigos de barras hace cada lectura varias veces más lenta.
const OPCIONES: ReaderOptions = { formats: ['QRCode'], tryHarder: true, maxNumberOfSymbols: 1 }

export async function leerImagen(imagen: ImageData | Blob): Promise<string | null> {
  const r = await readBarcodes(imagen, OPCIONES)
  const t = r.find((x) => x.isValid)?.text.trim()
  return t && t.length >= 4 ? t : null
}

export function errorDeCamara(e: unknown): string {
  if (!window.isSecureContext) return 'El navegador solo permite usar la cámara en páginas seguras (https). Puedes tomar una foto del código o escribirlo.'
  const n = (e as Error)?.name
  if (n === 'NotAllowedError') return 'No hay permiso para usar la cámara. Actívalo en los ajustes del navegador para este sitio y vuelve a entrar.'
  if (n === 'NotFoundError') return 'Este equipo no tiene cámara. Puedes escribir el código.'
  if (n === 'NotReadableError') return 'Otra aplicación está usando la cámara. Ciérrala y vuelve a entrar.'
  return 'No se pudo abrir la cámara. Puedes tomar una foto del código o escribirlo.'
}

let audio: AudioContext | undefined
export function avisar(tipo: 'ok' | 'alerta') {
  navigator.vibrate?.(tipo === 'ok' ? 60 : [80, 60, 80])
  try {
    audio ??= new AudioContext()
    void audio.resume()
    const o = audio.createOscillator()
    const g = audio.createGain()
    o.frequency.value = tipo === 'ok' ? 1200 : 420
    g.gain.setValueAtTime(0.15, audio.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.2)
    o.connect(g).connect(audio.destination)
    o.start()
    o.stop(audio.currentTime + 0.2)
  } catch { /* sin sonido */ }
}
