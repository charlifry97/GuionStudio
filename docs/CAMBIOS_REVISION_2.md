# GuionStudio — segunda revisión de escritura y recuperación

## Resaltadores y edición filtrada
- Se mantiene el filtrado por categoría mediante etiquetas invisibles, sin eliminar ni reconstruir el texto original.
- Copiar y cortar en modo filtrado extrae únicamente las intersecciones resaltadas de la selección; si hay varios fragmentos, se separan por saltos de línea para no fusionar palabras.
- Cortar y borrar se agrupan como una sola acción de edición y solo afectan a los rangos resaltados seleccionados.
- Se corrigen los límites de retroceso y borrado al principio y al final del documento.
- Durante el filtro se desactiva la edición nativa (sin perder selección ni navegación) y se mantiene visible el cursor. Copiar, cortar, borrar y pegar usan rutas controladas.
- Pegar se lee del portapapeles de forma asíncrona y queda restringido a una posición interior o a una selección contenida en un único rango resaltado, evitando insertar en los límites del texto oculto.

## Sustituciones con conservación de formato
- Se incorpora `replace_range_preserving_highlights`.
- Reemplazar selección, reemplazar todos y aplicar sugerencias ortográficas utilizan el mismo mecanismo.
- Cuando toda la coincidencia pertenece a una categoría de resaltado, el texto sustituto hereda esa categoría y su color.
- Cuando una coincidencia cruza límites de resaltado, no se propaga un color ambiguo.
- Las sustituciones se agrupan como acciones de usuario de GTK para mejorar Deshacer/Rehacer.
- El formato estructural del guion sigue recalculándose a partir del texto después de la edición.

## Recuperación de sesiones
- Cada pestaña utiliza un archivo de recuperación estable e independiente del archivo principal.
- El autoguardado se ejecuta tras 2 segundos de inactividad y escribe de forma atómica en la carpeta de datos de GuionStudio.
- La copia de recuperación incluye guion, apartados de historia, metadatos y rangos/categorías de resaltado.
- El autoguardado ya no marca el proyecto como guardado ni sobrescribe el archivo principal.
- Al iniciar, GuionStudio busca sesiones recuperables y ofrece recuperarlas o descartarlas individualmente.
- Recuperar una sesión conserva su archivo de respaldo hasta que el usuario guarda el proyecto.
- Guardar correctamente o descartar explícitamente una sesión elimina su respaldo y cancela el temporizador pendiente.

## Verificación
- `python -m compileall -q src tests`: correcto.
- `python -m unittest tests.test_logic -q`: 22 pruebas correctas.
- La suite de interfaz existente no se considera validada en este entorno: su GTK simulado no implementa `TextBuffer.props.can_undo` y produce errores antes de ejecutar las pruebas del editor. Se requiere una prueba adicional en una sesión real de GTK 4/libadwaita.
