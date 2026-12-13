# icons.py
#
# Copyright 2026 Carlos
#
# SPDX-License-Identifier: GPL-3.0-or-later

"""Iconos propios incrustados.

Los iconos del tema (go-home-symbolic, sidebar-show-symbolic…) no existen en
todos los sistemas y se veían en blanco. Este se dibuja siempre igual.
"""

import base64
import os

from gi.repository import Gtk, GLib, Gdk, Gio

HOME_PNG_B64 = (
    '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'
)

# SVG con grosor de trazo de 1.5 (estándar de GNOME)
NEW_SVG_B64 = (
    'PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAy'
    'NCIgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiBmaWxsPSJub25lIiBzdHJva2U9ImN1cnJlbnRDb2xv'
    'ciIgc3Ryb2tlLXdpZHRoPSIxLjUiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVq'
    'b2luPSJyb3VuZCI+PHBhdGggZD0iTTE0IDJINmEyIDIgMCAwIDAtMiAydjE2YTIgMiAwIDAgMCAy'
    'IDJoMTJhMiAyIDAgMCAwIDItMlY4eiIvPjxwb2x5bGluZSBwb2ludHM9IjE0IDIgMTQgOCAyMCA4'
    'Ii8+PGxpbmUgeDE9IjEyIiB5MT0iMTgiIHgyPSIxMiIgeTI9IjEyIi8+PGxpbmUgeDE9IjkiIHkx'
    'PSIxNSIgeDI9IjE1IiB5Mj0iMTUiLz48L3N2Zz4='
)

# SVG con grosor de trazo de 1.5 (estándar de GNOME)
OPEN_SVG_B64 = (
    'PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAy'
    'NCIgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiBmaWxsPSJub25lIiBzdHJva2U9ImN1cnJlbnRDb2xv'
    'ciIgc3Ryb2tlLXdpZHRoPSIxLjUiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVq'
    'b2luPSJyb3VuZCI+PHBhdGggZD0iTTIyIDE5YTIgMiAwIDAgMS0yIDJINGEyIDIgMCAwIDEtMi0y'
    'VjVhMiAyIDAgMCAxIDItMmg1bDIgM2g4YTIgMiAwIDAgMSAyIDJ6Ii8+PGxpbmUgeDE9IjEyIiB5'
    'MT0iMTEiIHgyPSIxMiIgeTI9IjE3Ii8+PGxpbmUgeDE9IjkiIHkxPSIxNCIgeDI9IjE1IiB5Mj0i'
    'MTQiLz48L3N2Zz4='
)

# SVG con grosor de trazo de 1.5 (estándar de GNOME)
STORY_SVG_B64 = (
    'PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAy'
    'NCIgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiBmaWxsPSJub25lIiBzdHJva2U9ImN1cnJlbnRDb2xv'
    'ciIgc3Ryb2tlLXdpZHRoPSIxLjUiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVq'
    'b2luPSJyb3VuZCI+PHBhdGggZD0iTTIgM2g2YTQgNCAwIDAgMSA0IDR2MTRhMyAzIDAgMCAwLTMt'
    'M0gyeiIvPjxwYXRoIGQ9Ik0yMiAzaC02YTQgNCAwIDAgMC00IDR2MTRhMyAzIDAgMCAxIDMtM2g3'
    'eiIvPjwvc3ZnPg=='
)

# SVG con grosor de trazo de 1.5 (estándar de GNOME)
SHORTCUTS_SVG_B64 = (
    'PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAy'
    'NCIgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiBmaWxsPSJub25lIiBzdHJva2U9ImN1cnJlbnRDb2xv'
    'ciIgc3Ryb2tlLXdpZHRoPSIxLjUiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVq'
    'b2luPSJyb3VuZCI+PHJlY3QgeD0iMiIgeT0iNiIgd2lkdGg9IjIwIiBoZWlnaHQ9IjEyIiByeD0i'
    'MiIgcnk9IjIiLz48cGF0aCBkPSJNNiAxMGguMDFNMTAgMTBoLjAxTTE0IDEwaC4wMU0xOCAxMGgu'
    'MDFNOCAxNGg4Ii8+PC9zdmc+'
)


def home_icon_bytes():
    return base64.b64decode(HOME_PNG_B64)


def _make_image_from_b64(svg_b64, size):
    """Crea un Gtk.Image a partir de un SVG en base64."""
    data = base64.b64decode(svg_b64)
    texture = Gdk.Texture.new_from_bytes(GLib.Bytes.new(data))
    image = Gtk.Image.new_from_paintable(texture)
    image.set_pixel_size(size)
    image.set_halign(Gtk.Align.CENTER)
    image.set_valign(Gtk.Align.CENTER)
    image.set_hexpand(True)
    image.set_vexpand(True)
    return image


def card_icon(key, size=24):
    """Icono SVG base64 para las tarjetas de inicio. Siempre uniforme."""
    svgs = {
        'new': NEW_SVG_B64,
        'open': OPEN_SVG_B64,
        'story': STORY_SVG_B64,
        'shortcuts': SHORTCUTS_SVG_B64,
    }
    svg_b64 = svgs.get(key)
    if not svg_b64:
        return None
    try:
        return _make_image_from_b64(svg_b64, size)
    except Exception:
        return None


