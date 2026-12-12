# GuionStudio 1.4.3 — integración del corrector

- Se incorpora Spylls como motor Hunspell en Python puro para que el corrector pueda funcionar dentro del sandbox Flatpak sin depender de bibliotecas instaladas en el sistema anfitrión.
- El manifiesto Flatpak descarga Spylls 0.1.7 desde PyPI con SHA-256 fijado y copia los diccionarios `es_ES` y `es_MX` desde una revisión fijada de LibreOffice/dictionaries.
- PyEnchant/Enchant se conserva como backend opcional cuando está disponible; Spylls proporciona la ruta empaquetada y reproducible para Flatpak.
- El diálogo de revisión ortográfica incluye «Instalar componentes», que copia los pares `.aff`/`.dic` incluidos en la aplicación a `XDG_DATA_HOME/guionstudio/dictionaries`.
- El corrector no ejecuta `apt`, no solicita privilegios de administrador y no descarga diccionarios durante el uso.
- Se añade cobertura automatizada para carga del backend, cambio de idioma, instalación de diccionarios y composición de vocales/ñ con apóstrofo.
- La versión de proyecto y metadatos se actualiza a 1.4.3.

## Validación realizada

- `py_compile` sobre los módulos Python modificados: correcto.
- `unittest discover`: 115 pruebas, todas correctas.
- Manifiestos Flatpak: JSON válido.
- No se pudo ejecutar `flatpak-builder`, Meson ni GNOME/GTK real en este entorno porque esas herramientas no están instaladas. Por tanto, falta validar la compilación real del paquete y la interfaz en Ubuntu antes de considerar cerrada la distribución.
