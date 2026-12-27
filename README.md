# GuionStudio

Editor de guiones audiovisuales: escaleta, desarrollo de historia, resaltadores, corrector ortográfico multilingüe y exportación (DOCX, PDF, HTML, RTF, TXT, Fountain).

## Desarrollo

```bash
npm install
npm run dev      # servidor web en http://localhost:3000
npm run lint     # comprobación de tipos
```

## App nativa de GNOME

```bash
./run-gnome.sh            # usa dist/ si existe
./run-gnome.sh --rebuild  # recompila antes de abrir
```

Detalles y requisitos en [GNOME.md](GNOME.md).

## Paquete .deb

```bash
./crear-deb.sh
```

La versión se toma de `meson.build`.
