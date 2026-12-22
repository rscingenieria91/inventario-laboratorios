/**
 * Servidor del Inventario de Laboratorios.
 * Va dentro de una hoja de Google Sheets (Extensiones > Apps Script). Instalación: servidor/INSTALAR.md
 *
 * Cada pestaña es una tabla. La app del celular envía sus cambios y recibe los de otros equipos;
 * gana el cambio más reciente. La pestaña «Inventario actual» es para leer: se rehace sola.
 */
const APP = 'https://rscingenieria91.github.io/inventario-laboratorios/'
const ZONA = 'America/Lima'
const HOJAS = { labs: 'Laboratorios', bienes: 'Bienes', campanias: 'Inventarios', verificaciones: 'Verificaciones', fotos: 'Fotos', eliminados: 'Eliminados' }
const DATOS = ['labs', 'bienes', 'campanias', 'verificaciones', 'fotos']
const NUMEROS = ['mod', '_rev', 'creado', 'fecha', 'creada']
const VISTA = 'Inventario actual'

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Inventario')
    .addItem('Conectar un celular', 'mostrarConexion')
    .addItem('Actualizar «Inventario actual»', 'actualizarVista')
    .addItem('Cambiar la dirección del servidor', 'olvidarDireccion')
    .addToUi()
}

function doGet() {
  return ContentService.createTextOutput('El servidor del inventario está funcionando.')
}

function doPost(e) {
  let r
  try {
    const p = JSON.parse(e.postData.contents)
    if (!p.clave || p.clave !== clave_()) throw new Error('La clave de conexión no es correcta.')
    const accion = ACCIONES[p.accion]
    if (!accion) throw new Error('Acción desconocida: ' + p.accion)
    r = accion(p)
    r.ok = true
  } catch (err) {
    r = { ok: false, error: String((err && err.message) || err) }
  }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON)
}

const ACCIONES = {
  probar: () => ({ hoja: SpreadsheetApp.getActive().getName() }),
  sincronizar: (p) => conCandado_(() => sincronizar_(p)),
  subirFoto: (p) => subirFoto_(p),
  bajarFoto: (p) => ({ base64: Utilities.base64Encode(DriveApp.getFileById(p.archivoId).getBlob().getBytes()) }),
}

function sincronizar_(p) {
  const props = PropertiesService.getScriptProperties()
  let rev = Number(props.getProperty('rev')) || 0
  const tablas = {}
  const t_ = (n) => tablas[n] || (tablas[n] = tabla_(n))
  const tocadas = {}

  Object.keys(p.cambios || {}).forEach((n) => {
    if (DATOS.indexOf(n) < 0) return
    p.cambios[n].forEach((o) => {
      if (poner_(t_(n), o, rev + 1)) { rev++; tocadas[n] = true }
    })
  })
  ;(p.eliminados || []).forEach((e) => {
    if (DATOS.indexOf(e.tabla) < 0) return
    const t = t_(e.tabla)
    const i = t.filas.findIndex((f) => f.id === e.id)
    if (i >= 0 && t.filas[i].mod <= e.mod) {
      if (e.tabla === 'fotos' && t.filas[i].archivoId) {
        try { DriveApp.getFileById(t.filas[i].archivoId).setTrashed(true) } catch (err) { /* ya no existe */ }
      }
      t.filas.splice(i, 1)
      tocadas[e.tabla] = true
    }
    if (poner_(t_('eliminados'), { id: e.tabla + '|' + e.id, tabla: e.tabla, mod: e.mod }, rev + 1)) {
      rev++
      tocadas.eliminados = true
    }
  })
  Object.keys(tocadas).forEach((n) => guardar_(tablas[n]))
  props.setProperty('rev', String(rev))
  if (Object.keys(tocadas).length) actualizarVista_()

  const desde = Number(p.desde) || 0
  const cambios = {}
  DATOS.forEach((n) => { cambios[n] = t_(n).filas.filter((f) => f._rev > desde) })
  const eliminados = t_('eliminados').filas.filter((f) => f._rev > desde)
    .map((f) => ({ tabla: f.tabla, id: f.id.slice(f.tabla.length + 1), mod: f.mod }))
  return { rev, cambios, eliminados }
}

