"""Búsqueda de palabras en el guion y los apartados de historia."""
import os
import unicodedata

from gi.repository import Gtk

from . import motion
from .icons import icon_widget
from .parser import extract_outline

LIMIT = 100


def _fold(text):
    # Un carácter por carácter, para conservar las posiciones. La ñ se respeta.
    return ''.join(
        'ñ' if c in 'ñÑ' else
        unicodedata.normalize('NFD', c)[0].lower()[0]
        for c in text)


def find_matches(sources, query):
    """sources: (nombre, texto). Devuelve (nombre, inicio, fin, fragmento)."""
    needle = _fold(query.strip())
    found = []
    if not needle:
        return found
    for name, text in sources:
        haystack = _fold(text)
        start = haystack.find(needle)
        while start >= 0:
            end = start + len(needle)
            context = ' '.join(text[max(0, start - 30):end + 30].split())
            found.append((name, start, end, context))
            start = haystack.find(needle, end)
    return found


def sentence_at(text, start, end):
    """Oración (o línea) completa que contiene la coincidencia."""
    stops = '.!?…\n'
    left = max(text.rfind(c, 0, start) for c in stops) + 1
    rights = [i for i in (text.find(c, end) for c in stops) if i >= 0]
    right = min(rights) + 1 if rights else len(text)
    # Un párrafo sin puntuación no debe llenar la pantalla.
    first, last = max(left, start - 250), min(right, end + 250)
    sentence = text[first:last].strip()
    return ('…' if first > left else '') + sentence + ('…' if last < right else '')


def script_position(text, offset):
    """Acto, secuencia y escena en los que cae una posición del guion."""
    place = {}
    for item in extract_outline(text):
        if item['offset'] > offset:
            break
        kind = item['type']
        if kind == 'ACT':
            place.clear()
        elif kind == 'SEQ':
            place.pop('SCENE', None)
        place[kind] = item['text'].lstrip('# ')
    names = (('ACT', 'Acto'), ('SEQ', 'Secuencia'), ('SCENE', 'Escena'))
    lines = [f'{label}: {place[kind]}' for kind, label in names if kind in place]
    line = text.count('\n', 0, offset) + 1
    return '\n'.join(lines + [f'Línea {line}'])


class ProjectSearch:
    def __init__(self, get_page):
        self.get_page = get_page
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=6)
        box.set_margin_top(10)
        box.set_margin_bottom(10)
        box.set_margin_start(10)
        box.set_margin_end(10)
        self.entry = Gtk.Entry()
        self.entry.set_placeholder_text('Buscar en todo el proyecto')
        self.entry.connect('changed', lambda *_: self.refresh())
        box.append(self.entry)
        self.status = Gtk.Label(label='Escribe una palabra', xalign=0)
        box.append(self.status)
        self.results = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=2)
        scroll = Gtk.ScrolledWindow()
        scroll.set_size_request(360, 300)
        scroll.set_child(self.results)
        box.append(scroll)

        self.popover = Gtk.Popover()
        self.popover.add_css_class('glass-popover')
        self.popover.set_child(box)
        # Al reabrir se busca de nuevo: el texto o la pestaña pueden haber cambiado.
        self.popover.connect('show', lambda *_: self.refresh())
        self.button = Gtk.MenuButton()
        self.button.set_popover(self.popover)
        motion.attach_popover_followthrough(self.popover)
        self.button.set_child(icon_widget('system-search-symbolic', '\u2315', 18))
        self.button.add_css_class('header-btn')
        self.button.set_tooltip_text('Buscar en todo el proyecto')

    @staticmethod
    def _buffers(page):
        yield 'Guion', page.editor.buffer
        yield from page.story._buffers.items()

    def refresh(self):
        child = self.results.get_first_child()
        while child is not None:
            self.results.remove(child)
            child = self.results.get_first_child()
        page = self.get_page()
        query = self.entry.get_text()
        if page is None or not query.strip():
            self.status.set_text('Escribe una palabra')
            return
        sources = [(name, buf.get_text(buf.get_start_iter(), buf.get_end_iter(), True))
                   for name, buf in self._buffers(page)]
        found = find_matches(sources, query)
        extra = f' (se muestran {LIMIT})' if len(found) > LIMIT else ''
        self.status.set_text(f'{len(found)} coincidencias{extra}')
        for name, start, end, context in found[:LIMIT]:
            text = dict(sources)[name]
            row = self._result_row(page, name, text, start, end, context)
            row.connect('clicked', self._go, name, start, end)
            self.results.append(row)

    def _result_row(self, page, name, text, start, end, context):
        row = Gtk.Button()
        row.set_has_frame(False)
        content = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=4)
        summary = Gtk.Label(label=f'{name}: …{context}…', xalign=0)
        summary.set_wrap(True)
        summary.set_max_width_chars(44)
        def revealer(child, shown):
            box = Gtk.Revealer()
            box.set_transition_type(Gtk.RevealerTransitionType.SLIDE_DOWN)
            box.set_transition_duration(220)
            box.set_child(child)
            box.set_reveal_child(shown)
            return box

        short = revealer(summary, True)
        content.append(short)

        details = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=4)
        sentence = Gtk.Label(label=sentence_at(text, start, end), xalign=0)
        sentence.set_wrap(True)
        sentence.set_max_width_chars(44)
        details.append(sentence)

        path = page.current_file
        lines = ['Archivo: ' + (os.path.basename(path) if path else 'sin guardar')]
        lines.append(script_position(text, start) if name == 'Guion'
                     else f'Apartado: {name}')
        info = Gtk.Label(label='\n'.join(lines), xalign=0)
        info.set_wrap(True)
        info.set_max_width_chars(44)
        info.add_css_class('card')
        info.add_css_class('caption')
        details.append(info)
        full = revealer(details, False)
        content.append(full)
        row.set_child(content)

        def expand(expanded):
            full.set_reveal_child(expanded)
            short.set_reveal_child(not expanded)

        motion = Gtk.EventControllerMotion()
        motion.connect('enter', lambda *_: expand(True))
        motion.connect('leave', lambda *_: expand(False))
        row.add_controller(motion)
        return row

    def _go(self, _button, name, start, end):
        page = self.get_page()
        if page is None:
            return
        self.popover.popdown()
        if name == 'Guion':
            page.show_view('script')
            if page.editor.highlight_filter:
                page.editor.set_highlight_filter(None)
            view, buf = page.editor.view, page.editor.buffer
        else:
            page.show_view('story')
            page.story.select_section(name)
            view, buf = page.story.view, page.story.buffer
        first = buf.get_iter_at_offset(start)
        buf.select_range(first, buf.get_iter_at_offset(end))
        view.scroll_to_iter(first, 0.1, True, 0.0, 0.3)
        view.grab_focus()
