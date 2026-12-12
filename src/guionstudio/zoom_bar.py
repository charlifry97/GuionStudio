"""Barra de tamaño de lectura. Solo cambia la vista, nunca la exportación."""
import json
from pathlib import Path

from gi.repository import Gtk, GLib

from . import motion
from .icons import icon_widget

DEFAULT, MINIMUM, MAXIMUM = 100, 70, 200


class ZoomBar(Gtk.Box):
    def __init__(self, display):
        super().__init__(orientation=Gtk.Orientation.VERTICAL, spacing=6)
        self.set_margin_top(10)
        self.set_margin_bottom(10)
        self.set_margin_start(12)
        self.set_margin_end(12)
        self._file = Path(GLib.get_user_config_dir()) / 'guionstudio' / 'zoom.json'
        self._provider = Gtk.CssProvider()
        Gtk.StyleContext.add_provider_for_display(
            display, self._provider, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)

        self.append(Gtk.Label(label='Tamaño del texto'))
        self.scale = Gtk.Scale.new_with_range(
            Gtk.Orientation.HORIZONTAL, MINIMUM, MAXIMUM, 5)
        self.scale.set_draw_value(False)
        self.scale.set_size_request(180, -1)
        self.append(self.scale)
        self.value_label = Gtk.Label(label='')
        self.value_label.set_width_chars(5)
        self.append(self.value_label)
        reset = Gtk.Button(label='Vista por defecto')
        reset.add_css_class('flat')
        reset.connect('clicked', lambda *_: self.set_level(DEFAULT))
        self.append(reset)

        self.level = DEFAULT
        self.set_level(self._load(), save=False)
        self.scale.connect('value-changed',
                           lambda scale: self.set_level(scale.get_value()))

    def build_button(self):
        popover = Gtk.Popover()
        popover.add_css_class('glass-popover')
        popover.set_child(self)
        button = Gtk.MenuButton()
        button.set_popover(popover)
        motion.attach_popover_followthrough(popover)
        button.set_child(icon_widget('font-select-symbolic', 'Aa', 18))
        button.add_css_class('header-btn')
        button.set_tooltip_text('Tamaño del texto')
        return button

    def _load(self):
        try:
            return int(json.loads(self._file.read_text(encoding='utf-8'))['zoom'])
        except (OSError, ValueError, KeyError, TypeError):
            return DEFAULT

    def set_level(self, value, save=True):
        level = max(MINIMUM, min(MAXIMUM, int(round(value))))
        changed = level != self.level
        self.level = level
        if int(round(self.scale.get_value() or 0)) != level:
            self.scale.set_value(level)
        self.value_label.set_text(f'{level} %')
        css = ('' if level == DEFAULT else
               'textview.script-paper, textview.story-paper '
               f'{{ font-size: {level}%; }}')
        self._provider.load_from_data(css.encode('utf-8'))
        if save and changed:
            try:
                self._file.parent.mkdir(parents=True, exist_ok=True)
                self._file.write_text(json.dumps({'zoom': level}), encoding='utf-8')
            except OSError:
                pass