/** Inserta o actualiza una fila si es más reciente que la guardada. */
function poner_(t, o, rev) {
  const i = t.filas.findIndex((f) => f.id === o.id)
  if (i >= 0 && t.filas[i].mod > o.mod) return false
  Object.keys(o).forEach((k) => { if (t.cab.indexOf(k) < 0) t.cab.push(k) })
  const fila = Object.assign({}, i >= 0 ? t.filas[i] : {}, o, { _rev: rev })
  if (i >= 0) t.filas[i] = fila
  else t.filas.push(fila)
  return true
}

function subirFoto_(p) {
  const bytes = Utilities.base64Decode(p.base64)
  const archivo = carpeta_().createFile(Utilities.newBlob(bytes, 'image/jpeg', p.nombre || p.foto.id + '.jpg'))
  return conCandado_(() => {
    const props = PropertiesService.getScriptProperties()
    const rev = (Number(props.getProperty('rev')) || 0) + 1
    const t = tabla_('fotos')
    const foto = Object.assign({}, p.foto, { archivoId: archivo.getId(), enlace: archivo.getUrl() })
    poner_(t, foto, rev)
    guardar_(t)
    props.setProperty('rev', String(rev))
    actualizarVista_()
    return { foto: t.filas.find((f) => f.id === foto.id) }
  })
}

function carpeta_() {
  const props = PropertiesService.getScriptProperties()
  const id = props.getProperty('carpeta')
  if (id) {
    try { return DriveApp.getFolderById(id) } catch (err) { /* la borraron: se crea otra */ }
  }
  const c = DriveApp.createFolder('Inventario de Laboratorios - Fotos')
  props.setProperty('carpeta', c.getId())
  return c
}

function tabla_(n) {
  const libro = SpreadsheetApp.getActive()
  let h = libro.getSheetByName(HOJAS[n])
  if (!h) {
    h = libro.insertSheet(HOJAS[n])
    h.getRange(1, 1, 1, 2).setValues([['id', '_rev']])
    h.setFrozenRows(1)
  }
  const datos = h.getDataRange().getValues()
  const cab = datos[0].map(String).filter(Boolean)
  const filas = datos.slice(1).map((f) => {
    const o = {}
    cab.forEach((c, i) => {
      const v = f[i]
      o[c] = NUMEROS.indexOf(c) >= 0 ? Number(v) || 0 : v === null || v === undefined ? '' : String(v)
    })
    return o
  }).filter((o) => o.id)
  return { h, cab, filas }
}

function guardar_(t) {
  // Todo como texto: si no, Sheets convierte 672275190001 en 6,72E+11 y borra ceros a la izquierda.
  const todo = [t.cab].concat(t.filas.map((o) => t.cab.map((c) => (o[c] === undefined || o[c] === null ? '' : String(o[c])))))
  t.h.getRange(1, 1, todo.length, t.cab.length).setNumberFormat('@').setValues(todo)
  const sobran = t.h.getLastRow() - todo.length
  if (sobran > 0) t.h.getRange(todo.length + 1, 1, sobran, Math.max(t.h.getLastColumn(), 1)).clearContent()
}

function actualizarVista() { conCandado_(actualizarVista_) }

