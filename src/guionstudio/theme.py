# theme.py
#
# Copyright 2026 Carlos
#
# SPDX-License-Identifier: GPL-3.0-or-later
"""Aspecto visual: cristal translucido, manchas ambientales y zoom al pasar el cursor."""

import base64
import json
import os
from string import Template

# ------------------------- AJUSTES DE DISENO GLOBAL -------------------------

DEFAULT_LEVEL = 75
MIN_OPACITY = 0.18
POPOVER_MIN_OPACITY = 0.70

WINDOW_OPACITY = 0.58
BAR_OPACITY = 0.52
TOOLBAR_OPACITY = 0.50
SIDEBAR_OPACITY = 0.46
CARD_OPACITY = 0.50
HERO_OPACITY = 0.80
POPOVER_OPACITY = 0.84

TINT_COLOR = '#6e6e6e'
TINT_AMOUNT = 0.16

ACCENT_BG = '#7f7f7f'
ACCENT_FG = '#ffffff'
ACCENT_TEXT = '#8a8a8a'

# Hoja de escritura
PAPER_BG = '#f1eee5'
PAPER_TEXT = '#24221e'
PAPER_BORDER = '#d8d1c3'

# Colores del texto del guion
SCRIPT_COLORS = {
    'act': '#1c5fb8',
    'seq': '#6a3fa0',
    'scene': '#0b7a75',
    'action': None,
    'character': '#b3541e',
    'parenthetical': '#6b7d2a',
    'dialogue': '#33426b',
    'transition': '#b0263f',
}

AMBIENT_BLOBS = (
    ('#b4b4b4', 0.24, 90, 4, 44),
    ('#7a7a7a', 0.30, 80, 38, 36),
    ('#c8c8c8', 0.20, 88, 66, 32),
    ('#5c5c5c', 0.28, 22, 84, 42),
    ('#8e8e8e', 0.26, 6, 22, 40),
)
# ------------------------- RUIDO SVG -------------------------

_NOISE_OPACITY = 0.15
_NOISE_FREQUENCY = 0.9
_NOISE_OCTAVES = 3

_NOISE_URI_CACHE = None

def noise_svg_data_uri(opacity=_NOISE_OPACITY,
                      frequency=_NOISE_FREQUENCY,
                      octaves=_NOISE_OCTAVES):
    """Genera un SVG con ruido fractal como data URI base64.

    El SVG se usa como `background-image` encima del degradado del botón.
    El `<feTurbulence>` crea un patrón pseudoaleatorio reproducible; la
    opacidad final se aplica con `<feComponentTransfer>`.

    El resultado se cachea porque `build_css` se invoca muchas veces
    (arranque + cada movimiento del slider de transparencia) y los
    parámetros son fijos.
    """
    global _NOISE_URI_CACHE
    if _NOISE_URI_CACHE is not None:
        return _NOISE_URI_CACHE
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" '
        'viewBox="0 0 128 128">'
        f'<filter id="n" x="0" y="0" width="100%" height="100%">'
        f'<feTurbulence type="fractalNoise" baseFrequency="{frequency}" '
        f'numOctaves="{octaves}" stitchTiles="stitch"/>'
        f'<feColorMatrix type="saturate" values="0"/>'
        f'<feComponentTransfer>'
        f'<feFuncA type="linear" slope="{opacity}"/>'
        f'</feComponentTransfer>'
        f'</filter>'
        f'<rect width="128" height="128" filter="url(#n)"/>'
        '</svg>'
    )
    encoded = base64.b64encode(svg.encode('utf-8')).decode('ascii')
    _NOISE_URI_CACHE = f"data:image/svg+xml;base64,{encoded}"
    return _NOISE_URI_CACHE

HOVER_SCALE_BUTTON = 1.0
HOVER_SCALE_TAB = 1.02
HOVER_SCALE_CARD = 1.0
HOVER_SCALE_HERO = 1.00
PRESS_SCALE = 0.96
ZOOM_MS = 150

def _blobs_css(scale=1.0):
    layers = []
    for color, strength, x, y, radius in AMBIENT_BLOBS:
        strength = round(strength * scale, 3)
        layers.append(
            f'radial-gradient(circle at {x}% {y}%, alpha({color}, {strength}), '
            f'alpha({color}, 0) {radius}%)')
    return ',\n                '.join(layers)

