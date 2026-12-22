import { useRuta } from './ruta'
import Ajustes from './pantallas/Ajustes'
import Bienes from './pantallas/Bienes'
import Escaner from './pantallas/Escaner'
import Ficha from './pantallas/Ficha'
import Importar from './pantallas/Importar'
import ImportarGeneral from './pantallas/ImportarGeneral'
import Inicio from './pantallas/Inicio'
import Laboratorio from './pantallas/Laboratorio'

export default function App() {
  const { partes: [pantalla, id = ''], consulta } = useRuta()
  switch (pantalla) {
    case 'lab': return <Laboratorio key={id} labId={id} />
    case 'escanear': return <Escaner key={id || 'general'} labId={id} />
    case 'bien': return <Ficha key={id} bienId={id} />
    case 'nuevo': return <Ficha key="nuevo" labId={id} codigo={consulta.get('codigo') ?? ''} metodo={consulta.has('codigo') ? 'escaneo' : 'manual'} />
    case 'bienes': return <Bienes key={id} labId={id} />
    case 'importar': return id ? <Importar key={id} labId={id} /> : <ImportarGeneral />
    case 'ajustes': case 'conectar': return <Ajustes />
    default: return <Inicio />
  }
}
