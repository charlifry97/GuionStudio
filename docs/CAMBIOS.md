# Cambios incorporados en GuionStudio

## Persistencia y proyecto
- Guardado automático tras una pausa breve de edición. Los proyectos ya guardados se actualizan de forma atómica; los proyectos nuevos generan una copia de recuperación local.
- Se conservan los apartados de historia y los rangos/categorías de resaltado en el archivo `.guion`.
- Se incorporan metadatos del proyecto: guionista, versión, fecha, productora y tipo de metraje.

## Guion y edición
- Reconocimiento ampliado de actos, bloques secuenciales y encabezados de escena, incluso sin prefijos Markdown.
- El exportador DOCX de guion usa página carta, Courier New de 12 puntos y sangrías de guion.
- En el filtro de resaltado se puede seleccionar y copiar solo los fragmentos resaltados. Cortar y borrar actúan únicamente sobre los rangos resaltados; pegar queda restringido a una selección contenida en un rango resaltado.
- Se incorpora buscar y reemplazar (siguiente, selección y todos).
- Se incorpora revisión ortográfica en español mediante PyEnchant.

## Exportación
- La exportación completa crea carpetas separadas para guion, argumento, sinopsis, storyline, logline y escaleta.
- Los archivos se nombran como `TIPO_NOMBREPROYECTO.ext`.
- Se genera `metadata.json` con los metadatos del proyecto y el inventario de archivos exportados.
- Los DOCX incluyen los metadatos como propiedades y subtítulo.

## Interfaz
- Se aplican controles con relieve y estados de presión (skeuomorphism moderado).
- Se permite que los paneles laterales se contraigan y se reduce el ancho mínimo del título para mejorar la adaptación a ventanas estrechas.

## Requisito de revisión ortográfica
La revisión ortográfica utiliza `PyEnchant` y un diccionario español. Si no están disponibles en el entorno, la opción informa de la dependencia faltante; no se instala silenciosamente ningún paquete del sistema.


## Correcciones de compatibilidad GTK 4 / Wayland

- Se corrigió la copia de fragmentos filtrados: `Gdk.Clipboard.set()` reemplaza a la llamada inexistente `set_text()` en GTK 4.
- Se eliminó `max-width` del CSS GTK, propiedad no admitida por el parser de GTK.
- El campo de título limita su anchura mediante `set_max_width_chars(36)`, API del widget, para conservar la adaptabilidad de la cabecera.
- Se actualizó el GTK simulado de pruebas para reconocer la propiedad de anchura máxima del campo Entry.


## Revisión ortográfica (mejora sobre 1.4.1)

- Sustituida la comprobación aislada con el diccionario genérico `es` por un corrector integrado en el editor.
- Detección de diccionarios españoles disponibles mediante PyEnchant.
- Selección persistente entre `es_ES` y `es_MX`, siempre que la variante esté instalada.
- Subrayado de posibles errores tras una pausa breve de escritura, sin modificar el texto.
- Menú contextual con sugerencias al hacer clic derecho sobre una palabra marcada.
- Mensajes diferenciados para la ausencia de PyEnchant y de diccionarios españoles.


## Integración del corrector ortográfico (1.4.3)
- El paquete Flatpak incluye Spylls como motor Hunspell de Python puro y los diccionarios de LibreOffice `es_ES` y `es_MX`.
- PyEnchant/Enchant queda como backend alternativo cuando el entorno ya lo proporciona; el funcionamiento Flatpak no depende de `apt` ni de bibliotecas nativas del anfitrión.
- El diálogo de idiomas incorpora «Instalar componentes», que copia los diccionarios incluidos a `XDG_DATA_HOME/guionstudio/dictionaries`.
- Se añadieron pruebas de carga del motor, cambio de variante, copia de diccionarios y composición de tildes/ñ mediante apóstrofo.


