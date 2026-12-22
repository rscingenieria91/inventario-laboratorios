import { useMemo, useState } from 'react'
import { useInventario } from '../datos'
import { actualizarConLista, type Bien, type Lab } from '../db'
import { planificar, type Plan, type TipoLista } from '../nucleo/actualizar'
import { claveCodigo, labDeUbicacion } from '../nucleo/codigos'
import { leerExcel } from '../nucleo/excel'
import type { FilaBien } from '../nucleo/importar'
import { ir } from '../ruta'
import { Barra, Etiqueta, useTarea } from './comunes'

type Hojas = Awaited<ReturnType<typeof leerExcel>>
const CAMPO: Record<keyof FilaBien, string> = {
  codigo: 'Código', descripcion: 'Descripción', estado: 'Estado', marca: 'Marca', modelo: 'Modelo', serie: 'Serie', uso: 'Uso', observaciones: 'Observaciones',
}

/** Qué cambia (o cambió) con la lista, por grupos. */
function Cambios({ plan, num }: { plan: Plan; num: (id: string) => string }) {
  const cod = (c: string) => c || 'sin código'
  const grupos: { titulo: string; nota?: string; alerta?: boolean; items: string[] }[] = [
    { titulo: 'Nuevos', items: plan.nuevos.map((n) => `${num(n.labId)}: ${n.bien.descripcion} (${cod(n.bien.codigo)})`) },
    { titulo: 'Vuelven al inventario', items: plan.adoptados.filter((b) => b.origen === 'excluido').map((b) => `${b.descripcion} (${cod(b.codigo)})`) },
    { titulo: 'Con datos distintos', nota: 'Quedan los datos de la lista.', items: plan.cambios.map((c) => `${c.previo.descripcion} (${cod(c.previo.codigo)}). ` +
      Object.entries(c.campos).map(([k, v]) => `${CAMPO[k as keyof FilaBien]}: ${c.previo[k as keyof FilaBien] || 'vacío'} → ${v}`).join('; ')) },
    { titulo: 'Datos tuyos que se mantienen', nota: 'Patrimonio dice otra cosa; queda lo que ya estaba registrado.', items: plan.conservados.map((c) => `${c.previo.descripcion} (${cod(c.previo.codigo)}). En la lista: ` +
      Object.entries(c.campos).map(([k, v]) => `${CAMPO[k as keyof FilaBien]}: ${v}`).join('; ')) },
    { titulo: 'Cambian de laboratorio', items: plan.movidos.map((c) => `${c.previo.descripcion} (${cod(c.previo.codigo)}): del ${num(c.previo.labId)} al ${num(c.labId)}`) },
    { titulo: 'Ya no figuran en la lista', nota: 'Quedan fuera del inventario: no se cuentan ni aparecen en las listas. Si una lista futura los trae, vuelven con todos sus datos.', items: plan.ausentes.map((b) => `${num(b.labId)}: ${b.descripcion} (${cod(b.codigo)})`) },
    { titulo: 'Posibles duplicados', alerta: true, nota: 'Uno nuevo y uno que ya no figura parecen el mismo bien. Quizá se le cambió el código.',
      items: plan.parecidos.map((x) => `${x.antes.descripcion}: antes ${cod(x.antes.codigo)}, ahora ${cod(x.ahora.bien.codigo)}`) },
  ]
  return (
    <div className="lista cambios">
      {grupos.filter((g) => g.items.length).map((g) => (
        <details key={g.titulo} className={g.alerta ? 'reparto alerta' : 'reparto'}><summary>{g.titulo}<span>{g.items.length}</span></summary>
          {g.nota && <p className="nota">{g.nota}</p>}
          <ul>{g.items.map((t, i) => <li key={i}>{t}</li>)}</ul></details>
      ))}
      {plan.iguales > 0 && <p className="nota">{plan.iguales} sin cambios</p>}
    </div>
  )
}

interface Fila { bien: FilaBien; ubicacion: string; hoja: string; lab?: Lab }

/**
 * Reparte una lista entre los laboratorios. La de Patrimonio trae el ambiente de cada bien (o una hoja
 * por laboratorio). Si no lo trae es una lista propia: cada bien va donde ya está registrado y los que
 * faltan, al laboratorio de la mayoría de los bienes de su hoja.
 */
