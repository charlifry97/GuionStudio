## 2.1.18 — Menú contextual basado en rangos ortográficos

- El clic derecho consulta la etiqueta `spelling-error` aplicada por el escaneo, en lugar de repetir la consulta al diccionario.
- La palabra se recupera expandiendo el tramo contiguo etiquetado; no se buscan errores cercanos si el clic cae sobre un espacio.
- Se añaden pruebas para verificar que el menú usa la etiqueta existente, funciona en ocurrencias separadas y no vuelve a consultar el diccionario.

## 2.1.15 — Menú ortográfico y composición española en Historia

- La localización del menú contextual ya no depende de que el iterador de GTK caiga exactamente dentro del rango de la etiqueta roja; valida la palabra bajo el puntero contra el diccionario.
- Se conserva la comprobación de palabra para no abrir el menú al pulsar espacios o palabras correctas.
- Se incorpora al área Historia el mismo atajo de composición que existe en el editor del guion: `a'` → `á`, `e'` → `é`, `i'` → `í`, `o'` → `ó`, `u'` → `ú`; con mayúsculas y `n'` / `N'` → `ñ` / `Ñ`.
- Se añaden pruebas de regresión para nombres propios en mayúsculas y composición de caracteres en Historia.

## 2.1.13 — Menú ortográfico sin bloqueo del editor

- La apertura del menú contextual se difiere al ciclo principal después de completar el evento de ratón.
- Se reutiliza un único Gtk.Popover y se evita desparentar un popover todavía visible.
- Se intenta la localización alternativa cuando get_iter_at_position devuelve que el punto no contiene texto.
- Se registran excepciones del controlador y de la construcción del menú para facilitar diagnósticos.

## 2.1.12 — Corrección del clic derecho ortográfico

- Conversión de coordenadas mediante `window_to_buffer_coords()` según la API GTK 4.
- Detección del carácter bajo el puntero con `get_iter_at_position()`, evitando perder clics en el borde final de una palabra.
- Pruebas de regresión para el clic derecho y el mapeo de coordenadas.

## 2.1.11 — Corrección de coordenadas del menú ortográfico (histórico)
- El clic derecho localiza la palabra usando el rectángulo visible del búfer y su transformación al widget GTK 4.
- La conversión contempla el desplazamiento y los márgenes del editor.
- Se añade una prueba de regresión para el menú de sugerencias en una vista desplazada.

## 2.1.10 — Corrección del registro D-Bus en Flatpak

- Añadida la autorización `--own-name=io.github.charlifry97.GuionStudio` a los manifiestos Flatpak principal y Flathub.
- La aplicación puede registrar su nombre D-Bus, necesario para la activación de escritorio (`DBusActivatable=true`) y la integración de acciones GTK.
- Sin cambios en los documentos ni en los datos de usuario.

## 2.1.9 — Sistema visual glassmorphism para tarjetas emergentes

- Unifica el aspecto de los popovers y menús emergentes con superficies translúcidas en capas, bordes finos, reflejos interiores y sombras suaves.
- Rediseña la tarjeta de corrección ortográfica con jerarquía tipográfica, sugerencias más legibles y acciones secundarias discretas.
- Aplica la misma transición de entrada a los popovers creados por la aplicación.

## 2.1.8 — Corrección ortográfica en Historia y gestión de diccionarios

- El corrector ortográfico también funciona en las fichas Argumento, Sinopsis, Storyline y Logline.
- El clic derecho sobre una palabra subrayada ofrece sugerencias y permite añadirla al diccionario personal.
- El menú principal incorpora «Diccionario e idiomas…» para instalar, descargar y activar idiomas.
- Se pueden descargar diccionarios Hunspell adicionales de LibreOffice: inglés (EE. UU. y Reino Unido), francés, alemán, italiano, portugués (Brasil y Portugal), neerlandés, catalán y ruso.
- Los diccionarios descargados se guardan en el perfil del usuario; no se incluyen dentro del proyecto ni se modifican automáticamente los textos.
- Flatpak solicita acceso de red para descargar los archivos de diccionario.

## Mejoras de la versión 2.1.6

