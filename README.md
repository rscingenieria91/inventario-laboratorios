# Inventario de Laboratorios

App web para el celular que verifica los bienes de cada laboratorio escaneando el QR de su etiqueta.

- **Escanear:** QR de la etiqueta (no lee códigos de barras). Desde el inicio, cada bien se ubica solo en su laboratorio; un bien desconocido se propone en el ambiente que indica su QR (p. ej. 001LA3507 → 504). Desde un laboratorio, avisa si el bien pertenece a otro.
- **Código desconocido:** se registra a mano (nombre, estado, marca, serie…) con fotos.
- **Cargar lista:** Excel `.xlsx` con columnas CODIGO y DESCRIPCION (también ESTADO, MARCA, MODELO, SERIE, USO, OBSERVACIONES).
- **Lista general de Patrimonio:** un Excel con columna AMBIENTE (o una hoja por laboratorio) se reparte entre los laboratorios; actualiza datos y laboratorio de los bienes existentes sin borrar nada; lo que la lista ya no trae queda fuera del inventario (recuperable). Antes de cargar muestra qué es nuevo, qué cambia, qué se mueve, qué ya no figura y qué parece reetiquetado. Reconoce el formato IDBIEN / AMBIENTE. Una lista propia sin ambiente completa los detalles (estado, marca, uso…) y Patrimonio no los pisa.
- **Baja pendiente de verificar:** un bien que ya no figura en la última lista de Patrimonio pero se escanea queda anotado aparte, sin contar en el total.
- **Equipos y mobiliario:** cada ambiente los separa; el porcentaje cuenta solo los equipos.
- **Estado del equipo:** bueno, regular, malo u obsoleto; se ve en las listas, se filtra y se cambia al escanear.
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
