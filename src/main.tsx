import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import App from './App'
import { iniciarSincronizacion } from './sinc'
import './estilos.css'

registerSW({ immediate: true })
iniciarSincronizacion()
// Pide al navegador que no borre los datos si falta espacio.
void navigator.storage?.persist?.()

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
