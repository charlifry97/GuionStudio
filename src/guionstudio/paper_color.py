"""Color del papel. Solo cambia la vista, nunca la exportación."""
import json
from pathlib import Path

from gi.repository import Gtk, GLib

from . import motion
from .icons import icon_widget

# nombre: (papel, texto, borde)
PAPERS = {
    'Marfil': ('#f1eee5', '#24221e', '#d8d1c3'),
    'Blanco': ('#ffffff', '#1f1f1f', '#d9d9d9'),
    'Sepia': ('#eadbc0', '#3b2f20', '#cdb995'),
    'Verde suave': ('#dfe9dc', '#1f2b20', '#bccdb8'),
    'Gris': ('#d9d9d6', '#202020', '#bcbcb8'),
    'Noche': ('#25262a', '#e6e3da', '#404147'),
}
DEFAULT = 'Marfil'


class PaperColor(Gtk.Box):
    def __init__(self, display):
        super().__init__(orientation=Gtk.Orientation.VERTICAL, spacing=4)
        self.set_margin_top(10)
        self.set_margin_bottom(10)
        self.set_margin_start(12)
        self.set_margin_end(12)
        self._file = Path(GLib.get_user_config_dir()) / 'guionstudio' / 'paper.json'
        self._provider = Gtk.CssProvider()
        Gtk.StyleContext.add_provider_for_display(
            display, self._provider, Gtk.STYLE_PROVIDER_PRIORITY_USER)

        self.append(Gtk.Label(label='Color del papel'))
        for name in PAPERS:
            option = Gtk.Button(label=name)
            option.add_css_class('flat')
            option.connect('clicked', lambda _b, n=name: self.set_paper(n))
            self.append(option)
        self.set_paper(self._load(), save=False)

    def build_button(self):
        popover = Gtk.Popover()
        popover.add_css_class('glass-popover')
        popover.set_child(self)
        button = Gtk.MenuButton()
        button.set_popover(popover)
        motion.attach_popover_followthrough(popover)
        button.set_child(icon_widget('paper-color-symbolic', '▤', 18))
        button.add_css_class('header-btn')
        button.set_tooltip_text('Color del papel')
        return button

    def _load(self):
        try:
            name = json.loads(self._file.read_text(encoding='utf-8'))['paper']
            return name if name in PAPERS else DEFAULT
        except (OSError, ValueError, KeyError, TypeError):
            return DEFAULT

    def set_paper(self, name, save=True):
        self.name = name
        bg, fg, border = PAPERS[name]
        css = '' if name == DEFAULT else (
            f'textview.script-paper, textview.story-paper {{ background: {bg}; '
            f'color: {fg}; caret-color: {fg}; border-color: {border}; }}\n'
            f'textview.script-paper text, textview.story-paper text '
            f'{{ background: {bg}; color: {fg}; caret-color: {fg}; }}')
        self._provider.load_from_data(css.encode('utf-8'))
        if save:
            try:
                self._file.parent.mkdir(parents=True, exist_ok=True)
                self._file.write_text(json.dumps({'paper': name}), encoding='utf-8')
            except OSError:
                pass
