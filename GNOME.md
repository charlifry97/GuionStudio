# Ejecutar GuionStudio como app nativa de GNOME

El proyecto ahora incluye una integración nativa con **GNOME (GTK4 + Libadwaita + WebKitGTK 6.0)** mediante **Meson**, manteniendo intacta la versión web.

## 1. Requisitos en tu Linux

Instala **Node.js 20.19+**, **Meson**, **Python 3** y los enlaces de **GTK4 / Libadwaita / WebKitGTK 6.0**:

- **Ubuntu / Debian (24.04+):**
  ```bash
  sudo apt install meson ninja-build python3-gi gir1.2-gtk-4.0 gir1.2-adw-1 gir1.2-webkit-6.0 nodejs npm
  ```
- **Fedora:**
  ```bash
  sudo dnf install meson ninja-build python3-gobject gtk4 libadwaita webkitgtk6.0 nodejs npm
  ```
- **Arch Linux:**
  ```bash
  sudo pacman -S meson ninja python-gobject gtk4 libadwaita webkitgtk-6.0 nodejs npm
  ```

## 2. Abrir y ejecutar con GNOME Builder

1. En **GNOME Builder**, abre esta carpeta del proyecto.
2. Builder detectará automáticamente **`meson.build`**.
3. Pulsa **Ejecutar (Run)**. Builder compilará la app con Vite, instalará los archivos y abrirá **GuionStudio** en una ventana nativa de GNOME.

## 3. Ejecutar rápido desde terminal (sin Builder)

```bash
chmod +x run-gnome.sh
./run-gnome.sh
```

Para forzar una recompilación tras cambiar código:

```bash
./run-gnome.sh --rebuild
```

> Los proyectos recientes, atajos, idioma, diccionario personal y preferencias se guardan de forma persistente en `~/.local/share/guionstudio/webdata`. Al guardar o exportar archivos se abre el diálogo nativo de GNOME.
