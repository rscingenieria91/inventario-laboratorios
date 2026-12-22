# Inventario de Laboratorios

App web para el celular que verifica los bienes de cada laboratorio escaneando su código de barras.

- **Escanear:** el bien de la lista queda «OK, presente». Avisa si ya estaba verificado o si pertenece a otro ambiente.
- **Código desconocido:** se registra a mano (nombre, estado, marca, serie…) con fotos.
- **Cargar lista:** Excel `.xlsx` con columnas CODIGO y DESCRIPCION (también ESTADO, MARCA, MODELO, SERIE, USO, OBSERVACIONES).
- **Exportar:** Excel con resumen, situación de cada bien (presente, nuevo, en otro ambiente, no encontrado) y su foto.
- **Base de datos en Google Sheets:** los celulares conectados envían y reciben los cambios de una hoja de tu cuenta; las fotos van a tu Drive. Sin señal, los cambios esperan en el celular y se envían después. Instalación: [servidor/INSTALAR.md](servidor/INSTALAR.md).
- **Copia de seguridad:** en Ajustes, para trabajar sin hoja conectada.

La cámara solo funciona en `https` (o `localhost`). Una vez abierta e instalada, la app trabaja sin internet.

## Desarrollo

    npm install
    npm run dev
    npm test
    npm run build

Vite + React + TypeScript, Dexie (IndexedDB), zxing-wasm (lector) y ExcelJS. La lógica sin interfaz está en `src/nucleo/`; la sincronización, en `src/sinc.ts`.

El servidor es `servidor/Codigo.gs` (Google Apps Script). `node servidor/simulador.mjs 5191` lo ejecuta en local con servicios de Google simulados, para probar sin cuenta (dirección `http://localhost:5191/exec`, la clave se muestra al arrancar).
`.github/workflows/publicar.yml` publica en GitHub Pages con cada cambio en `main`.
