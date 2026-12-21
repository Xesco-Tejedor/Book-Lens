# Book-Lens

Usa la cámara para fotografiar la portada de un libro y obtén su ficha bibliográfica (título, autor, editorial, año, ISBN, temas).

Prototipo de una sola página (`index.html`), sin instalación ni servidor:

1. Se reduce la foto en el navegador y se usa Gemini u OpenRouter. Si la IA no devuelve una lectura, se prueba OCR sin enviar la imagen a otro servicio.
2. Con eso se consulta Open Library (y Google Books como respaldo).
3. El ISBN escrito o escaneado no usa IA: se comprueba el dígito de control y se consulta la edición exacta en Open Library o Google Books. La búsqueda por título o autor puede encontrar una obra sin confirmar una edición.

Demo: https://xesco-tejedor.github.io/Book-Lens/

## Gemini y la clave

La clave de Gemini no está en el código público. La página llama a un pequeño servidor intermedio (proxy) que guarda la clave como secreto; su URL va en la constante `GEMINI_PROXY_URL` de `index.html`. Para uso local puedes poner tu propia clave (https://aistudio.google.com/apikey) en `GEMINI_API_KEY`, sin subirla a ningún repositorio. Sin proxy ni clave, la búsqueda por ISBN, título o autor sigue funcionando.

El modo "Lomos" lee varios libros de una foto de estantería y busca cada uno en Open Library. La lectura de lomos puede fallar: revisa siempre los resultados.

## Lectura local de fotos

La lectura de respaldo usa Tesseract.js 7.0.0, tesseract.js-core 7.0.0 (LSTM) y el modelo español `4.0.0_best_int` de `@tesseract.js-data/spa` 1.0.0. Los archivos `ocr-*` y `spa.traineddata.gz` se sirven con la app y solo se descargan si se necesita esta lectura. Licencias: [Tesseract](ocr-LICENSE.txt) y [modelo](ocr-data-LICENSE.txt). Solo se consulta el texto leído, no la imagen. Cuando el texto no basta para confirmar una obra, puedes escoger una línea para buscarla. La lectura local de lomos muestra el texto que pudo leer, no da por válidos libros dudosos.

## Leer el código de barras ISBN

1. Pulsa **Escanear código de barras** y permite que el navegador use la cámara. Para activarla desde el móvil, abre la app en el navegador en una página HTTPS.
2. Enfoca el código completo de la contraportada: las barras en vertical y dentro del marco, con buena luz. Se aceptan códigos EAN-13 con ISBN (978 o 979; no 979-0, que identifica partituras).
3. La cámara se cierra al leer el ISBN y Book-Lens busca la edición en Open Library o Google Books. Si no se confirma una edición, el ISBN queda en la caja de búsqueda para que puedas copiarlo.
4. Si no puedes usar la cámara, pulsa **Leer de una foto** y elige una imagen nítida del código. También puedes escribir el ISBN. El escáner no usa IA ni envía las imágenes: solo se consulta el ISBN leído.

El lector incluye solo la parte EAN-13 de [ZXing JS 0.21.3](https://github.com/zxing-js/library), con su [licencia](vendor/zxing-LICENSE.txt) y la de [su dependencia](vendor/ts-custom-error-LICENSE.txt). Se sirve con la app, sin CDN. Para regenerarlo, instala `@zxing/library@0.21.3`, `ts-custom-error@3.3.1` y `esbuild@0.28.2` en un directorio temporal, copia allí `vendor/zxing-entry.js` y ejecuta `npx esbuild zxing-entry.js --bundle --minify --format=iife --global-name=BookLensEAN13 --target=es2019 --legal-comments=inline --outfile=/ruta/al/repositorio/vendor/zxing-ean13.min.js`.

## Mi biblioteca

La biblioteca se guarda en el navegador donde usas Book-Lens. Guarda automáticamente los libros identificados por portada o por lomo, las ediciones confirmadas por ISBN (escaneado o escrito) y las búsquedas con una coincidencia clara de título. Una lectura por foto sin ficha de catálogo se indica como no verificada. Si la búsqueda manual es ambigua, abre la ficha correcta y pulsa **Es este libro** para guardarla; las demás coincidencias no se añaden. Puedes quitar libros, vaciar la biblioteca o descargar un CSV. No hay sincronización entre dispositivos.

## Acceso directo con el icono de Book-Lens

Abre la versión web en Chrome. En un ordenador, usa el icono de instalación de la barra de direcciones o el menú de Chrome para **Instalar Book-Lens**. En Android, abre el menú y elige **Instalar aplicación** o **Añadir a pantalla de inicio**. Los nombres exactos dependen del navegador y del dispositivo. En Safari de iPhone, la opción está en **Compartir > Añadir a pantalla de inicio**.

El acceso que crea el navegador usa el icono de la app. Si un acceso antiguo conserva otro icono, crea uno nuevo desde el navegador. No borres los datos del sitio: Mi biblioteca se guarda en ese navegador. Instalar Book-Lens no da acceso sin conexión a su catálogo.