- Al quitar un proyecto de la lista de recientes aparece una notificación con la acción «Deshacer» durante 15 segundos.
- Deshacer restaura el proyecto en su posición anterior y recupera su selección si estaba seleccionado.
- La eliminación automática de rutas inexistentes no muestra una opción de deshacer.

# GuionStudio

Editor de guiones audiovisuales construido con Python, GTK 4 y Libadwaita.

## Correcciones de la versión 2.1.5

- Se elimina el selector CSS `:has()`, no admitido por GTK. La tarjeta del proyecto seleccionado recibe ahora la clase `selected` desde Python, conservando el resaltado visual sin pseudoclases incompatibles.

## Correcciones de la versión 2.1.4

- Se elimina una regla CSS descendiente que provocaba el aviso `Unknown pseudoclass` en GTK al cargar el tema. Se conserva el efecto hover de la tarjeta principal y el estilo base del icono.

## Novedades de la versión 2.1.2

**Proyectos recientes y exportación**
- Selecciona un proyecto reciente para mostrar las acciones **Abrir**, **Exportar completo** y **Exportar una parte**.
- La exportación parcial permite elegir entre **Sinopsis**, **Argumento**, **Guion**, **Logline** y **Storyline**.
- Cada parte se puede exportar en Word (`.docx`), PDF (`.pdf`), texto (`.txt`), HTML (`.html`), RTF (`.rtf`) o Fountain (`.fountain`).
- La exportación completa crea una carpeta con los documentos disponibles, la copia editable del proyecto y un archivo `metadata.json`. Si el proyecto está abierto con cambios sin guardar, se utiliza el contenido actual del editor.

**Página de inicio**
- Se elimina el bloque independiente «Herramientas rápidas» para simplificar la portada. Se mantienen las acciones contextuales dentro de cada proyecto reciente.

**Interfaz**
- Se añade una capa ambiental SVG con desenfoque gaussiano interno detrás de la interfaz translúcida.
- Se refinan las tarjetas, la selección de proyectos recientes y los botones de acciones.
- Las hojas de escritura pasan a un tono marfil con borde físico sutil; la ficha de Historia mantiene la misma superficie de lectura.

Nota técnica: el desenfoque ambiental es una capa gráfica difuminada integrada en la aplicación. No es un desenfoque dinámico de los píxeles del escritorio situado detrás de la ventana; GTK/Wayland no ofrece una API portable para solicitar ese efecto a todos los compositores.

## Novedades 1.0

- Reordenación de actos, secuencias y escenas desde el panel lateral mediante las flechas de cada elemento.
- Cada movimiento desplaza el bloque completo: el acto con sus secuencias y escenas, la secuencia con sus escenas o la escena con todo su contenido hasta el siguiente encabezado estructural.
- Icono de aplicación actualizado y registrado para GNOME/Linux.

## Requisitos de compilación en Ubuntu

Instala las herramientas y bibliotecas de desarrollo: GTK 4, Libadwaita, PyGObject, Meson, Ninja y los componentes de compilación de GResource.

La compilación sigue el flujo Meson habitual:

```bash
meson setup build
meson compile -C build
sudo meson install -C build
```

Para probar sin instalar en el sistema, usa un prefijo local:

```bash
meson setup build --prefix="$HOME/.local"
meson compile -C build
meson install -C build
```

El manifiesto Flatpak incluido está preparado para una compilación local desde el directorio del proyecto. Para distribuirlo públicamente todavía será necesario publicar el código en un repositorio remoto y definir una fuente versionada.


## Mejoras de la versión 1.0

- Normalización automática a mayúsculas de encabezados de acto, secuencia y escena, así como de rótulos de personajes y transiciones reconocidos por el editor.
- Conservación de mayúsculas y minúsculas normales en acción, diálogo y acotaciones.
- Nueva pestaña **Escaleta** en el panel lateral: reúne las escenas en orden, muestra una breve sinopsis inicial y permite saltar a cada escena.
- Contadores en vivo de palabras, páginas estimadas, párrafos, líneas y caracteres.
- Iconografía simbólica coherente para estructura, escaleta, personajes y locaciones.
- Datos de versión y autor actualizados: **1.0 — Carlos A. Rguez Padrón**.


