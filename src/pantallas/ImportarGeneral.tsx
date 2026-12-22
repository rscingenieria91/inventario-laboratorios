import { useMemo, useState } from 'react'
import { useInventario } from '../datos'
import { actualizarConLista, type Lab, type ResultadoActualizacion } from '../db'
import { claveCodigo, labDeUbicacion } from '../nucleo/codigos'
import { leerExcel } from '../nucleo/excel'
import type { FilaBien } from '../nucleo/importar'
import { ir } from '../ruta'
import { Barra, Etiqueta, useTarea } from './comunes'

type Hojas = Awaited<ReturnType<typeof leerExcel>>
interface Fila { bien: FilaBien; ubicacion: string; hoja: string; lab?: Lab }

/** Reparte una lista de Patrimonio (de uno o varios ambientes) entre los laboratorios, según su ambiente. */
function repartir(hojas: Hojas, labs: Lab[]) {
  const filas: Fila[] = []
  const vistos = new Set<string>()
  let repetidos = 0
  for (const { hoja, lectura } of hojas) {
    // Sin columna de ambiente, el nombre de la hoja puede indicarlo ("504", "001LA3507"…).
    const conColumna = lectura.ubicaciones.some(Boolean)
    const labHoja = conColumna ? undefined : labDeUbicacion(hoja, labs)
    lectura.bienes.forEach((bien, i) => {
      const clave = claveCodigo(bien.codigo)
      if (clave && vistos.has(clave)) return void repetidos++
      if (clave) vistos.add(clave)
      const ubicacion = lectura.ubicaciones[i]
      filas.push({ bien, ubicacion, hoja, lab: ubicacion ? labDeUbicacion(ubicacion, labs) : labHoja })
    })
  }
  return { filas, repetidos }
}

