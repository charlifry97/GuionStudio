# GuionStudio — revisión visual 4

## Dirección visual
Interfaz minimalista: controles planos, jerarquía tipográfica clara y reducción de elementos decorativos. Se conserva la identidad de estudio cinematográfico y el papel marfil del editor.

## Cambios
- Botones sin biseles, sombras ni relieve; estados hover/activo discretos.
- Tarjetas con fondo sobrio, borde fino y sin sombra.
- Bordes y radios reducidos.
- Sombra del papel reducida para mantener separación sin efecto volumétrico.
- Iconos simbólicos del tema GTK en los controles principales y tarjetas de inicio.
- Eliminación de emojis en los controles principales y etiquetas del menú.

## Validación
- `python -m compileall -q src`: correcto.
- `python -m unittest tests.test_logic tests.test_outline_movement -q`: 30 pruebas correctas.
- No se ha validado visualmente en una sesión GTK real en este entorno.

## Corrección de iconos — revisión 4.1
- Se comprueba la disponibilidad de cada icono simbólico en el tema GTK activo antes de mostrarlo.
- Si el tema no incluye un icono (por ejemplo, `sidebar-show-symbolic`), el botón muestra un glifo de respaldo en lugar de quedar vacío.
- Aplicado a navegación lateral, inicio, menú, guardar, nuevo documento y controles para mover elementos de la estructura.
- No se modificó la lógica de las acciones asociadas a los botones.
