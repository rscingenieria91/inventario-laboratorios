import { expect, it, vi } from 'vitest'
import { Camara } from './camara'

const pista = (cap: object) => {
  const enviados: Record<string, unknown>[] = []
  return { enviados, t: { getCapabilities: () => cap, applyConstraints: async (c: { advanced: Record<string, unknown>[] }) => { enviados.push(c.advanced[0]) } } as unknown as MediaStreamTrack }
}

it('enfoca y vuelve al enfoque continuo sin perder zoom ni linterna', async () => {
  vi.useFakeTimers()
  const { t, enviados } = pista({ torch: true, focusMode: ['continuous', 'single-shot'], zoom: { min: 1, max: 8 } })
  const c = new Camara(t)
  await c.zoom(2); await c.luz(true); await c.enfocar()
  expect(enviados.at(-1)).toEqual({ zoom: 2, torch: true, focusMode: 'single-shot' })
  await vi.advanceTimersByTimeAsync(1600)
  expect(enviados.at(-1)).toEqual({ zoom: 2, torch: true, focusMode: 'continuous' })
  vi.useRealTimers()
})
it('no pide lo que el celular no ofrece', async () => {
  const { t, enviados } = pista({})
  const c = new Camara(t)
  await c.zoom(2)
  expect([c.conZoom, c.conEnfoque, c.conLuz, enviados]).toEqual([false, false, false, [{}]])
})
