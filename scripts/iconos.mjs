// Genera los íconos PNG de la app (barras blancas y un visto bueno) sin librerías.
import { writeFileSync } from 'node:fs'
import { crc32, deflateSync } from 'node:zlib'

const trozo = (tipo, datos) => {
  const cuerpo = Buffer.concat([Buffer.from(tipo), datos])
  const b = Buffer.alloc(cuerpo.length + 8)
  b.writeUInt32BE(datos.length, 0)
  cuerpo.copy(b, 4)
  b.writeUInt32BE(crc32(cuerpo), cuerpo.length + 4)
  return b
}
const distancia = (x, y, [x1, y1], [x2, y2]) => {
  const t = Math.max(0, Math.min(1, ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / ((x2 - x1) ** 2 + (y2 - y1) ** 2)))
  return Math.hypot(x - x1 - t * (x2 - x1), y - y1 - t * (y2 - y1))
}
const barras = [[24, 4], [31, 2], [36, 6], [45, 2], [50, 4], [57, 2], [62, 6], [71, 5]]
const color = (x, y) => {
  if (Math.hypot(x - 66, y - 66) < 17) {
    const d = Math.min(distancia(x, y, [58, 66], [64, 72]), distancia(x, y, [64, 72], [75, 60]))
    return d < 2.4 ? [255, 255, 255] : [37, 160, 90]
  }
  if (Math.hypot(x - 66, y - 66) < 20) return [31, 91, 216]
  if (y > 26 && y < 68 && barras.some(([a, w]) => x >= a && x < a + w)) return [255, 255, 255]
  return [31, 91, 216]
}
for (const n of [180, 192, 512]) {
  const filas = Buffer.alloc(n * (n * 3 + 1))
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const s = [0, 0, 0]
      for (const dx of [0.25, 0.75]) for (const dy of [0.25, 0.75])
        color(((x + dx) * 100) / n, ((y + dy) * 100) / n).forEach((v, i) => (s[i] += v / 4))
      s.forEach((v, i) => (filas[y * (n * 3 + 1) + 1 + x * 3 + i] = Math.round(v)))
    }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(n, 0); ihdr.writeUInt32BE(n, 4); ihdr[8] = 8; ihdr[9] = 2
  writeFileSync(new URL(`../public/icono-${n}.png`, import.meta.url), Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', ihdr), trozo('IDAT', deflateSync(filas)), trozo('IEND', Buffer.alloc(0)),
  ]))
}