## Novedades de la versión 1.1

- Fichas independientes para **Argumento**, **Sinopsis**, **Storyline** y **Logline**, guardadas dentro del proyecto `.guion`.
- Resaltado de selecciones de texto por categorías y colores configurables manualmente mediante códigos hexadecimales (por ejemplo `#F4D35E`).
- Filtro de lectura para mostrar solo el texto asociado a una categoría; el resto se oculta temporalmente sin borrarse.
- Persistencia de categorías y fragmentos resaltados al guardar y volver a abrir proyectos `.guion`.
- Menú de **Atajos de teclado** para consultar, modificar, quitar y restaurar combinaciones. Los cambios se guardan en la configuración del usuario.
- Atajos iniciales de resaltado: `Ctrl+Alt+H` aplica el resaltado activo; `Ctrl+Alt+1…4` filtra las primeras cuatro categorías; `Ctrl+Alt+0` vuelve a mostrar todo.

Las categorías iniciales son Investigación, Revisar, Personaje y Tema. Se pueden renombrar, cambiar de color o ampliar desde el botón de configuración del resaltador.


## Novedades de la versión 1.2

- Interfaz renovada con iconos, emojis y acceso directo a las herramientas narrativas.
- Sección de desarrollo de historia accesible desde la barra superior: argumento, sinopsis, storyline y logline.
- Los resaltados usan fondos con un 50 % de opacidad para conservar la legibilidad del texto.
- El panel de autocompletado utiliza una superficie translúcida para no ocultar por completo el contenido del guion.


## Novedades de la versión 1.3.1

- Nueva pantalla de inicio con identidad visual propia: paleta azul profundo, violeta y acento dorado, jerarquía tipográfica y tarjetas de herramientas.
- Accesos directos para crear un guion, abrir un proyecto, entrar al desarrollo narrativo y consultar los atajos.
- Lista de hasta ocho proyectos recientes, persistente entre sesiones y con apertura directa.
- Acceso a Inicio desde la barra superior y el menú de la aplicación.
- La pantalla de inicio permanece disponible como pestaña, sin interferir con los documentos abiertos.


## Novedades de la versión 1.4.0

**Inicio y navegación**
- La pantalla de inicio ocupa todo el espacio, usa emojis en sus tarjetas, y su pestaña queda fija (no se puede cerrar por error). Tiene su propia zona de avisos y lista de recientes con botón para quitar entradas.
- Selector **🎬 Guion | 📝 Historia** en la barra superior (Ctrl+Mayús+G / Ctrl+Mayús+H) y **Alt+Inicio** para volver al inicio.
- Las acciones que no aplican (guardar en Inicio, formato en la Historia…) se desactivan en vez de no hacer nada.

**Historia como espacio de trabajo**
- Argumento, sinopsis, storyline y logline ya no son una ventana modal: son un espacio de trabajo con panel lateral, área amplia de escritura, contadores y deshacer independiente por ficha. Se guarda dentro del `.guion`.

**Panel lateral con emojis**
- 🎭 Actos · 🎞️ Secuencias · 🎬 Escenas · 👤 Personajes · 📍 Locaciones; pestañas 🗂️ Estructura, 📋 Escaleta, 👥 Personajes y 📍 Locaciones, con contadores.
- Las flechas de mover se desactivan en los extremos; clic en un personaje/locación salta a la siguiente aparición.

**Fiabilidad**
- Guardado atómico, confirmación al cerrar pestañas o salir con cambios, sin duplicar proyectos abiertos, y los `.txt`/`.fountain` abiertos nunca se sobrescriben con formato de proyecto.
- Correcciones del editor (Tab/Mayús+Tab, Enter con autocompletado, resaltados, rendimiento): ver `docs/CAMBIOS.md`.

## Pruebas

```bash
python3 -m unittest discover -s tests -t .
```
Incluye pruebas de lógica y de interfaz sobre un GTK simulado (`tests/gtk_fake.py`); no sustituyen a una prueba manual en el escritorio.


## Novedades de la versión 1.4.1