function actualizarVista_() {
  const labs = {}
  tabla_('labs').filas.forEach((l) => { labs[l.id] = l })
  const c = tabla_('campanias').filas.reduce((a, b) => (!a || b.creada > a.creada ? b : a), null)
  const ver = {}
  tabla_('verificaciones').filas.forEach((v) => { if (c && v.campaniaId === c.id) ver[v.bienId] = v })
  const foto = {}
  tabla_('fotos').filas.forEach((f) => { if (!foto[f.bienId]) foto[f.bienId] = f.enlace })
  const num = (id) => (labs[id] ? labs[id].numero : '?')
  const fecha = (t) => Utilities.formatDate(new Date(t), ZONA, 'dd/MM/yyyy HH:mm')

  // 'excluido': ya no figura en la última lista de Patrimonio. Solo se muestra si alguien lo encontró.
  const filas = tabla_('bienes').filas.filter((b) => b.origen !== 'excluido' || ver[b.id])
    .sort((a, b) => num(a.labId).localeCompare(num(b.labId)) || a.creado - b.creado)
    .map((b) => {
      const v = ver[b.id]
      const s = !v ? 'NO ENCONTRADO' : b.origen === 'excluido' ? 'BAJA PENDIENTE DE VERIFICAR' : v.labId !== b.labId ? 'EN OTRO AMBIENTE'
        : b.origen === 'manual' && c && b.campaniaId === c.id ? 'NUEVO' : 'PRESENTE'
      return [num(b.labId), b.codigo || 'SIN CÓDIGO', b.descripcion, s, b.estado, b.marca, b.modelo, b.serie, b.observaciones,
        v ? fecha(v.fecha) : '', v ? num(v.labId) : '', foto[b.id] || '']
    })
  const cab = ['LAB', 'CODIGO', 'DESCRIPCION', 'SITUACION', 'ESTADO', 'MARCA', 'MODELO', 'SERIE', 'OBSERVACIONES', 'VERIFICADO', 'ENCONTRADO EN', 'FOTO']
  const libro = SpreadsheetApp.getActive()
  const h = libro.getSheetByName(VISTA) || libro.insertSheet(VISTA, 0)
  h.clear()
  h.getRange(1, 1, 1, 1).setValues([[(c ? c.nombre : 'Inventario') + ' · actualizado ' + fecha(Date.now()) + ' · no edites esta pestaña: se rehace sola']])
  const todo = [cab].concat(filas)
  h.getRange(2, 1, todo.length, cab.length).setNumberFormat('@').setValues(todo)
  h.getRange(2, 1, 1, cab.length).setFontWeight('bold')
  h.setFrozenRows(2)
}

function clave_() {
  const props = PropertiesService.getScriptProperties()
  let k = props.getProperty('clave')
  if (!k) {
    k = Utilities.getUuid().replace(/-/g, '').slice(0, 12).toUpperCase()
    props.setProperty('clave', k)
  }
  return k
}

// La dirección se pide una vez: desde la hoja, Google no siempre informa la de la implementación publicada.
function mostrarConexion() {
  const ui = SpreadsheetApp.getUi()
  const props = PropertiesService.getScriptProperties()
  let url = props.getProperty('url')
  if (!url) {
    const r = ui.prompt('Conectar un celular',
      'Pega la URL de la aplicación web (en Apps Script: Implementar › Administrar implementaciones › URL; termina en /exec):',
      ui.ButtonSet.OK_CANCEL)
    if (r.getSelectedButton() !== ui.Button.OK) return
    url = r.getResponseText().trim()
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) {
      return ui.alert('Esa dirección no sirve: debe empezar con https://script.google.com/macros/s/ y terminar en /exec.')
    }
    props.setProperty('url', url)
  }
  const k = clave_()
  const enlace = APP + '#/conectar?u=' + encodeURIComponent(url) + '&k=' + k
  const html = HtmlService.createHtmlOutput(
    '<div style="font:14px/1.5 sans-serif">' +
    '<p>Envía este enlace a tu celular (por ejemplo, por WhatsApp a ti mismo) y ábrelo allí:</p>' +
    '<textarea readonly onclick="this.select()" style="width:100%;height:96px">' + enlace + '</textarea>' +
    '<p>O, en Ajustes de la app, escribe:<br>Dirección: <code style="word-break:break-all">' + url + '</code><br>Clave: <b>' + k + '</b></p>' +
    '<p>No compartas la clave con quien no deba registrar bienes.</p></div>').setWidth(480).setHeight(360)
  ui.showModalDialog(html, 'Conectar un celular')
}

function olvidarDireccion() {
  PropertiesService.getScriptProperties().deleteProperty('url')
  SpreadsheetApp.getUi().alert('Listo. La próxima vez que uses «Conectar un celular» se pedirá la dirección.')
}

function conCandado_(f) {
  const candado = LockService.getScriptLock()
  candado.waitLock(30000)
  try { return f() } finally { candado.releaseLock() }
}