CSS_TEMPLATE = Template("""
/* -------------------------------------------------------------
   SISTEMA DE DISENO: Animaciones Globales
   ------------------------------------------------------------- */
@define-color accent_bg_color $accent_bg;
@define-color accent_fg_color $accent_fg;
@define-color accent_color $accent_text;
:root {
    --accent-bg-color: $accent_bg;
    --accent-fg-color: $accent_fg;
    --accent-color: $accent_text;
}

/* -------------------------------------------------------------
   BOTONES: base con degradado + ruido
   ------------------------------------------------------------- */
button.morph-btn {
    background-image:
        linear-gradient(to bottom, alpha(@accent_bg_color, .95), @accent_color);
    background-size: 100% 100%;
    background-repeat: repeat, no-repeat;
    color: @accent_fg_color;
    border: none;
    border-radius: 10px;
    padding: 8px 16px;
    font-weight: 600;
    box-shadow:
        inset 0 1px 0 alpha(#ffffff, .35),
        inset 0 -2px 0 alpha(#000000, .20),
        0 1px 2px alpha(#000000, .40),
        0 8px 24px -6px alpha(@accent_bg_color, .60);
    transition: box-shadow 120ms ease, background-color 120ms ease;
}
button.morph-btn:hover {
    box-shadow:
        inset 0 1px 0 alpha(#ffffff, .45),
        inset 0 -2px 0 alpha(#000000, .25),
        0 2px 4px alpha(#000000, .45),
        0 10px 28px -6px alpha(@accent_bg_color, .70);
}
button.morph-btn:active {
    box-shadow: inset 0 2px 4px alpha(#000000, .25);
}
button.morph-btn:disabled {
    opacity: 0.45;
    box-shadow: none;
}
/* -------------------------------------------------------------
   PANEL DEL MENU MORPH
   ------------------------------------------------------------- */
.morph-menu-panel {
    background-color: alpha(mix(@popover_bg_color, $tint, .10), $popover);
    background-image: linear-gradient(145deg,
        alpha(#ffffff, .16), alpha(#ffffff, .055) 42%,
        alpha(#ffffff, .018));
    border: 1px solid alpha(currentColor, .12);
    border-radius: 14px;
    padding: 6px;
    box-shadow: 0 16px 38px alpha(#000000, .22),
                0 3px 9px alpha(#000000, .10),
                inset 0 1px 0 alpha(#ffffff, .22);
    min-width: 200px;
}
.morph-menu-item {
    background: transparent;
    border: none;
    box-shadow: none;
    border-radius: 8px;
    min-height: 32px;
    padding: 4px 8px;
    transition: background-color 140ms ease;
}
.morph-menu-item:hover {
    background-color: alpha(currentColor, .08);
}
.morph-menu-item:active {
    background-color: alpha(currentColor, .14);
}
.emoji-glyph, .home-emoji, .sidebar-tab, .icon-fallback { filter: grayscale(1); }
.icon-fallback { 
    font-size: 24px; 
    font-weight: 600; 
    color: @accent_color;
}

window.guionstudio-window {
    background-color: alpha(@window_bg_color, $window);
}

.ambient {
    background-image: $blobs;
}

/* -------------------------------------------------------------
   ANIMACIONES GLOBALES: Hover y Click (Bounce)
   ------------------------------------------------------------- */

/* Transicion base: suaviza el color y el rebote del boton */
button, menubutton > button, togglebutton, .home-card, .quick-tool-btn {
    transition: background-color 190ms ease-out, 
                border-color 190ms ease-out, 
                box-shadow 220ms ease-out, color 160ms ease-out;
}

/* Transicion base para el texto e iconos dentro de los botones */
button label, button image, menubutton label, menubutton image,
.home-card label, .home-card image, .quick-tool-btn label {
    transition: text-shadow 180ms ease-out, 
                -gtk-icon-shadow 180ms ease-out, color 180ms ease-out;
}

/* Efecto Hover: el texto/icono crece un 3% y se eleva (sutil, no se sale) */
button:hover label, button:hover image, 
menubutton:hover label, menubutton:hover image,
.home-card:hover label, .home-card:hover image,
.quick-tool-btn:hover label, .quick-tool-btn:hover image {
    text-shadow: 0 1px 2px rgba(0,0,0,0.3);
    -gtk-icon-shadow: 0 1px 2px rgba(0,0,0,0.3);
}

/* Efecto Click (Bounce): el boton se encoge de golpe y rebota suavemente */
button:active, togglebutton:active, .home-card:active, .quick-tool-btn:active {
    transition: background-color 80ms ease-out;
}

/* -------------------------------------------------------------
   CABECERA SUPERIOR
   ------------------------------------------------------------- */
toolbarview > .top-bar {
    background-color: alpha(mix(@headerbar_bg_color, $tint, $tint_amount), $bar);
    box-shadow: none;
    border-bottom: 1px solid alpha(currentColor, .08);
}
toolbarview > .top-bar headerbar,
toolbarview > .top-bar tabbar,
toolbarview > .top-bar tabbar box {
    background-color: transparent;
    box-shadow: none;
}
toolbarview > .top-bar tabbar tab {
    border-radius: 6px;
    margin: 4px 2px;
    background-color: alpha(currentColor, .06);
    transition: background-color 200ms ease;
}
toolbarview > .top-bar tabbar tab:selected {
    background-color: alpha(currentColor, .12);
}

headerbar button,
headerbar menubutton > button,
headerbar windowcontrols button {
    min-width: 34px;
    min-height: 34px;
    padding: 0;
    margin: 0 2px;
    border-radius: 8px;
    background-color: transparent;
    border: none;
    box-shadow: none;
    outline: none;
}

headerbar button.action-success {
    color: #2e9b65;
    background-color: alpha(#2e9b65, .13);
    border: 1px solid alpha(#2e9b65, .24);
}

headerbar button:hover,
headerbar menubutton > button:hover,
headerbar windowcontrols button:hover {
    background-color: alpha(currentColor, 0.1);
}

headerbar windowcontrols button.close:hover {
    background-color: alpha(currentColor, 0.1);
    color: currentColor;
}

.view-switch {
    background: alpha(currentColor, .05);
    border-radius: 10px;
    padding: 2px;
    margin: 0 4px;
}
.view-switch button {
    min-height: 30px;
    padding: 0 16px;
    border-radius: 8px;
    font-weight: 600;
    border: none;
    box-shadow: none;
    background: transparent;
}
.view-switch button:hover {
    background-color: alpha(currentColor, .06);
}
.view-switch button:checked {
    background-color: alpha(@accent_bg_color, .15);
    color: @accent_fg_color;
}

.title-entry {
    min-height: 34px;
    min-width: 150px;
    font-weight: 600;
    border-radius: 8px;
    background: alpha(currentColor, .04);
    box-shadow: none;
    border: 1px solid alpha(currentColor, .08);
    transition: background-color 200ms ease, box-shadow 200ms ease;
}
entry.title-entry:focus-within { 
    background: alpha(currentColor, .08); 
    box-shadow: 0 0 0 2px alpha(@accent_color, .3); 
    border-color: transparent;
}

/* -------------------------------------------------------------
   BARRA DE HERRAMIENTAS DEL EDITOR
   ------------------------------------------------------------- */
.toolbar {
    background: alpha(mix(@headerbar_bg_color, $tint, $tint_amount), $toolbar);
    border-bottom: 1px solid alpha(currentColor, .06);
    padding: 4px 8px;
}
.toolbar button {
    min-height: 30px;
    padding: 0 12px;
    border-radius: 6px;
    font-weight: 500;
    font-size: 13px;
    background: transparent;
    border: 1px solid transparent;
    box-shadow: none;
}
.toolbar button:hover {
    background-color: alpha(currentColor, .08);
    border-color: alpha(currentColor, .06);
}
.toolbar button:active {
    background-color: alpha(currentColor, .12);
}
.toolbar button:checked {
    background-color: alpha(@accent_bg_color, .15);
    border-color: alpha(@accent_color, .2);
}

.toolbar dropdown, .toolbar menubutton > button {
    min-height: 30px;
    border-radius: 6px;
}

/* -------------------------------------------------------------
   PORTADA (Inicio) - capas de cristal y fondo ambiental difuminado
   ------------------------------------------------------------- */

.home-page { background: transparent; }
.ambient-backdrop {
    opacity: .66;
}
.home-hero {
    background: linear-gradient(132deg,
        alpha(#17263b, $hero),
        alpha(#344b68, .92),
        alpha(#656d78, .80));
    border: 1px solid alpha(#ffffff,.16);
    border-radius: 18px;
    padding: 34px;
    color: #f7f7f4;
    box-shadow: 0 12px 34px alpha(#000000, .18),
                inset 0 1px 0 alpha(#ffffff, .12);
}
.home-hero-title { color: #f7f7f4; font-size: 31px; font-weight: 750; letter-spacing: .2px; }
.home-hero-subtitle { color: alpha(#f7f7f4, .84); font-size: 14px; }
.home-kicker { color: alpha(#f7f7f4, .68); font-weight: 700; letter-spacing: 1.8px; font-size: 10px; }
.home-section-title { font-size: 18px; font-weight: 650; margin-top: 12px; margin-bottom: 8px; }

button.home-card {
    background: alpha(@card_bg_color, $card);
    border: 1px solid alpha(currentColor, .10);
    border-radius: 14px;
    padding: 20px;
    box-shadow: 0 5px 18px alpha(#000000, .06), inset 0 1px 0 alpha(#ffffff, .12);
}
button.home-card:hover {
    background: alpha(@accent_bg_color, .12);
    border-color: alpha(@accent_color, .34);
    box-shadow: 0 8px 22px alpha(#000000, .10);
}
.home-card-title { 
    font-weight: 700; 
    font-size: 16px; 
    margin-top: 4px;
}

.home-card-icon-box {
    background-color: alpha(@accent_color, 0.15);
    border-radius: 14px;
    border: 1px solid alpha(@accent_color, 0.25);
    transition: background-color 200ms ease, border-color 200ms ease;
}
/* Se elimina el selector descendiente con pseudoclase que GTK rechaza.
   El icono conserva su estilo base; la tarjeta mantiene su propio hover. */

/* Botones de herramientas rapidas: tarjetas compactas */
.quick-tool-btn {
    background: alpha(@card_bg_color, $card);
    border: 1px solid alpha(currentColor, .11);
    border-radius: 12px;
    padding: 10px 13px;
    box-shadow: 0 4px 14px alpha(#000000, .05), inset 0 1px 0 alpha(#ffffff, .10);
}
.quick-tool-btn:hover {
    background: alpha(@accent_bg_color, .15);
    border-color: alpha(@accent_color, .34);
    box-shadow: 0 7px 18px alpha(#000000, .10);
}
.quick-tool-label {
    font-weight: 600;
    font-size: 13px;
}

/* Botones primarios y secundarios de la portada */
button.home-primary {
    background: #e0e0e0;
    color: #1a1a1a;
    font-weight: 600;
    font-size: 14px;
    border: 1px solid transparent;
    border-radius: 8px;
    padding: 0 20px;
    min-height: 38px;
    box-shadow: none;
}
button.home-primary:hover { 
    background: #ffffff; 
}
button.home-primary:active { 
    background: #cccccc; 
}

button.home-secondary {
    background: transparent;
    color: #f0f0f0;
    border: 1px solid alpha(#ffffff, .2);
    border-radius: 8px;
    padding: 0 20px;
    min-height: 38px;
    font-weight: 600;
    font-size: 14px;
    box-shadow: none;
}
button.home-secondary:hover { 
    background: alpha(#ffffff, .1); 
    border-color: alpha(#ffffff, .3); 
}
button.home-secondary:active { 
    background: alpha(#ffffff, .05); 
}

.structure-motion-row {
    border-radius: 10px;
}

.recent-project-card {
    margin-bottom: 7px;
    padding: 3px;
    border-radius: 14px;
    background: alpha(@card_bg_color, .22);
    border: 1px solid alpha(currentColor, .055);
    transition: background-color 180ms ease, border-color 180ms ease;
}
.recent-project-card.selected {
    background: alpha(@accent_bg_color, .075);
    border-color: alpha(@accent_color, .30);
}
.home-recent-row {
    padding: 9px 12px;
    border-radius: 10px;
    transition: background-color 180ms ease;
}
.recent-select {
    padding: 0;
    background: alpha(@card_bg_color, .34);
    border: 1px solid alpha(currentColor, .08);
    border-radius: 12px;
    box-shadow: none;
}
.recent-select:hover {
    background: alpha(@card_bg_color, .58);
    border-color: alpha(currentColor, .16);
}
.recent-select:checked {
    background: alpha(@accent_bg_color, .17);
    border: 1px solid alpha(@accent_color, .46);
    box-shadow: 0 0 0 1px alpha(@accent_color, .10);
}
.recent-select:checked .home-recent-row { background: transparent; }
.recent-file-glyph {
    min-width: 30px;
    min-height: 30px;
    border-radius: 9px;
    background: alpha(@accent_color, .14);
    color: @accent_color;
    font-size: 19px;
}
.recent-file-name { font-weight: 620; }
.recent-actions-panel {
    margin: 2px 7px 7px 7px;
    padding: 12px;
    border-radius: 14px;
    background: alpha(@card_bg_color, .58);
    border: 1px solid alpha(currentColor, .11);
    box-shadow: 0 8px 24px alpha(#000000, .07), inset 0 1px 0 alpha(#ffffff, .15);
}
.recent-selected-title { font-weight: 650; font-size: 0.78em; letter-spacing: 0.07em; opacity: 0.72; }
.recent-actions-panel button {
    min-height: 36px;
    padding: 0 14px;
    border-radius: 9px;
}
button.recent-partial-button {
    background: alpha(@accent_bg_color, .14);
    border: 1px solid alpha(@accent_color, .24);
}

/* -------------------------------------------------------------
   EDITOR Y PANELES
   ------------------------------------------------------------- */

.sidebar-pane {
    background-color: alpha(mix(@sidebar_bg_color, $tint, $tint_amount), $sidebar);
    background-image: linear-gradient(145deg, alpha(#ffffff, .055), alpha(#ffffff, .012));
    border-right: 1px solid alpha(currentColor, .08);
}
.sidebar-pane list, .sidebar-pane scrolledwindow, .sidebar-pane viewport { background-color: transparent; }
.sidebar-pane row { border-radius: 10px; margin: 2px 6px; padding: 4px; background-color: alpha(@card_bg_color, .16); border: 1px solid alpha(currentColor, .035); transition: background-color 180ms ease-out, border-color 180ms ease-out, box-shadow 200ms ease-out; }
.sidebar-pane row.motion-hover { background-color: alpha(@card_bg_color, .38); border-color: alpha(@accent_color, .22); box-shadow: 0 4px 12px alpha(#000000, .08), inset 0 1px 0 alpha(#ffffff, .08); }
.sidebar-pane row:selected { background-color: alpha(@accent_bg_color, .17); border-color: alpha(@accent_color, .30); }
.sidebar-pane row:selected { background-color: alpha(currentColor, .12); }
.sidebar-pane row:hover { background-color: alpha(currentColor, .06); }

/* Shared glass surface for all popovers. */
popover {
    background: transparent;
    border: none;
    box-shadow: none;
    padding: 7px;
}
popover > contents {
    background-color: alpha(mix(@popover_bg_color, $tint, .10), $popover);
    background-image: linear-gradient(145deg,
        alpha(#ffffff, .16), alpha(#ffffff, .055) 42%,
        alpha(#ffffff, .018));
    border: 1px solid alpha(currentColor, .12);
    border-radius: 16px;
    box-shadow: 0 16px 38px alpha(#000000, .22),
                0 3px 9px alpha(#000000, .10),
                inset 0 1px 0 alpha(#ffffff, .22),
                inset 0 -1px 0 alpha(#000000, .035);
    transition: opacity 190ms ease-out, background-color 190ms ease-out,
                border-color 190ms ease-out;
}
popover separator {
    background-color: alpha(currentColor, .10);
    margin: 5px 8px;
}
popover button {
    min-height: 34px;
    padding: 5px 10px;
    border-radius: 9px;
    border: 1px solid transparent;
    background-color: alpha(currentColor, .025);
    transition: background-color 170ms ease-out, border-color 170ms ease-out,
                box-shadow 170ms ease-out;
}
popover button:hover {
    background-color: alpha(currentColor, .085);
    border-color: alpha(currentColor, .075);
    box-shadow: inset 0 1px 0 alpha(#ffffff, .10);
}
popover button:active {
    background-color: alpha(currentColor, .13);
}

.script-paper {
    background: $paper_bg;
    color: $paper_text;
    caret-color: #4a4a4a;
    padding: 40px 48px;
    border: 1px solid $paper_border;
    border-radius: 4px;
    box-shadow: 0 2px 10px alpha(#000000, .08);
}
.script-paper text { color: $paper_text; }
.script-paper selection { background: alpha(#6e6e6e,.3); color: #111111; }
textview.story-paper {
    background: $paper_bg;
    color: $paper_text;
    border: 1px solid $paper_border;
    border-radius: 4px;
}
textview.story-paper text { background: $paper_bg; color: $paper_text; }
textview.story-paper selection { background: alpha(#6e6e6e,.3); color: #111111; }

/* Spelling suggestions use the shared glass surface with clear hierarchy. */
.suggestion-popover {
    min-width: 250px;
}
.suggestion-popover > contents {
    background-color: alpha(mix(@popover_bg_color, $tint, .16), $popover);
    background-image: linear-gradient(150deg,
        alpha(#ffffff, .19), alpha(#ffffff, .065) 48%,
        alpha(#ffffff, .025));
    border-radius: 17px;
    border: 1px solid alpha(currentColor, .15);
    box-shadow: 0 18px 42px alpha(#000000, .25),
                0 4px 12px alpha(#000000, .12),
                inset 0 1px 0 alpha(#ffffff, .25);
}
.suggestion-popover .spell-title {
    font-weight: 650;
    font-size: 1.02em;
}
.suggestion-popover .spell-section {
    font-size: .78em;
    letter-spacing: .04em;
    text-transform: uppercase;
    opacity: .66;
}
.suggestion-popover button {
    min-height: 36px;
    border-radius: 10px;
    background-color: alpha(currentColor, .035);
}
.suggestion-popover button.suggested-action {
    background-color: alpha(@accent_bg_color, .18);
    border: 1px solid alpha(@accent_color, .22);
    box-shadow: inset 0 1px 0 alpha(#ffffff, .16);
}
.suggestion-popover button.suggested-action:hover {
    background-color: alpha(@accent_bg_color, .27);
}
.suggestion-popover button.spell-secondary {
    background-color: transparent;
    color: alpha(currentColor, .78);
}
.suggestion-popover button.spell-secondary:hover {
    background-color: alpha(currentColor, .075);
}
""")

