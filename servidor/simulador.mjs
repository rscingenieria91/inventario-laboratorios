// Ejecuta Codigo.gs en Node con imitaciones de los servicios de Google, para probar sin cuenta.
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'

function crearHoja(nombre) {
  let celdas = []
  const rango = (f, c, nf, nc) => ({
    setValues(v) { v.forEach((fila, i) => fila.forEach((x, j) => { (celdas[f - 1 + i] ??= [])[c - 1 + j] = x })); return this },
    setNumberFormat() { return this },
    setFontWeight() { return this },
    clearContent() { for (let i = 0; i < nf; i++) for (let j = 0; j < nc; j++) if (celdas[f - 1 + i]) celdas[f - 1 + i][c - 1 + j] = ''; return this },
  })
  const ultimaFila = () => { let n = celdas.length; while (n && !(celdas[n - 1] ?? []).some((x) => x !== '' && x != null)) n--; return n }
  const ultimaCol = () => Math.max(0, ...celdas.map((f) => f.length))
  return {
    nombre,
    getRange: rango,
    getLastRow: ultimaFila,
    getLastColumn: ultimaCol,
    getDataRange: () => ({ getValues: () => celdas.slice(0, ultimaFila()).map((f) => Array.from({ length: ultimaCol() }, (_, j) => f[j] ?? '')) }),
    setFrozenRows() {},
    clear() { celdas = [] },
    get celdas() { return celdas.slice(0, ultimaFila()) },
  }
}

export function crearServidor() {
  const hojas = new Map()
  const props = new Map()
  const archivos = new Map()
  const libro = {
    getName: () => 'Inventario (simulado)',
    getSheetByName: (n) => hojas.get(n) ?? null,
    insertSheet: (n) => { const h = crearHoja(n); hojas.set(n, h); return h },
  }
  const g = {
    SpreadsheetApp: { getActive: () => libro, getUi: () => { throw new Error('sin interfaz') } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, v) }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ texto: s, setMimeType() { return this } }) },
    Utilities: {
      base64Decode: (s) => [...Buffer.from(s, 'base64')],
      base64Encode: (b) => Buffer.from(b).toString('base64'),
      newBlob: (bytes, tipo, nombre) => ({ bytes, tipo, nombre, getBytes: () => bytes }),
      getUuid: () => crypto.randomUUID(),
      formatDate: (d) => d.toISOString().slice(0, 16).replace('T', ' '),
    },
    DriveApp: {
      createFolder: () => ({
        getId: () => 'carpeta',
        createFile(blob) {
          const id = `archivo${archivos.size + 1}`
          archivos.set(id, blob)
          return { getId: () => id, getUrl: () => `https://drive.google.com/file/d/${id}/view` }
        },
      }),
      getFolderById() { throw new Error('no existe') },
      getFileById: (id) => {
        const b = archivos.get(id)
        if (!b) throw new Error('Archivo no encontrado')
        return { getBlob: () => b, setTrashed: () => archivos.delete(id) }
      },
    },
  }
  const codigo = readFileSync(new URL('./Codigo.gs', import.meta.url), 'utf8')
  const api = new Function(...Object.keys(g), `${codigo}\nreturn { doPost, doGet, clave_ }`)(...Object.values(g))
  return {
    clave: api.clave_(),
    hojas,
    archivos,
    pedir: (cuerpo) => JSON.parse(api.doPost({ postData: { contents: JSON.stringify(cuerpo) } }).texto),
  }
}

// node servidor/simulador.mjs 5191  → servidor de prueba local
if (process.argv[1]?.endsWith('simulador.mjs')) {
  const s = crearServidor()
  const puerto = Number(process.argv[2] ?? 5191)
  createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    if (req.method !== 'POST') {
      res.end(JSON.stringify({ clave: s.clave, hojas: Object.fromEntries([...s.hojas].map(([n, h]) => [n, h.celdas])), archivos: s.archivos.size }))
      return
    }
    let cuerpo = ''
    req.on('data', (d) => (cuerpo += d))
    req.on('end', () => {
      // Como Apps Script: tarda un poco y responde JSON.
      setTimeout(() => res.end(JSON.stringify(s.pedir(JSON.parse(cuerpo)))), 150)
    })
  }).listen(puerto, () => console.log(`Servidor simulado en http://localhost:${puerto}  clave ${s.clave}`))
}