function repartir(hojas: Hojas, labs: Lab[], bienes: Bien[]) {
  const registrado = new Map(bienes.filter((b) => b.clave).map((b) => [b.clave, b.labId]))
  let tipo: TipoLista = 'patrimonio'
  const filas: Fila[] = []
  const vistos = new Set<string>()
  let repetidos = 0
  for (const { hoja, lectura } of hojas) {
    // Sin columna de ambiente, el nombre de la hoja puede indicarlo ("504", "001LA3507"…).
    const conColumna = lectura.ubicaciones.some(Boolean)
    let labHoja = conColumna ? undefined : labDeUbicacion(hoja, labs)
    const propia = !conColumna && !labHoja
    if (propia) {
      tipo = 'detalle'
      const cuenta = new Map<string, number>()
      for (const b of lectura.bienes) {
        const l = registrado.get(claveCodigo(b.codigo))
        if (l) cuenta.set(l, (cuenta.get(l) ?? 0) + 1)
      }
      const [mayor] = [...cuenta].sort((a, b) => b[1] - a[1])
      labHoja = mayor && labs.find((l) => l.id === mayor[0])
    }
    lectura.bienes.forEach((bien, i) => {
      const clave = claveCodigo(bien.codigo)
      if (clave && vistos.has(clave)) return void repetidos++
      if (clave) vistos.add(clave)
      const ubicacion = lectura.ubicaciones[i]
      filas.push({ bien, ubicacion, hoja, lab: ubicacion ? labDeUbicacion(ubicacion, labs)
        : (propia && labs.find((l) => l.id === registrado.get(clave))) || labHoja })
    })
  }
  return { filas, repetidos, tipo }
}

export default function ImportarGeneral() {
  const inv = useInventario()
  const [hojas, setHojas] = useState<Hojas>([])
  const [destinoSin, setDestinoSin] = useState('')
  const [listo, setListo] = useState<Plan | null>(null)
  const { ocupado, error, correr } = useTarea()
  const reparto = useMemo(() => (inv && hojas.length ? repartir(hojas, inv.labs, [...inv.bienes, ...inv.fuera]) : null), [hojas, inv])
  if (!inv) return null
  const todos = [...inv.bienes, ...inv.fuera]

  const abrir = (f?: File) => f && correr(async () => {
    setHojas([]); setListo(null); setDestinoSin('')
    const h = await f.arrayBuffer().then(leerExcel).catch(() => {
      throw new Error('No se pudo abrir el archivo. Debe ser .xlsx; si es .xls, ábrelo en Excel y usa «Guardar como» .xlsx.')
    })
    if (!h.length) throw new Error('No encontré una tabla con columnas de código (CODIGO o IDBIEN) y DESCRIPCION en ese archivo.')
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
  const plan = aCargar.length ? planificar(todos, aCargar, reparto!.tipo) : null
  const otrosAmbientes = [...new Set(otros.map((f) => f.ubicacion))]

  return (
    <>
      <Barra titulo="Cargar lista general" detalle="Cada bien va al laboratorio de su ambiente" />
      <main className="con-pie">
        {listo ? (
          <div className="vacio resultado">
            <h2>Lista cargada</h2>
            <Cambios plan={listo} num={labNum} />
          </div>
        ) : (
          <>
            <p>Elige un Excel (.xlsx). Hay dos tipos y la app los distingue sola:</p>
            <ul className="tipos">
              <li><b>Lista de Patrimonio</b>, con el ambiente de cada bien. Define qué bienes hay y en qué laboratorio están.</li>
              <li><b>Tu lista con más detalle</b>, sin ambiente. Completa estado, marca, serie, uso y observaciones de los bienes ya cargados.</li>
            </ul>
            <p className="nota">No se borra nada ni se pierden las verificaciones. Antes de cargar verás qué cambia.</p>
            <label className="boton ancho">{ocupado ? 'Leyendo…' : reparto ? 'Elegir otro archivo' : 'Elegir archivo'}
              <input type="file" accept=".xlsx" className="oculto" disabled={ocupado} onChange={(e) => { void abrir(e.target.files?.[0]); e.target.value = '' }} /></label>
            {error && <p className="aviso mal" role="alert">{error}</p>}
            {reparto && (
              <>
                <p className="aviso ok">{reparto.tipo === 'patrimonio' ? 'Es una lista de Patrimonio: completa los datos vacíos y mantiene los tuyos.' : 'Es una lista propia: completa los datos y no mueve bienes de laboratorio.'}</p>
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
                    <p>{sinUbicacion.length} bienes no indican ambiente.{reparto.tipo === 'detalle' && !inv.bienes.length && ' Carga primero la lista de Patrimonio: así se ubican solos por su código.'}</p>
                    <label>Cargarlos en<select value={destinoSin} onChange={(e) => setDestinoSin(e.target.value)}>
                      <option value="">No cargarlos</option>
                      {inv.labs.map((l) => <option key={l.id} value={l.id}>{l.numero} {l.nombre}</option>)}
                    </select></label>
                  </div>
                )}
                {plan && inv.bienes.length > 0 && <><h2 className="seccion">Qué cambiará al cargar</h2><Cambios plan={plan} num={labNum} /></>}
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
          : <button className="principal" disabled={ocupado || !aCargar.length} onClick={() => correr(async () => setListo(await actualizarConLista(aCargar, reparto!.tipo)))}>Cargar {aCargar.length} bienes</button>}
      </footer>}
    </>
  )
}
