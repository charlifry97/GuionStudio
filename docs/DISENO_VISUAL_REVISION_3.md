# GuionStudio — revisión visual 3

## Dirección visual
- Estructura de estudio cinematográfico en grafito, carbón y verde petróleo.
- Acentos cobre discretos y superficies con relieve moderado.
- Área del editor con tratamiento editorial: papel marfil, borde fino y sombra suave.
- El papel conserva el mismo tono en los modos claro y oscuro para mantener legibilidad.

## Apariencia del sistema
La aplicación deja `Adw.StyleManager` en `Adw.ColorScheme.DEFAULT`, por lo que libadwaita sigue la preferencia claro/oscuro del escritorio. No se fuerza un tema fijo.

## Alcance y limitaciones
El editor actual sigue siendo un área de texto continua. El estilo aplicado simula una superficie de papel editorial; todavía no implementa paginación física real de hojas independientes ni salto visual entre páginas. Eso requiere rediseñar el componente de edición y medición de páginas, y no debe confundirse con un cambio CSS.

No se han cambiado formatos de proyecto ni la lógica de guardado, resaltado, sustitución o exportación en esta revisión.
