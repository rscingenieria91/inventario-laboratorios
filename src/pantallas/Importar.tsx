import { useState } from 'react'
import { useInventario } from '../datos'
import { importarBienes, type ResultadoImportacion } from '../db'
import { leerExcel } from '../nucleo/excel'
import { volver } from '../ruta'
import { Barra, Etiqueta, useTarea } from './comunes'

export default function Importar({ labId }: { labId: string }) {
  const inv = useInventario()
  const [hojas, setHojas] = useState<Awaited<ReturnType<typeof leerExcel>>>([])
  const [n, setN] = useState(0)
  const [excluidos, setExcluidos] = useState<Set<number>>(new Set())
  const [listo, setListo] = useState<ResultadoImportacion | null>(null)
  const { ocupado, error, correr } = useTarea()
  const lab = inv?.labs.find((l) => l.id === labId)
  if (!lab) return null

  const abrir = (f?: File) => f && correr(async () => {
    setHojas([]); setExcluidos(new Set()); setN(0)
    const h = await f.arrayBuffer().then(leerExcel).catch(() => {
      throw new Error('No se pudo abrir el archivo. Debe ser .xlsx; si es .xls, ábrelo en Excel y usa «Guardar como» .xlsx.')
    })
    if (!h.length) throw new Error('No encontré una tabla con columnas CODIGO y DESCRIPCION en ese archivo.')
    setHojas(h)
  })
  const alternar = (i: number) => {
    const s = new Set(excluidos)
    if (!s.delete(i)) s.add(i)
    setExcluidos(s)
  }
  const lectura = hojas[n]?.lectura
  const elegidos = lectura?.bienes.filter((_, i) => !excluidos.has(i)) ?? []

  return (
    <>
      <Barra titulo="Cargar lista" detalle={`${lab.numero} ${lab.nombre}`} />
      <main className="con-pie">
        {listo ? (
          <div className="vacio">
            <h2>{listo.nuevos} bienes agregados</h2>
            {listo.completados > 0 && <p>{listo.completados} ya existían y se completaron sus datos vacíos.</p>}
            {listo.enOtroLab.length > 0 && <p>{listo.enOtroLab.length} no se agregaron porque ya figuran en otro laboratorio: {listo.enOtroLab.join(', ')}</p>}
          </div>
        ) : (
          <>
            <p>Elige el Excel (.xlsx) con las columnas CODIGO y DESCRIPCION. También se leen ESTADO, MARCA, MODELO, SERIE, USO y OBSERVACIONES.</p>
            <label className="boton ancho">{ocupado ? 'Leyendo…' : lectura ? 'Elegir otro archivo' : 'Elegir archivo'}
              <input type="file" accept=".xlsx" className="oculto" disabled={ocupado} onChange={(e) => { void abrir(e.target.files?.[0]); e.target.value = '' }} /></label>
            {error && <p className="aviso mal" role="alert">{error}</p>}
            {hojas.length > 1 && <label>Hoja<select value={n} onChange={(e) => { setN(+e.target.value); setExcluidos(new Set()) }}>
              {hojas.map((h, i) => <option key={i} value={i}>{h.hoja} ({h.lectura.bienes.length})</option>)}</select></label>}
            {lectura && (
              <>
                {lectura.omitidas.length > 0 && <details className="aviso"><summary>Filas omitidas: {lectura.omitidas.length}</summary>
                  <ul>{lectura.omitidas.map((o) => <li key={o.fila}>Fila {o.fila}: {o.motivo}</li>)}</ul></details>}
                <p className="nota">Desmarca lo que no quieras agregar.</p>
                <ul className="lista">
                  {lectura.bienes.map((b, i) => (
                    <li key={i}><label className="bien elegir">
                      <input type="checkbox" checked={!excluidos.has(i)} onChange={() => alternar(i)} />
                      <span>{b.descripcion}</span><Etiqueta codigo={b.codigo} /></label></li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </main>
      {(lectura || listo) && <footer className="pie">
        {listo ? <button className="principal" onClick={() => volver(`lab/${labId}`)}>Ver laboratorio</button>
          : <button className="principal" disabled={ocupado || !elegidos.length} onClick={() => correr(async () => setListo(await importarBienes(labId, elegidos)))}>Agregar {elegidos.length} bienes</button>}
      </footer>}
    </>
  )
}
