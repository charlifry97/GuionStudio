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
from gi.repository import Gtk, GLib, Gdk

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


def icon_widget(icon_name, fallback, size=16):
    """Devuelve un icono GTK del tema o un glifo de respaldo."""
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
