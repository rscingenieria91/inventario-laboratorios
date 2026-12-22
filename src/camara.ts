/** Ajustes de cámara que los tipos de TypeScript aún no conocen. No todos los celulares los ofrecen. */
interface Capacidades { torch?: boolean; focusMode?: string[]; pointsOfInterest?: unknown; zoom?: { min: number; max: number } }
type Ajustes = { torch?: boolean; focusMode?: string; pointsOfInterest?: { x: number; y: number }[]; zoom?: number }

/** Linterna, zoom y enfoque. Cada cambio reenvía todos los ajustes: el navegador descarta los que no se repiten. */
export class Camara {
  readonly conLuz: boolean
  readonly conZoom: boolean
  readonly conEnfoque: boolean
  private ajustes: Ajustes = {}
  private base = 1
  private continuo: boolean
  private pista: MediaStreamTrack
  private vuelta?: ReturnType<typeof setTimeout>

  constructor(pista: MediaStreamTrack) {
    this.pista = pista
    const cap = (pista.getCapabilities?.() ?? {}) as Capacidades
    this.conLuz = !!cap.torch
    this.continuo = !!cap.focusMode?.includes('continuous')
    this.conEnfoque = !!cap.focusMode?.includes('single-shot')
    this.base = Math.max(cap.zoom?.min ?? 1, 1)
    this.conZoom = !!cap.zoom && cap.zoom.max >= this.base * 2
    // Se enfoca el centro, que es donde se lee el QR.
    if (cap.pointsOfInterest) this.ajustes.pointsOfInterest = [{ x: 0.5, y: 0.5 }]
    if (this.continuo) this.ajustes.focusMode = 'continuous'
  }
  private async aplicar(a: Ajustes) {
    const nuevos = { ...this.ajustes, ...a }
    await this.pista.applyConstraints({ advanced: [nuevos as MediaTrackConstraintSet] })
    this.ajustes = nuevos
  }
  /** Con zoom 2× se lee desde más lejos, donde la cámara sí logra enfocar. */
  zoom = (veces: 1 | 2) => this.aplicar(this.conZoom ? { zoom: this.base * veces } : {})
  luz = (torch: boolean) => this.aplicar({ torch })
  /** Obliga a enfocar de nuevo y después vuelve al enfoque continuo. */
  async enfocar() {
    clearTimeout(this.vuelta)
    await this.aplicar({ focusMode: 'single-shot' })
    if (this.continuo) this.vuelta = setTimeout(() => void this.aplicar({ focusMode: 'continuous' }).catch(() => {}), 1500)
  }
  cerrar() { clearTimeout(this.vuelta) }
}
