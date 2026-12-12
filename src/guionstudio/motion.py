# motion.py
#
# Copyright 2026 Carlos
#
# SPDX-License-Identifier: GPL-3.0-or-later
"""Animaciones suaves y discretas para la interfaz.

Todas usan Adw.TimedAnimation con curva «ease-out-cubic». Cuando el sistema
tiene desactivadas las animaciones (ajuste «reducir animaciones»), las
funciones saltan directamente al valor final sin tocar opacidad ni márgenes.
"""

import gi
gi.require_version('Adw', '1')
from gi.repository import Adw, GLib, Gtk

DURATION = 320       # ms: movimientos de paneles y entradas
DURATION_FAST = 220  # ms: cambios de contenido y fundidos
STAGGER = 68         # ms entre elementos de una entrada escalonada


def _animations_enabled():
    """True si el sistema permite animaciones (ajuste «reducir animaciones»)."""
    try:
        settings = Gtk.Settings.get_default()
    except Exception:
        return True
    if settings is None:
        return True
    try:
        return bool(settings.props.gtk_enable_animations)
    except Exception:
        return True


def _store(widget):
    store = getattr(widget, '_motion_store', None)
    if store is None:
        try:
            widget._motion_store = store = {}
        except AttributeError:
            return {}
    return store


def _timeouts(widget):
    pending = getattr(widget, '_motion_timeouts', None)
    if pending is None:
        try:
            widget._motion_timeouts = pending = {}
        except AttributeError:
            return {}
    return pending


def _remember(widget, key, animation, handler):
    _store(widget)[key] = (animation, handler)


def animate(widget, start, end, setter, duration=DURATION, delay=0,
            on_done=None, key='value'):
    """Interpola de `start` a `end` llamando a `setter(valor)` en cada cuadro.

    Si el sistema tiene desactivadas las animaciones, salta al valor final.
    Si ya había una animación (o un timeout pendiente) con la misma `key`,
    se cancela antes de empezar la nueva.
    """
    if not _animations_enabled():
        setter(end)
        if on_done:
            on_done()
        return

    pending = _timeouts(widget)
    previous_id = pending.pop(key, None)
    if previous_id:
        try:
            GLib.source_remove(previous_id)
        except Exception:
            pass

    previous = _store(widget).get(key)
    if previous is not None:
        old_anim, old_handler = previous
        try:
            old_anim.disconnect(old_handler)
            old_anim.skip()
        except Exception:
            pass

    def finish(*_):
        setter(end)
        if on_done:
            on_done()

    def start_animation():
        pending.pop(key, None)
        target = Adw.CallbackAnimationTarget.new(setter)
        anim = Adw.TimedAnimation.new(widget, start, end, duration, target)
        anim.set_easing(Adw.Easing.EASE_OUT_CUBIC)
        handler = anim.connect('done', finish)
        _remember(widget, key, anim, handler)
        anim.play()
        return False

    setter(start)
    if delay > 0:
        pending[key] = GLib.timeout_add(delay, start_animation)
    else:
        start_animation()


def fade_in(widget, duration=DURATION_FAST, delay=0, start=0.0):
    """Aparece el widget con un fundido."""
    animate(widget, start, 1.0, widget.set_opacity,
            duration=duration, delay=delay, key='fade')


def rise_in(widget, delay=0, distance=10, duration=DURATION):
    """Aparece con un fundido y un leve ascenso (margen superior decreciente)."""
    if not _animations_enabled():
        widget.set_opacity(1.0)
        return
    base = getattr(widget, '_rise_base_margin', None)
    if base is None:
        base = widget.get_margin_top() or 0
        try:
            widget._rise_base_margin = base
        except AttributeError:
            pass

    def setter(value):
        widget.set_opacity(value)
        widget.set_margin_top(int(base + distance * (1.0 - value)))

    animate(widget, 0.0, 1.0, setter, duration=duration, delay=delay,
            key='rise')


def stagger_in(widgets, first_delay=0):
    """Entrada escalonada de una lista de widgets."""
    if not _animations_enabled():
        for widget in widgets:
            widget.set_opacity(1.0)
        return
    for widget in widgets:
        widget.set_opacity(0.0)
    for index, widget in enumerate(widgets):
        rise_in(widget, delay=first_delay + index * STAGGER)


def slide_paned(paned, start, end, on_done=None):
    """Mueve el divisor de un Gtk.Paned con suavidad (abrir/cerrar panel)."""
    animate(paned, float(start), float(end),
            lambda value: paned.set_position(int(round(value))),
            duration=DURATION, on_done=on_done, key='paned')


def toggle_sidebar(paned, box, visible, default_width=260):
    """Muestra u oculta el panel lateral de un Gtk.Paned deslizando el divisor."""
    if not _animations_enabled():
        if visible:
            width = getattr(paned, '_saved_sidebar_width', default_width) or default_width
            box.set_visible(True)
            paned.set_position(width)
        else:
            if box.get_visible():
                current = paned.get_position() or 0
                if current > 0:
                    try:
                        paned._saved_sidebar_width = current
                    except AttributeError:
                        pass
            paned.set_position(0)
            box.set_visible(False)
        return

    if visible:
        if box.get_visible():
            return
        width = getattr(paned, '_saved_sidebar_width', default_width) or default_width
        paned.set_position(0)
        box.set_visible(True)
        slide_paned(paned, 0, width)
    else:
        if not box.get_visible():
            return
        current = paned.get_position() or 0
        if current > 0:
            try:
                paned._saved_sidebar_width = current
            except AttributeError:
                pass
        slide_paned(paned, current, 0, on_done=lambda: box.set_visible(False))


def attach_popover_followthrough(popover):
    """Entrada con pequeño asentamiento para menús y popovers GTK."""
    if popover is None:
        return
    if getattr(popover, '_followthrough_attached', False):
        return
    try:
        popover._followthrough_attached = True
    except AttributeError:
        pass

    def on_map(widget):
        if not _animations_enabled():
            return
        widget.set_opacity(0.78)
        widget.set_margin_top(4)

        def settle(value):
            widget.set_opacity(value)
            widget.set_margin_top(round(4 * (1.0 - value)))

        animate(widget, 0.78, 1.0, settle, duration=210, key='popover-followthrough')

    popover.connect('map', on_map)