- **Título del proyecto**: campo editable en el centro de la barra superior (F2). Se guarda en el `.guion`, aparece en la pestaña y en la ventana, y se propone como nombre de archivo y como título al exportar.
- **Historia → Word**: botón «📄 Guardar en Word…» en el espacio de la historia (o `Ctrl+Mayús+E`, o el menú) que genera un `.docx` con el título del proyecto y las fichas que tengan contenido. No requiere instalar nada adicional.
- Los botones de la cabecera (panel lateral 📑, inicio 🏠, nuevo ➕, guardar 💾) y la pestaña de Inicio ya no dependen del tema de iconos del sistema.


## Correcciones de compatibilidad GTK 4 / Wayland

- Copiar fragmentos del filtro de resaltado usa `Gdk.Clipboard.set()`, compatible con GTK 4; se elimina la llamada obsoleta/no disponible `set_text()`.
- Se retiró `max-width` del CSS, que GTK no admite. El ancho del campo de título se limita mediante `set_max_width_chars(36)`.


## Revisión ortográfica (1.4.3)

El corrector admite español de España (`es_ES`) y México (`es_MX`). El paquete
Flatpak incorpora el motor Hunspell en Python puro (**Spylls**) y ambos
conjuntos de diccionarios de LibreOffice. Así no depende de que Ubuntu tenga
instalados `libenchant`, un proveedor Hunspell o paquetes de idioma en el
sistema anfitrión. Si PyEnchant/Enchant está disponible en otro entorno, se
puede utilizar como backend alternativo.

Desde **Herramientas → Revisión ortográfica** se puede elegir la variante y
pulsar **Instalar componentes**. Esto copia los archivos de diccionario que ya
incluye la aplicación al perfil del usuario (`~/.local/share/guionstudio/`);
no ejecuta `apt`, no requiere permisos de administrador y no descarga archivos
al abrir el programa. Las palabras dudosas se subrayan y el clic derecho ofrece
sugerencias. El texto nunca se corrige automáticamente.

La instalación Flatpak de desarrollo requiere Flatpak, Flatpak Builder y el
runtime/SDK GNOME 50. En Ubuntu, instala las herramientas con:

```bash
sudo apt install flatpak flatpak-builder
```

Después ejecuta el instalador incluido:

```bash
./install.sh
```

El script instala el runtime/SDK GNOME 50 desde Flathub si hace falta y compila
GuionStudio localmente. La primera compilación necesita conexión a Internet;
la aplicación instalada no necesita conexión para utilizar los diccionarios.

## Pruebas y límites de validación

```bash
python3 -m unittest discover -s tests -t .
python3 -m py_compile src/guionstudio/*.py
```

Las pruebas automatizadas se ejecutan sobre un GTK simulado y verifican lógica,
selección de idioma, copia de diccionarios y composición de vocales/ñ mediante
apóstrofo. No sustituyen a una compilación con `flatpak-builder` ni a una prueba
visual en un escritorio GNOME real.



### Menú contextual de corrección ortográfica
Cuando el corrector subraya una palabra como posible error, haz **clic derecho sobre cualquier carácter de esa palabra**. No necesitas seleccionarla ni hacer doble clic. El menú muestra las alternativas del diccionario y destaca la recomendación principal. También permite añadir la palabra al diccionario personal o ignorarla por ahora.

### Diccionario personal
Las palabras añadidas se guardan por separado para español de España y español de México, dentro del directorio de datos del usuario (`guionstudio/dictionaries/personal-es_ES.json` o `personal-es_MX.json`). La preferencia persiste entre documentos y sesiones.


## Versión 2.1.7 — Motion design y glassmorphism

- Transiciones de cambio de espacio con deslizamiento ease-out y fundido de destino.
- Entrada escalonada (stagger) de elementos de Estructura y Escaleta.
- Elevación/anticipación sutil al pasar el cursor por filas estructurales.
- Superficies de cristal con capas, bordes y reflejos discretos en paneles y popovers.
- Confirmación visual temporal en el botón de guardado tras guardar o exportar.
- Respeto del ajuste del sistema para reducir animaciones mediante Adw.TimedAnimation.
