import { useSyncExternalStore } from 'react'

const suscribir = (f: () => void) => {
  addEventListener('hashchange', f)
  return () => removeEventListener('hashchange', f)
}
/** Rutas con # para que el botón "atrás" del celular funcione. */
export function useRuta() {
  const h = useSyncExternalStore(suscribir, () => location.hash)
  const [camino, consulta] = h.replace(/^#\/?/, '').split('?')
  return { partes: camino.split('/').filter(Boolean), consulta: new URLSearchParams(consulta) }
}
export const ir = (r: string) => { location.hash = `#/${r}` }
export const volver = (alternativa = '') => { if (history.length > 1) history.back(); else ir(alternativa) }