def level_opacity(base, level, floor=MIN_OPACITY):
    level = max(0.0, min(100.0, float(level)))
    value = 1.0 - (level / DEFAULT_LEVEL) * (1.0 - base)
    return round(max(floor, min(1.0, value)), 3)

def load_level(path):
    try:
        with open(path, 'r', encoding='utf-8') as handle:
            value = json.load(handle).get('transparency')
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            return int(max(0, min(100, round(value))))
    except (OSError, ValueError, AttributeError):
        pass
    return DEFAULT_LEVEL

def save_level(path, level):
    try:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'w', encoding='utf-8') as handle:
            json.dump({'transparency': int(level)}, handle)
    except OSError:
        pass

def build_css(level=DEFAULT_LEVEL):
    def op(base, floor=MIN_OPACITY):
        return level_opacity(base, level, floor)

    blob_scale = max(0.0, min(1.3, float(level) / DEFAULT_LEVEL))
    return CSS_TEMPLATE.substitute(
        window=op(WINDOW_OPACITY), bar=op(BAR_OPACITY),
        toolbar=op(TOOLBAR_OPACITY), sidebar=op(SIDEBAR_OPACITY),
        card=op(CARD_OPACITY), hero=op(HERO_OPACITY),
        popover=op(POPOVER_OPACITY, POPOVER_MIN_OPACITY),
        tint=TINT_COLOR, tint_amount=TINT_AMOUNT,
        blobs=_blobs_css(blob_scale), zoom=ZOOM_MS,
        scale_button=HOVER_SCALE_BUTTON, scale_tab=HOVER_SCALE_TAB,
        scale_card=HOVER_SCALE_CARD, scale_hero=HOVER_SCALE_HERO,
        press_scale=PRESS_SCALE,
        accent_bg=ACCENT_BG, accent_fg=ACCENT_FG, accent_text=ACCENT_TEXT,
        paper_bg=PAPER_BG, paper_text=PAPER_TEXT, paper_border=PAPER_BORDER,
        noise_uri=noise_svg_data_uri(),  
    ).encode('utf-8')