## Menú contextual ortográfico (1.4.8)
- El menú de corrección se abre con clic derecho sobre cualquier carácter de una palabra marcada como error; ya no exige seleccionar la palabra ni hacer doble clic.
- Se convierten las coordenadas del gesto a coordenadas del búfer antes de localizar la palabra, para que el menú funcione con el desplazamiento y los márgenes del editor.
- La primera sugerencia sigue destacada como recomendación principal y se conservan las opciones de añadir al diccionario personal e ignorar por ahora.
- Se elimina la apertura automática del menú al seleccionar texto.
- Se añadieron pruebas para clic derecho sin selección, coordenadas transformadas y palabras correctas.


## Corrección de sugerencias ortográficas (1.4.5)
- Se normalizan las sugerencias de todos los backends a una lista, ya que Spylls puede devolver un generador.
- Se añade una prueba que reproduce el tipo de resultado que provocaba el error al abrir el menú.


## Corrección de etiquetas de resaltado al sustituir texto (1.4.6)
- La sustitución de una palabra ya no intenta retirar etiquetas GTK de categorías que todavía no tienen una etiqueta creada.
- Se consultan las etiquetas existentes y se opera con los objetos GTK, evitando los avisos `Unknown tag 'highlight_…'`.
- Se añade una prueba de regresión para sustituir texto cuando hay categorías de resaltado sin uso.


## 1.4.7
- Añadida la acción «Añadir al diccionario» al menú de sugerencias ortográficas.
- Las palabras añadidas se guardan en un diccionario personal persistente, separado por idioma (es_ES / es_MX).
- El corrector deja de subrayar esas palabras en documentos futuros y en nuevas sesiones.

## Limpieza de distribución (1.4.8)
- Se excluyen cachés y resultados de compilación, repositorios Git anidados, bytecode Python, repositorios Flatpak exportados y archivos temporales/editoriales que no intervienen en la compilación.
- Se conserva un único manifiesto Flatpak en la raíz y los recursos fuente requeridos por Meson.


## Interfaz translúcida y animada (minimalismo)

- Cabecera, barra de pestañas, barras de herramientas, paneles laterales, tarjetas de inicio y menús emergentes usan superficies translúcidas (nivel suave, ~3.5/10) sobre una capa ambiental muy tenue. Las hojas de escritura (guion e historia) siguen totalmente opacas.
- GTK 4 no ofrece `backdrop-filter`: el efecto «cristal esmerilado» se logra con translucidez sobre la capa ambiental, sin desenfoque real del fondo del escritorio.
- Tema claro/oscuro automático según el sistema (colores con nombre de libadwaita).
- Nuevo módulo `src/motion.py` (Adw.TimedAnimation, ease-out-cubic, 180–260 ms): el panel lateral se desliza al mostrarse u ocultarse, Guion↔Historia cambia con un deslizamiento opaco, la portada entra de forma escalonada la primera vez, y el título y las secciones se funden suavemente.
- Se respeta el ajuste del sistema «reducir animaciones».


## Versión 2.1.0 — proyectos recientes y refinamiento visual

- Los proyectos recientes admiten selección explícita y muestran acciones para abrir, exportar completo o exportar una parte.
- Nuevo servicio de exportación independiente de las pestañas abiertas, con formatos DOCX, PDF, TXT, HTML, RTF y Fountain.
- El paquete completo preserva la copia editable `.guion`, exporta las secciones con contenido y añade metadatos.
- La exportación desde un documento abierto utiliza su estado actual, aunque tenga cambios sin guardar.
- Fondo SVG con desenfoque gaussiano interno; se refinan las superficies acristaladas y el papel marfil. El efecto no equivale al desenfoque real del escritorio del compositor.
- Se corrige la eliminación de etiquetas de resaltado que aún no se habían creado.


## Versión 2.1.2 — portada simplificada

- Se elimina de la página de inicio el bloque «Herramientas rápidas».
- Se mantienen el encabezado, las acciones principales, los proyectos recientes y sus acciones contextuales.