export default function ImportarGeneral() {
  const inv = useInventario()
  const [hojas, setHojas] = useState<Hojas>([])
  const [destinoSin, setDestinoSin] = useState('')
  const [listo, setListo] = useState<ResultadoActualizacion | null>(null)
  const { ocupado, error, correr } = useTarea()
  const reparto = useMemo(() => (inv && hojas.length ? repartir(hojas, inv.labs) : null), [hojas, inv])
  if (!inv) return null

  const abrir = (f?: File) => f && correr(async () => {
    setHojas([]); setListo(null); setDestinoSin('')
    const h = await f.arrayBuffer().then(leerExcel).catch(() => {
      throw new Error('No se pudo abrir el archivo. Debe ser .xlsx; si es .xls, ábrelo en Excel y usa «Guardar como» .xlsx.')
    })
    if (!h.length) throw new Error('No encontré una tabla con columnas CODIGO y DESCRIPCION en ese archivo.')
    setHojas(h)
  })

  const labNum = (id: string) => inv.labs.find((l) => l.id === id)?.numero ?? '?'
  const filas = reparto?.filas ?? []
  const sinUbicacion = filas.filter((f) => !f.ubicacion && !f.lab)
  const otros = filas.filter((f) => f.ubicacion && !f.lab)
  const porLab = inv.labs.map((l) => ({ lab: l, filas: filas.filter((f) => f.lab?.id === l.id) }))
  const aCargar = [
    ...filas.filter((f) => f.lab).map((f) => ({ bien: f.bien, labId: f.lab!.id })),
    ...(destinoSin ? sinUbicacion.map((f) => ({ bien: f.bien, labId: destinoSin })) : []),
  ]
  const otrosAmbientes = [...new Set(otros.map((f) => f.ubicacion))]

  return (
    <>
      <Barra titulo="Cargar lista general" detalle="Cada bien va al laboratorio de su ambiente" />
      <main className="con-pie">
        {listo ? (
          <div className="vacio resultado">
            <h2>Lista cargada</h2>
            <p><b>{listo.nuevos}</b> bienes nuevos y <b>{listo.actualizados}</b> actualizados con los datos de la lista.</p>
            {listo.movidos.length > 0 && <details className="aviso" open><summary>{listo.movidos.length} cambiaron de laboratorio</summary>
              <ul>{listo.movidos.map((m) => <li key={m.codigo + m.a}>{m.descripcion} ({m.codigo || 'sin código'}): del {labNum(m.de)} al {labNum(m.a)}</li>)}</ul></details>}
            {listo.ausentes.length > 0 && <details className="aviso"><summary>{listo.ausentes.length} de la lista anterior ya no figuran (se conservan)</summary>
              <ul>{listo.ausentes.map((a, i) => <li key={i}>{labNum(a.labId)}: {a.descripcion} ({a.codigo || 'sin código'})</li>)}</ul></details>}
          </div>
        ) : (
          <>
            <p>Elige la lista de Patrimonio (.xlsx) con las columnas CODIGO, DESCRIPCION y AMBIENTE (o UBICACIÓN). Cada bien se asigna al laboratorio de su ambiente, por ejemplo 001LA3507 → 504. Si la lista tiene una hoja por laboratorio, basta con que la hoja se llame con su número o su ambiente.</p>
            <p className="nota">Si un bien ya existe, se actualizan sus datos y su laboratorio con los de la lista. No se borra nada ni se pierden las verificaciones.</p>
            <label className="boton ancho">{ocupado ? 'Leyendo…' : reparto ? 'Elegir otro archivo' : 'Elegir archivo'}
              <input type="file" accept=".xlsx" className="oculto" disabled={ocupado} onChange={(e) => { void abrir(e.target.files?.[0]); e.target.value = '' }} /></label>
            {error && <p className="aviso mal" role="alert">{error}</p>}
            {reparto && (
              <>
                <ul className="lista">
                  {porLab.map(({ lab, filas: fs }) => (
                    <li key={lab.id}><details className="reparto"><summary><b>{lab.numero}</b> {lab.nombre}<span>{fs.length}</span></summary>
                      <ul>{fs.map((f, i) => <li key={i}><span>{f.bien.descripcion}</span><Etiqueta codigo={f.bien.codigo} /></li>)}</ul></details></li>
                  ))}
                </ul>
                {otros.length > 0 && <details className="aviso"><summary>{otros.length} bienes de otros ambientes no se cargan</summary>
                  <p>{otrosAmbientes.slice(0, 40).join(', ')}{otrosAmbientes.length > 40 ? '…' : ''}</p></details>}
                {sinUbicacion.length > 0 && (
                  <div className="aviso">
                    <p>{sinUbicacion.length} bienes no indican ambiente.</p>
                    <label>Cargarlos en<select value={destinoSin} onChange={(e) => setDestinoSin(e.target.value)}>
                      <option value="">No cargarlos</option>
                      {inv.labs.map((l) => <option key={l.id} value={l.id}>{l.numero} {l.nombre}</option>)}
                    </select></label>
                  </div>
                )}
                {reparto.repetidos > 0 && <p className="nota">{reparto.repetidos} filas con códigos repetidos se tomaron una sola vez.</p>}
                {hojas.some((h) => h.lectura.omitidas.length) && <details className="aviso"><summary>Filas omitidas: {hojas.reduce((n, h) => n + h.lectura.omitidas.length, 0)}</summary>
                  <ul>{hojas.flatMap((h) => h.lectura.omitidas.map((o) => <li key={h.hoja + o.fila}>{h.hoja}, fila {o.fila}: {o.motivo}</li>))}</ul></details>}
              </>
            )}
          </>
        )}
      </main>
      {(reparto || listo) && <footer className="pie">
        {listo ? <button className="principal" onClick={() => ir('')}>Ver laboratorios</button>
          : <button className="principal" disabled={ocupado || !aCargar.length} onClick={() => correr(async () => setListo(await actualizarConLista(aCargar)))}>Cargar {aCargar.length} bienes</button>}
      </footer>}
    </>
  )
}