_CUSTOM_ICONS = {
    'paper-color-symbolic': '<path fill-rule="evenodd" d="M2.5 1h7l4 4v10h-11zM4 2.5v11h8v-8H8.8v-3z"/><path d="M8 6.5c1.2 1.5 2 2.6 2 3.6a2 2 0 0 1-4 0c0-1 .8-2.1 2-3.6z"/>',
    'system-search-symbolic': '<path fill-rule="evenodd" d="M6.5 1a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zm0 1.7a3.8 3.8 0 1 1 0 7.6 3.8 3.8 0 0 1 0-7.6z"/><path d="M10.4 11.6l1.2-1.2 3.6 3.6-1.2 1.2z"/>',
    'font-select-symbolic': '<rect x="1" y="2.5" width="9" height="2"/><rect x="4.5" y="2.5" width="2" height="11"/><rect x="11" y="8" width="4.5" height="1.6"/><rect x="12.45" y="6.55" width="1.6" height="4.5"/>',
    'display-brightness-symbolic': '<circle cx="8" cy="8" r="3.2"/><rect x="7.25" y="0.6" width="1.5" height="3" rx="0.75" transform="rotate(0 8 8)"/><rect x="7.25" y="0.6" width="1.5" height="3" rx="0.75" transform="rotate(45 8 8)"/><rect x="7.25" y="0.6" width="1.5" height="3" rx="0.75" transform="rotate(90 8 8)"/><rect x="7.25" y="0.6" width="1.5" height="3" rx="0.75" transform="rotate(135 8 8)"/><rect x="7.25" y="0.6" width="1.5" height="3" rx="0.75" transform="rotate(180 8 8)"/><rect x="7.25" y="0.6" width="1.5" height="3" rx="0.75" transform="rotate(225 8 8)"/><rect x="7.25" y="0.6" width="1.5" height="3" rx="0.75" transform="rotate(270 8 8)"/><rect x="7.25" y="0.6" width="1.5" height="3" rx="0.75" transform="rotate(315 8 8)"/>',
    'sidebar-show-symbolic': '<path fill-rule="evenodd" d="M1 2.5h14v11H1zm1.5 1.5v8h11V4z"/><rect x="4.6" y="4" width="1.5" height="8"/>',
    'open-menu-symbolic': '<circle cx="8" cy="3" r="1.5"/><circle cx="8" cy="8" r="1.5"/><circle cx="8" cy="13" r="1.5"/>',
    'document-save-symbolic': '<rect x="7.2" y="1.5" width="1.6" height="6.5"/><path d="M4 7h8l-4 4.5z"/><path d="M2 10h1.6v3.4h8.8V10H14v5H2z"/>',
    'document-new-symbolic': '<rect x="7.2" y="2" width="1.6" height="12"/><rect x="2" y="7.2" width="12" height="1.6"/>',
    'emblem-ok-symbolic': '<path d="M6.2 11.6L2.4 7.8l1.4-1.4 2.4 2.4 6-6 1.4 1.4z"/>',
    'document-export-symbolic': '<rect x="7.2" y="5" width="1.6" height="6.5"/><path d="M4 6h8L8 1.5z"/><path d="M2 10h1.6v3.4h8.8V10H14v5H2z"/>',
}


def _custom_icon(icon_name, size):
    """Icono simbólico propio: mismo estilo y tamaño en toda la cabecera.

    Se guarda como archivo «-symbolic.svg» para que GTK lo coloree con el
    color de texto del tema, igual que los iconos del sistema.
    """
    shapes = _CUSTOM_ICONS.get(icon_name)
    if shapes is None:
        return None
    try:
        directory = os.path.join(GLib.get_user_cache_dir(), 'guionstudio', 'icons')
        os.makedirs(directory, exist_ok=True)
        path = os.path.join(directory, 'gs-' + icon_name + '.svg')
        svg = ('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" '
               'viewBox="0 0 16 16"><g fill="#2e3436">' + shapes + '</g></svg>')
        if not os.path.exists(path) or open(path, encoding='utf-8').read() != svg:
            with open(path, 'w', encoding='utf-8') as handle:
                handle.write(svg)
        image = Gtk.Image.new_from_gicon(Gio.FileIcon.new(Gio.File.new_for_path(path)))
        image.set_pixel_size(size)
        image.set_halign(Gtk.Align.CENTER)
        image.set_valign(Gtk.Align.CENTER)
        image.set_hexpand(True)
        image.set_vexpand(True)
        return image
    except Exception:
        return None


def icon_widget(icon_name, fallback, size=16):
    """Devuelve un icono GTK del tema o un glifo de respaldo."""
    custom = _custom_icon(icon_name, size)
    if custom is not None:
        return custom
    display = Gdk.Display.get_default()
    if display is not None:
        theme = Gtk.IconTheme.get_for_display(display)
        if theme.has_icon(icon_name):
            image = Gtk.Image.new_from_icon_name(icon_name)
            image.set_pixel_size(size)
            image.set_halign(Gtk.Align.CENTER)
            image.set_valign(Gtk.Align.CENTER)
            image.set_hexpand(True)
            image.set_vexpand(True)
            return image

    label = Gtk.Label(label=fallback)
    label.set_halign(Gtk.Align.CENTER)
    label.set_valign(Gtk.Align.CENTER)
    label.set_hexpand(True)
    label.set_vexpand(True)
    label.add_css_class('icon-fallback')
    return label
