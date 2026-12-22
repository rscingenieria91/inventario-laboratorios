# Conectar la app a una hoja de Google Sheets

Se hace una sola vez, desde la PC, con tu cuenta personal de Google. Unos 10 minutos.

## 1. Crear la hoja

1. Entra a <https://sheets.new> con tu cuenta personal.
2. Ponle nombre arriba a la izquierda, por ejemplo **Inventario de Laboratorios**.

## 2. Pegar el código

1. En la hoja: menú **Extensiones › Apps Script**. Se abre el editor en otra pestaña.
2. Borra lo que aparece (`function myFunction…`).
3. Abre el archivo `servidor/Codigo.gs` de este proyecto, copia **todo** su contenido y pégalo en el editor.
4. Pulsa el ícono de guardar (💾).

## 3. Publicarlo como aplicación web

1. Arriba a la derecha: **Implementar › Nueva implementación**.
2. En «Seleccionar tipo» (engranaje) elige **Aplicación web**.
3. Completa así:
   - Descripción: `Inventario`
   - Ejecutar como: **Yo**
   - Quién tiene acceso: **Cualquier usuario**
4. **Implementar**. Google pedirá permiso para usar tu hoja y tu Drive:
   - **Autorizar acceso** › elige tu cuenta.
   - Si aparece «Google no ha verificado esta aplicación»: **Configuración avanzada › Ir a Inventario (no seguro)** › **Permitir**.
     Es normal: la «aplicación» es el código que acabas de pegar, solo en tu cuenta.
5. Copia la **URL de la aplicación web** (termina en `/exec`).

> «Cualquier usuario» significa que la dirección responde sin iniciar sesión, pero solo a quien tenga además la **clave**. La clave la genera la hoja y no está en el código.

## 4. Conectar cada celular

1. Vuelve a la pestaña de la hoja y **recárgala**. Aparece el menú **Inventario**.
2. **Inventario › Conectar un celular**. La primera vez pide permiso otra vez (mismos pasos de arriba) y la URL del paso 3; pégala.
3. Verás un enlace: envíatelo al celular (por ejemplo, por WhatsApp a ti mismo) y ábrelo. La app se abre en Ajustes con los datos llenos: pulsa **Conectar**.
   - También puedes escribir a mano la dirección y la clave en **Ajustes › Hoja de Google Sheets**.
4. Repite en cada celular que vaya a escanear.

## Qué hay en la hoja

- **Inventario actual**: para leer, filtrar o imprimir desde la PC. Se rehace sola; no la edites.
- **Bienes, Laboratorios, Verificaciones, Fotos, Inventarios, Eliminados**: los datos de la app. **No los edites a mano**: los cambios hechos ahí no llegan a los celulares. Para cambiar un bien, usa la app (también funciona en el navegador de la PC).
- Las fotos quedan en tu Drive, en la carpeta **Inventario de Laboratorios - Fotos**.

## Si algo falla

| Mensaje en la app | Qué hacer |
|---|---|
| La clave de conexión no es correcta | Vuelve a copiarla desde **Inventario › Conectar un celular**. |
| Esa dirección no responde como el servidor del inventario | Revisa que «Quién tiene acceso» sea **Cualquier usuario** y que la URL termine en `/exec`. |
| Sin conexión | No es un error: los cambios se guardan en el celular y se envían solos al volver la señal. |

## Si cambias el código más adelante

**Implementar › Gestionar implementaciones** › lápiz › Versión: **Nueva versión** › **Implementar**. La dirección no cambia.
