# window.py
#
# Copyright 2026 Carlos
#
# SPDX-License-Identifier: GPL-3.0-or-later

import datetime
import json
import os
import tempfile
import threading
import time
from pathlib import Path

from gi.repository import Gtk, Adw, Gio, GLib, Pango

from .script_page import ScriptPage
from .exporter import export_html, export_txt, export_fountain, export_rtf
from .project_io import (load_recent, add_recent, remove_recent, restore_recent, safe_file_stem,
                         list_recovery_files, remove_recovery_file)
from .docx_export import write_docx, write_script_docx
from .pdf_export import write_script_pdf
from .project_exports import (load_exportable_project, project_sections, write_section,
                              export_complete_project as export_project_package,
                              FORMAT_EXTENSIONS, PARTIAL_SECTION_ORDER)
from .icons import home_icon_bytes, icon_widget
from . import motion, theme
from .zoom_bar import ZoomBar
from .paper_color import PaperColor
from .project_search import ProjectSearch


WELCOME = (
    "# ACTO 1: PLANTEAMIENTO\n\n"
    "## SECUENCIA 1: EL MUNDO ORDINARIO\n\n"
    "EXT. CASA DE LA FAMILIA - AMANECER\n\n"
    "El sol asoma sobre un bosque frondoso. Una casa humilde duerme al borde del camino.\n\n"
    "INT. COCINA - DÍA\n\n"
    "CAPERUCITA, diez años, ayuda a su MADRE a preparar una cesta de pan y miel.\n\n"
    "MADRE\n"
    "(con cariño)\n"
    "Lleva esto a casa de la abuela. Y no te apartes del camino.\n\n"
    "CAPERUCITA\n"
    "Lo prometo, mamá.\n\n"
    "## SECUENCIA 2: EL INCIDENTE INCITADOR\n\n"
    "EXT. SENDERO DEL BOSQUE - DÍA\n\n"
    "Caperucita camina con su capa roja entre los árboles. Un LOBO emerge de los arbustos.\n\n"
    "LOBO\n"
    "(dulce)\n"
    "¿A dónde vas tan sola, pequeña?\n\n"
    "CAPERUCITA\n"
    "A casa de mi abuela, al otro lado del bosque.\n\n"
    "> CORTE A:\n\n"
    "# ACTO 2: CONFRONTACIÓN\n\n"
    "## SECUENCIA 3: ASCENSO\n\n"
    "EXT. BOSQUE - TARDE\n\n"
    "El lobo se adelanta entre las sombras. Conoce un atajo.\n\n"
    "## SECUENCIA 4: PUNTO MEDIO\n\n"
    "INT. CASA DE LA ABUELA - TARDE\n\n"
    "El lobo llega primero. Encierra a la abuela en el armario y se mete en su cama.\n\n"
    "## SECUENCIA 5: COMPLICACIÓN\n\n"
    "EXT. CLARO DEL BOSQUE - ATARDECER\n\n"
    "Caperucita se entretiene recogiendo flores. No ve el sol caer.\n\n"
    "## SECUENCIA 6: NOCHE OSCURA\n\n"
    "INT. CASA DE LA ABUELA - NOCHE\n\n"
    "Caperucita entra. La abuela tiene los ojos muy abiertos, muy grandes.\n\n"
    "CAPERUCITA\n"
    "Abuela, ¡qué ojos tan grandes tienes!\n\n"
    "LOBO\n"
    "Para verte mejor, querida.\n\n"
    "> CORTE A:\n\n"
    "# ACTO 3: RESOLUCIÓN\n\n"
    "## SECUENCIA 7: CLÍMAX\n\n"
    "INT. CASA DE LA ABUELA - NOCHE\n\n"
    "El lobo se abalanza. Un LEÑADOR irrumpe por la puerta y lo ahuyenta con su hacha.\n\n"
    "LEÑADOR\n"
    "¡Fuera de aquí, bestia!\n\n"
    "## SECUENCIA 8: NUEVO MUNDO\n\n"
    "EXT. CASA DE LA ABUELA - AMANECER\n\n"
    "La abuela y Caperucita salen al sol. La cesta sigue intacta sobre la mesa.\n\n"
    "CAPERUCITA\n"
    "La próxima vez, no me apartaré del camino.\n\n"
    "> FUNDIDO A NEGRO:\n"
)

SHORTCUT_ACTIONS = (
    ('Nueva pestaña', 'win.new', '<Control>n'),
    ('Abrir', 'win.open', '<Control>o'),
    ('Guardar', 'win.save', '<Control>s'),
    ('Guardar como', 'win.save-as', '<Control><Shift>s'),
    ('Exportar', 'win.export', '<Control>e'),
    ('Exportar historia a Word', 'win.export-story', '<Control><Shift>e'),
    ('Editar título del proyecto', 'win.edit-title', 'F2'),
    ('Cerrar pestaña', 'win.close-tab', '<Control>w'),
    ('Ir al inicio', 'win.home', '<Alt>Home'),
    ('Ir al guion', 'win.view-script', '<Control><Shift>g'),
    ('Ir a la historia', 'win.view-story', '<Control><Shift>h'),
    ('Acción', 'win.format-action', '<Control>1'),
    ('Escena', 'win.format-scene', '<Control>2'),
    ('Personaje', 'win.format-character', '<Control>3'),
    ('Diálogo', 'win.format-dialogue', '<Control>4'),
    ('Acotación', 'win.format-parenthetical', '<Control>5'),
    ('Transición', 'win.format-transition', '<Control>6'),
    ('Acto', 'win.format-act', '<Control>7'),
    ('Secuencia', 'win.format-seq', '<Control>8'),
    ('Resaltar selección', 'win.highlight-apply', '<Control><Alt>h'),
    ('Borrar resaltado', 'win.highlight-clear', '<Control><Alt>b'),
    ('Mostrar categoría 1', 'win.highlight-filter-1', '<Control><Alt>1'),
    ('Mostrar categoría 2', 'win.highlight-filter-2', '<Control><Alt>2'),
    ('Mostrar categoría 3', 'win.highlight-filter-3', '<Control><Alt>3'),
    ('Mostrar categoría 4', 'win.highlight-filter-4', '<Control><Alt>4'),
    ('Mostrar todo', 'win.highlight-show-all', '<Control><Alt>0'),
)

DOC_ACTIONS = ('save', 'save-as', 'export', 'export-story', 'edit-title',
               'story-sections', 'view-script', 'view-story')
SCRIPT_ONLY_ACTIONS = (
    'format-action', 'format-scene', 'format-character', 'format-dialogue',
    'format-parenthetical', 'format-transition', 'format-act', 'format-seq',
    'highlight-apply', 'highlight-clear',
    'highlight-filter-1', 'highlight-filter-2',
    'highlight-filter-3', 'highlight-filter-4', 'highlight-show-all',
)


def is_valid_accelerator(accel):
    if not accel:
        return True
    try:
        result = Gtk.accelerator_parse(accel)
    except Exception:
        return False
    ok = result[0] if isinstance(result, tuple) else bool(result)
    return bool(ok)


def _is_dismissed(error):
    try:
        return (error.matches(Gtk.dialog_error_quark(), Gtk.DialogError.DISMISSED)
                or error.matches(Gtk.dialog_error_quark(), Gtk.DialogError.CANCELLED)
                or error.matches(Gio.io_error_quark(), Gio.IOErrorEnum.CANCELLED))
    except Exception:
        return 'dismiss' in (getattr(error, 'message', '') or '').lower()


def _error_text(error):
    return getattr(error, 'strerror', None) or str(error)


def _atomic_text_write(path, text):
    """Escritura atómica: si algo falla, el archivo original no se toca.

    Escribe en un temporal contiguo y lo renombra. Si el sistema de archivos
    no admite temporales (algunos portales de Flatpak), recurre a escritura
    directa, pero nunca deja un archivo truncado por un fallo a mitad.
    """
    path = os.path.realpath(path)
    directory = os.path.dirname(path) or '.'
    os.makedirs(directory, exist_ok=True)
    try:
        fd, temporary = tempfile.mkstemp(prefix='.guionstudio-', suffix='.tmp', dir=directory)
    except OSError:
        with open(path, 'w', encoding='utf-8', newline='') as handle:
            handle.write(text)
        return
    try:
        with os.fdopen(fd, 'w', encoding='utf-8', newline='') as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    except BaseException:
        try:
            os.unlink(temporary)
        except OSError:
            pass
        raise


class GuionstudioWindow(Adw.ApplicationWindow):
    __gtype_name__ = 'GuionstudioWindow'

    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self.set_default_size(1200, 800)
        self.set_title("GuionStudio")

        self.home_tab = None
        self._last_page = None
        self._syncing = False
        self._syncing_title = False
        self._allow_close = False
        self.selected_recent_path = None

        try:
            Adw.StyleManager.get_default().set_color_scheme(Adw.ColorScheme.DEFAULT)
        except (AttributeError, TypeError):
            pass
        self._install_styles()
        self._build_actions()
        self._build_ui()
        self._create_home_tab()
        self.tab_view.set_selected_page(self.home_tab)
        self._sync_chrome()
        self.connect('close-request', self._on_close_request)
        GLib.idle_add(self._offer_session_recovery)

    # ───────────────────────── estilos ─────────────────────────

    def _install_styles(self):
        self.add_css_class('guionstudio-window')
        self._glass_file = str(Path(GLib.get_user_config_dir()) / 'guionstudio' / 'appearance.json')
        self._glass_level = theme.load_level(self._glass_file)
        self._glass_apply_id = 0
        self._glass_save_id = 0
        self._feedback_timeout_id = 0
        css = theme.build_css(self._glass_level)
        provider = Gtk.CssProvider()
        provider.load_from_data(css)
        display = self.get_display()
        Gtk.StyleContext.add_provider_for_display(
            display, provider, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION
        )
        self._css_provider = provider

    # ───────────────────────── acciones ─────────────────────────

    def _build_actions(self):
        for name, cb in [
            ('new', self.new_tab),
            ('home', self.show_home),
            ('open', self.open_file),
            ('save', self.save_current),
            ('save-as', self.save_as_current),
            ('export', self.export_dialog),
            ('export-story', self.export_story_word),
            ('edit-title', self.edit_title),
            ('project-metadata', self.edit_project_metadata),
            ('export-project', self.export_complete_project),
            ('find-replace', self.find_replace_dialog),
            ('spellcheck', self.spanish_spellcheck),
            ('story-sections', self.show_story),
            ('view-story', self.show_story),
            ('view-script', self.show_script),
            ('shortcuts', self.shortcuts_dialog),
            ('highlight-apply', self.apply_highlight),
            ('highlight-clear', self.clear_highlight),
            ('highlight-filter-1', lambda: self.filter_highlight(0)),
            ('highlight-filter-2', lambda: self.filter_highlight(1)),
            ('highlight-filter-3', lambda: self.filter_highlight(2)),
            ('highlight-filter-4', lambda: self.filter_highlight(3)),
            ('highlight-show-all', self.show_all_highlights),
            ('close-tab', self.close_current_tab),
        ]:
            act = Gio.SimpleAction.new(name, None)
            act.connect('activate', lambda *_, cb=cb: cb())
            self.add_action(act)

        self._format_map = {
            'action': 'ACTION',
            'scene': 'SCENE',
            'character': 'CHARACTER',
            'dialogue': 'DIALOGUE',
            'parenthetical': 'PARENTHETICAL',
            'transition': 'TRANSITION',
            'act': 'ACT',
            'seq': 'SEQ',
        }
        for key, elem in self._format_map.items():
            act = Gio.SimpleAction.new(f'format-{key}', None)
            act.connect('activate', lambda *_, e=elem: self._set_element(e))
            self.add_action(act)

    def _script_page(self):
        page = self.current_page()
        return page if page and page.view_name == 'script' else None

    def _set_element(self, element):
        page = self._script_page()
        if page:
            page.editor.set_element_type(element)
            page.editor.view.grab_focus()

    def apply_highlight(self):
        page = self._script_page()
        if page:
            page.editor.apply_highlight()

    def clear_highlight(self):
        page = self._script_page()
        if page:
            page.editor.clear_highlight_selection()

    def filter_highlight(self, index):
        page = self._script_page()
        if not page:
            return
        names = list(page.editor.highlight_categories)
        if index >= len(names):
            page.toast(f'No hay una categoría {index + 1}')
            return
        page.editor.set_highlight_filter(names[index])
        if page.editor.highlight_filter:
            page.toast(f"Mostrando: {names[index]}")

    def show_all_highlights(self):
        page = self._script_page()
        if page:
            page.editor.set_highlight_filter(None)
            page.toast('Texto completo visible')

    # ───────────────────────── interfaz ─────────────────────────

    def _build_ui(self):
        header = Adw.HeaderBar()

        self.sidebar_btn = Gtk.ToggleButton()
        self.sidebar_btn.set_child(icon_widget('sidebar-show-symbolic', '☷', 18))
        self.sidebar_btn.add_css_class('header-btn')
        self.sidebar_btn.set_active(True)
        self.sidebar_btn.set_tooltip_text("Mostrar/ocultar el panel lateral")
        self.sidebar_btn.connect('toggled', self._on_sidebar_toggled)
        header.pack_start(self.sidebar_btn)

        self.view_box = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL)
        self.view_box.add_css_class('view-switch')
        self.view_script_btn = Gtk.ToggleButton(label='Guion')
        self.view_script_btn.set_tooltip_text('Espacio de trabajo del guion (Ctrl+Mayús+G)')
        self.view_story_btn = Gtk.ToggleButton(label='Historia')
        self.view_story_btn.set_tooltip_text('Argumento, sinopsis, storyline y logline (Ctrl+Mayús+H)')
        self.view_story_btn.set_group(self.view_script_btn)
        self.view_script_btn.set_active(True)
        self.view_script_btn.connect('toggled', self._on_view_toggled, 'script')
        self.view_story_btn.connect('toggled', self._on_view_toggled, 'story')
        self.view_box.append(self.view_script_btn)
        self.view_box.append(self.view_story_btn)
        header.pack_start(self.view_box)

        self.title_stack = Gtk.Stack()
        self.title_stack.set_transition_type(Gtk.StackTransitionType.CROSSFADE)
        self.title_stack.set_transition_duration(260)
        app_title = Gtk.Label(label='GuionStudio')
        app_title.add_css_class('heading')
        self.title_stack.add_named(app_title, 'home')
        self.title_entry = Gtk.Entry()
        self.title_entry.add_css_class('title-entry')
        self.title_entry.set_placeholder_text('Título del proyecto')
        self.title_entry.set_tooltip_text('Título del proyecto (F2). Se guarda con el archivo y se usa al exportar.')
        self.title_entry.set_max_length(120)
        self.title_entry.set_max_width_chars(36)
        self.title_entry.set_property('xalign', 0.5)
        self.title_entry.connect('changed', self._on_title_changed)
        self.title_entry.connect('activate', self._on_title_activated)
        self.title_stack.add_named(self.title_entry, 'doc')
        self.title_stack.set_visible_child_name('home')
        header.set_title_widget(self.title_stack)

        menu_button = Gtk.MenuButton()
        menu_button.set_child(icon_widget('open-menu-symbolic', '⋮', 18))
        menu_button.add_css_class('header-btn')
        menu_button.set_tooltip_text("Menú principal")
        menu_button.set_menu_model(self._build_menu())
        header.pack_end(menu_button)
        header.pack_end(self._build_glass_control())
        self.zoom_bar = ZoomBar(self.get_display())
        self.zoom_btn = self.zoom_bar.build_button()
        header.pack_end(self.zoom_btn)
        self.paper_color = PaperColor(self.get_display())
        self.paper_btn = self.paper_color.build_button()
        header.pack_end(self.paper_btn)
        self.project_search = ProjectSearch(self.current_page)
        header.pack_end(self.project_search.button)

        self.save_btn = Gtk.Button()
        self.save_btn.set_child(icon_widget('document-save-symbolic', '↓', 18))
        self.save_btn.add_css_class('header-btn')
        self.save_btn.set_tooltip_text("Guardar (Ctrl+S)")
        self.save_btn.connect('clicked', lambda *_: self.save_current())
        header.pack_end(self.save_btn)

        new_btn = Gtk.Button()
        new_btn.set_child(icon_widget('document-new-symbolic', '+', 18))
        new_btn.add_css_class('header-btn')
        new_btn.set_tooltip_text("Nuevo guion (Ctrl+N)")
        new_btn.connect('clicked', lambda *_: self.new_tab())
        header.pack_end(new_btn)

        self.tab_view = Adw.TabView()
        self.tab_view.set_vexpand(True)
        self.tab_view.set_hexpand(True)
        self.tab_view.connect('notify::selected-page', self._on_tab_changed)
        self.tab_view.connect('close-page', self._on_close_page)

        self.tab_bar = Adw.TabBar()
        self.tab_bar.set_view(self.tab_view)
        self.tab_bar.set_autohide(False)

        toolbar_view = Adw.ToolbarView()
        toolbar_view.add_top_bar(header)
        toolbar_view.add_top_bar(self.tab_bar)
        toolbar_view.set_content(self.tab_view)

        ambient = Gtk.Overlay()
        ambient.add_css_class('ambient')
        ambient.set_hexpand(True)
        ambient.set_vexpand(True)
        ambient.set_can_target(False)
        ambient.set_can_focus(False)
        backdrop = Gtk.Picture.new_for_resource(
            '/io/github/charlifry97/GuionStudio/ambient-backdrop.svg')
        backdrop.set_content_fit(Gtk.ContentFit.COVER)
        backdrop.set_hexpand(True)
        backdrop.set_vexpand(True)
        backdrop.set_can_target(False)
        backdrop.set_can_focus(False)
        backdrop.add_css_class('ambient-backdrop')
        ambient.set_child(backdrop)

        root = Gtk.Overlay()
        root.set_child(ambient)
        root.add_overlay(toolbar_view)
        root.set_measure_overlay(toolbar_view, True)
        self.set_content(root)

    # ───────────────────────── transparencia ─────────────────────────

    def _build_glass_control(self):
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=6)
        box.set_margin_top(10)
        box.set_margin_bottom(10)
        box.set_margin_start(12)
        box.set_margin_end(12)

        top = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=12)
        title = Gtk.Label(label='Transparencia', xalign=0, hexpand=True)
        title.add_css_class('caption')
        self.glass_value = Gtk.Label(label='', xalign=1)
        self.glass_value.add_css_class('caption')
        self.glass_value.add_css_class('dim-label')
        top.append(title)
        top.append(self.glass_value)
        box.append(top)

        self.glass_scale = Gtk.Scale.new_with_range(
            Gtk.Orientation.HORIZONTAL, 0, 100, 1)
        self.glass_scale.set_draw_value(False)
        self.glass_scale.set_size_request(190, -1)
        self.glass_scale.set_value(self._glass_level)
        self.glass_scale.set_tooltip_text('Arrastra para ajustar la transparencia')
        self.glass_scale.connect('value-changed', self._on_glass_changed)
        box.append(self.glass_scale)

        reset = Gtk.Button(label='Restablecer')
        reset.add_css_class('flat')
        reset.add_css_class('caption')
        reset.set_halign(Gtk.Align.END)
        reset.connect('clicked', lambda *_: self.glass_scale.set_value(theme.DEFAULT_LEVEL))
        box.append(reset)

        popover = Gtk.Popover()
        popover.add_css_class('glass-popover')
        popover.set_child(box)
        button = Gtk.MenuButton()
        button.set_popover(popover)
        motion.attach_popover_followthrough(popover)
        button.set_child(icon_widget('display-brightness-symbolic', '\u25d0', 18))
        button.add_css_class('header-btn')
        button.set_tooltip_text('Transparencia de la interfaz')
        self.glass_btn = button
        self._update_glass_label()
        return button

    def _update_glass_label(self):
        self.glass_value.set_text(f'{self._glass_level} %')

    def _on_glass_changed(self, scale):
        self._glass_level = int(round(scale.get_value()))
        self._update_glass_label()
        if not self._glass_apply_id:
            self._glass_apply_id = GLib.timeout_add(40, self._apply_glass)
        if self._glass_save_id:
            GLib.source_remove(self._glass_save_id)
        self._glass_save_id = GLib.timeout_add(500, self._save_glass)

    def _apply_glass(self):
        self._glass_apply_id = 0
        self._css_provider.load_from_data(theme.build_css(self._glass_level))
        return False

    def _save_glass(self):
        self._glass_save_id = 0
        theme.save_level(self._glass_file, self._glass_level)
        return False

    def _build_menu(self):
        menu = Gio.Menu()

        file_section = Gio.Menu()
        file_section.append("Inicio", "win.home")
        file_section.append("Nuevo guion", "win.new")
        file_section.append("Abrir…", "win.open")
        file_section.append("Título del proyecto", "win.edit-title")
        file_section.append("Datos del proyecto…", "win.project-metadata")
        file_section.append("Cerrar pestaña", "win.close-tab")
        menu.append_section(None, file_section)

        save_section = Gio.Menu()
        save_section.append("Guardar", "win.save")
        save_section.append("Guardar como…", "win.save-as")
        save_section.append("Exportar proyecto completo…", "win.export-project")
        menu.append_section(None, save_section)

        export_section = Gio.Menu()
        export_section.append("Exportar guion…", "win.export")
        export_section.append("Exportar historia a Word…", "win.export-story")
        menu.append_section(None, export_section)

        view_section = Gio.Menu()
        view_section.append("Espacio del guion", "win.view-script")
        view_section.append("Espacio de la historia", "win.view-story")
        menu.append_section(None, view_section)

        fmt = Gio.Menu()
        fmt.append("Acción", "win.format-action")
        fmt.append("Encabezado de escena", "win.format-scene")
        fmt.append("Personaje", "win.format-character")
        fmt.append("Diálogo", "win.format-dialogue")
        fmt.append("Acotación", "win.format-parenthetical")
        fmt.append("Transición", "win.format-transition")
        fmt.append("Acto", "win.format-act")
        fmt.append("Secuencia", "win.format-seq")
        menu.append_submenu("Formato", fmt)

        highlight = Gio.Menu()
        highlight.append('Resaltar selección (Ctrl+Alt+H)', 'win.highlight-apply')
        highlight.append('Borrar resaltado (Ctrl+Alt+B)', 'win.highlight-clear')
        highlight.append('Ver categoría 1 (Ctrl+Alt+1)', 'win.highlight-filter-1')
        highlight.append('Ver categoría 2 (Ctrl+Alt+2)', 'win.highlight-filter-2')
        highlight.append('Ver categoría 3 (Ctrl+Alt+3)', 'win.highlight-filter-3')
        highlight.append('Ver categoría 4 (Ctrl+Alt+4)', 'win.highlight-filter-4')
        highlight.append('Mostrar todo (Ctrl+Alt+0)', 'win.highlight-show-all')
        menu.append_submenu('Resaltado', highlight)

        tools = Gio.Menu()
        tools.append('Buscar y reemplazar…', 'win.find-replace')
        tools.append('Diccionario e idiomas…', 'win.spellcheck')
        tools.append('Atajos de teclado…', 'win.shortcuts')
        menu.append_section(None, tools)

        app_section = Gio.Menu()
        app_section.append("Acerca de", "app.about")
        app_section.append("Salir", "app.quit")
        menu.append_section(None, app_section)

        return menu

    # ───────────────────────── estado de la interfaz ─────────────────────────

    def _sync_chrome(self, *args):
        page = self.current_page()
        has_doc = page is not None
        in_script = has_doc and page.view_name == 'script'

        for name in DOC_ACTIONS:
            action = self.lookup_action(name)
            if action:
                action.set_enabled(has_doc)
        for name in SCRIPT_ONLY_ACTIONS:
            action = self.lookup_action(name)
            if action:
                action.set_enabled(in_script)

        self.sidebar_btn.set_sensitive(has_doc)
        self.save_btn.set_sensitive(has_doc)
        self.view_box.set_visible(has_doc)
        self.zoom_btn.set_sensitive(has_doc)
        self.paper_btn.set_sensitive(has_doc)
        self.project_search.button.set_sensitive(has_doc)

        if has_doc:
            self._syncing = True
            try:
                if page.view_name == 'story':
                    self.view_story_btn.set_active(True)
                else:
                    self.view_script_btn.set_active(True)
            finally:
                self._syncing = False
            page.set_sidebar_visible(self.sidebar_btn.get_active())
            self._syncing_title = True
            try:
                if self.title_entry.get_text() != page.project_title:
                    self.title_entry.set_text(page.project_title)
            finally:
                self._syncing_title = False
        self.title_stack.set_visible_child_name('doc' if has_doc else 'home')
        motion.fade_in(self.title_stack, duration=210, start=0.82)
        self._update_window_title()

    # ───────────────────────── título del proyecto ─────────────────────────

    def _on_title_changed(self, entry):
        if self._syncing_title:
            return
        page = self.current_page()
        if page:
            page.set_project_title(entry.get_text())

    def _on_title_activated(self, _entry):
        page = self.current_page()
        if page:
            page.focus_active_view()

    def edit_title(self):
        page = self.current_page()
        if page:
            self.title_entry.grab_focus()
            self.title_entry.select_region(0, -1)

    def _on_view_toggled(self, button, name):
        if self._syncing or not button.get_active():
            return
        page = self.current_page()
        if page:
            page.show_view(name)

    def current_page(self):
        tab = self.tab_view.get_selected_page()
        if tab:
            child = tab.get_child()
            return child if isinstance(child, ScriptPage) else None
        return None

    def _script_pages(self):
        pages = []
        for index in range(self.tab_view.get_n_pages()):
            child = self.tab_view.get_nth_page(index).get_child()
            if isinstance(child, ScriptPage):
                pages.append(child)
        return pages

    def _tool_target_page(self):
        page = self.current_page()
        if page:
            return page
        pages = self._script_pages()
        if self._last_page in pages:
            return self._last_page
        return pages[-1] if pages else None

    def _select_page(self, page):
        if page.tab_page:
            self.tab_view.set_selected_page(page.tab_page)

    def toast(self, message):
        page = self.current_page()
        if page:
            page.toast(message)
        else:
            self.home_toasts.add_toast(Adw.Toast.new(message))

    # ───────────────────────── historia / guion ─────────────────────────

    def show_story(self):
        page = self._tool_target_page() or self.new_tab()
        self._select_page(page)
        page.show_view('story')

    def show_script(self):
        page = self._tool_target_page()
        if page:
            self._select_page(page)
            page.show_view('script')

    # ───────────────────────── atajos de teclado ─────────────────────────

    def shortcuts_dialog(self):
        app = self.get_application()
        config_dir = Path(GLib.get_user_config_dir()) / 'guionstudio'
        config_file = config_dir / 'shortcuts.json'
        try:
            saved = json.loads(config_file.read_text(encoding='utf-8')) if config_file.exists() else {}
            if not isinstance(saved, dict):
                saved = {}
        except (OSError, ValueError):
            saved = {}
        dialog = Gtk.Dialog(title='Atajos de teclado', transient_for=self, modal=True)
        dialog.add_button('Restaurar predeterminados', Gtk.ResponseType.APPLY)
        dialog.add_button('Cancelar', Gtk.ResponseType.CANCEL)
        dialog.add_button('Guardar atajos', Gtk.ResponseType.ACCEPT)
        dialog.set_default_size(520, 620)
        outer = dialog.get_content_area()
        outer.set_spacing(8)
        outer.set_margin_top(12); outer.set_margin_bottom(12)
        outer.set_margin_start(12); outer.set_margin_end(12)

        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=8)
        scroll = Gtk.ScrolledWindow()
        scroll.set_child(box)
        scroll.set_vexpand(True)
        scroll.set_min_content_height(380)
        outer.append(scroll)

        entries = {}
        for label, action, default in SHORTCUT_ACTIONS:
            row = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=12)
            text = Gtk.Label(label=label, xalign=0, hexpand=True)
            entry = Gtk.Entry(text=saved.get(action, default)); entry.set_width_chars(24)
            entry.set_tooltip_text('Formato GTK: <Control>s, <Control><Shift>s, <Alt>1, etc.')
            row.append(text); row.append(entry); box.append(row)
            entries[action] = (entry, default)
        note = Gtk.Label(label='Escribe los modificadores y la tecla en formato GTK. '
                               'Deja vacío para quitar un atajo.', wrap=True, xalign=0)
        note.add_css_class('dim-label'); outer.append(note)
        problem = Gtk.Label(label='', wrap=True, xalign=0)
        problem.add_css_class('error'); outer.append(problem)

        def finish(_dialog, response):
            if response == Gtk.ResponseType.APPLY:
                for entry, default in entries.values():
                    entry.set_text(default)
                    entry.remove_css_class('error')
                problem.set_text('')
                return
            if response == Gtk.ResponseType.ACCEPT:
                values = {action: entry.get_text().strip()
                          for action, (entry, _default) in entries.items()}
                invalid = [a for a, v in values.items() if not is_valid_accelerator(v)]
                seen = {}
                duplicated = set()
                for action, value in values.items():
                    if value:
                        if value in seen:
                            duplicated.update((action, seen[value]))
                        seen[value] = action
                for action, (entry, _d) in entries.items():
                    if action in invalid or action in duplicated:
                        entry.add_css_class('error')
                    else:
                        entry.remove_css_class('error')
                if invalid or duplicated:
                    problem.set_text('Hay atajos no válidos o repetidos (marcados en rojo). '
                                     'Corrígelos para guardar.')
                    return
                try:
                    config_dir.mkdir(parents=True, exist_ok=True)
                    config_file.write_text(json.dumps(values, ensure_ascii=False, indent=2),
                                           encoding='utf-8')
                except OSError as error:
                    problem.set_text(f'No se pudieron guardar los atajos: {_error_text(error)}')
                    return
                for action, accel in values.items():
                    app.set_accels_for_action(action, [accel] if accel else [])
                self.toast('Atajos de teclado guardados')
            dialog.destroy()
        dialog.connect('response', finish); dialog.present()

    # ───────────────────────── Inicio ─────────────────────────

    def _create_home_tab(self):
        scroll = Gtk.ScrolledWindow()
        scroll.set_policy(Gtk.PolicyType.NEVER, Gtk.PolicyType.AUTOMATIC)
        scroll.set_vexpand(True)
        scroll.set_hexpand(True)
        scroll.add_css_class('home-page')
        clamp = Adw.Clamp()
        clamp.set_maximum_size(940)
        clamp.set_tightening_threshold(700)
        outer = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=22)
        outer.set_margin_top(26); outer.set_margin_bottom(30)
        outer.set_margin_start(24); outer.set_margin_end(24)
        clamp.set_child(outer)
        scroll.set_child(clamp)
        self.home_page = scroll

        # ── Hero (presentación) ──
        hero = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=12)
        hero.add_css_class('home-hero')
        kicker = Gtk.Label(label='EL ARTE DE CONTAR HISTORIAS', xalign=0)
        kicker.add_css_class('home-kicker')
        title = Gtk.Label(label='GuionStudio', xalign=0)
        title.add_css_class('home-hero-title')
        subtitle = Gtk.Label(label='Un espacio para imaginar, estructurar y escribir historias para la pantalla.',
                             xalign=0, wrap=True)
        subtitle.add_css_class('home-hero-subtitle')
        hero.append(kicker); hero.append(title); hero.append(subtitle)
        hero_actions = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=10)
        hero_actions.set_margin_top(6)
        create = Gtk.Button(label='✍️ Crear nuevo guion')
        create.add_css_class('home-primary')
        create.connect('clicked', lambda *_: self.new_tab())
        open_btn = Gtk.Button(label='📂 Abrir proyecto')
        open_btn.add_css_class('home-secondary')
        open_btn.connect('clicked', lambda *_: self.open_file())
        hero_actions.append(create); hero_actions.append(open_btn); hero.append(hero_actions)
        outer.append(hero)

        # ── Proyectos recientes ──
        recent_title = Gtk.Label(label='Proyectos recientes', xalign=0)
        recent_title.add_css_class('home-section-title'); outer.append(recent_title)
        self.recent_box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=4)
        outer.append(self.recent_box)
        self._refresh_recent_projects()

        tips = Gtk.Label(
            label='Ctrl+N nuevo guion · Ctrl+O abrir · Ctrl+S guardar · '
                  'Alt+Inicio volver aquí · Ctrl+Mayús+H abrir la historia',
            xalign=0, wrap=True)
        tips.add_css_class('dim-label'); tips.add_css_class('caption')
        outer.append(tips)

        self.home_toasts = Adw.ToastOverlay()
        self.home_toasts.set_child(scroll)

        self._home_entrance = [hero, recent_title, self.recent_box, tips]
        for widget in self._home_entrance:
            widget.set_opacity(0.0)
        self._home_entrance_id = scroll.connect('map', self._on_home_mapped)

        self.home_tab = self.tab_view.append(self.home_toasts)
        self.home_tab.set_title('Inicio')
        try:
            self.tab_view.set_page_pinned(self.home_tab, True)
        except (AttributeError, TypeError):
            pass
        icon = self._home_tab_icon()
        if icon is not None:
            self.home_tab.set_icon(icon)

    def _on_home_mapped(self, scroll):
        try:
            scroll.disconnect(self._home_entrance_id)
        except (TypeError, ValueError):
            pass
        self._home_entrance_id = 0
        widgets, self._home_entrance = self._home_entrance, []
        motion.stagger_in(widgets)

    @staticmethod
    def _home_tab_icon():
        try:
            return Gio.BytesIcon.new(GLib.Bytes.new(home_icon_bytes()))
        except Exception:
            return None

    def _open_story_from_home(self):
        self.show_story()

    def _export_from_home(self):
        page = self.current_page() or self._tool_target_page()
        if page:
            self._select_page(page)
            self.export_dialog()
        else:
            self.toast('Abre o crea un guion primero para poder exportarlo.')

    def _metadata_from_home(self):
        page = self.current_page() or self._tool_target_page()
        if page:
            self._select_page(page)
            self.edit_project_metadata()
        else:
            self.toast('Abre o crea un guion primero para editar sus datos.')

    def _animate_page_change(self, widget):
        """Shared-element substitute: crossfade the destination surface/title."""
        if widget is not None:
            motion.fade_in(widget, duration=280, start=0.78)

    def show_home(self, *args):
        if self.home_tab is not None:
            self._refresh_recent_projects()
            self._animate_page_change(self.home_tab.get_child())
            self.tab_view.set_selected_page(self.home_tab)

    def _recovery_directory(self):
        base = os.environ.get('XDG_DATA_HOME', str(Path.home() / '.local' / 'share'))
        return str(Path(base) / 'guionstudio' / 'autosave')

    def _offer_session_recovery(self):
        recoveries = list_recovery_files(self._recovery_directory())
        if not recoveries:
            return GLib.SOURCE_REMOVE
        dialog = Gtk.Dialog(title='Recuperación de sesiones', transient_for=self, modal=True)
        dialog.set_default_size(620, min(520, 150 + 76 * min(len(recoveries), 5)))
        area = dialog.get_content_area()
        area.set_spacing(8)
        area.set_margin_top(14); area.set_margin_bottom(14)
        area.set_margin_start(14); area.set_margin_end(14)
        intro = Gtk.Label(label=(f'GuionStudio encontró {len(recoveries)} sesión(es) de trabajo '
                                 'guardadas automáticamente. Puedes recuperar cada una.'),
                          xalign=0, wrap=True)
        area.append(intro)
        for item in recoveries:
            row = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8)
            info = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=2)
            info.set_hexpand(True)
            title = Gtk.Label(label=item['title'], xalign=0)
            title.add_css_class('heading')
            detail = Gtk.Label(label=(f"Último respaldo: {time.strftime('%d/%m/%Y %H:%M', time.localtime(item['mtime']))}"), xalign=0)
            detail.add_css_class('dim-label')
            info.append(title); info.append(detail)
            recover = Gtk.Button(label='Recuperar')
            recover.add_css_class('suggested-action')
            recover.connect('clicked', lambda _b, path=item['path']: self._recover_session(path, dialog))
            discard = Gtk.Button(label='Descartar')
            discard.connect('clicked', lambda _b, path=item['path'], r=row: self._discard_recovery_row(path, r))
            row.append(info); row.append(recover); row.append(discard)
            area.append(row)
        dialog.add_button('Ahora no', Gtk.ResponseType.CLOSE)
        dialog.connect('response', lambda d, _r: d.destroy())
        dialog.present()
        return GLib.SOURCE_REMOVE

    def _recover_session(self, path, dialog):
        page = ScriptPage()
        try:
            page.load_from(path)
        except (OSError, ValueError) as error:
            self.toast(f'No se pudo recuperar la sesión: {_error_text(error)}')
            return
        self._attach_page(page)
        page._modified = True
        page._update_tab_state()
        page.toast('Sesión recuperada. Guarda el proyecto para consolidar los cambios.')
        dialog.destroy()

    def _discard_recovery_row(self, path, row):
        if remove_recovery_file(path):
            parent = row.get_parent()
            if parent:
                parent.remove(row)

    # ───────────────────────── recientes ─────────────────────────

    def _recent_file_path(self):
        return str(Path(GLib.get_user_config_dir()) / 'guionstudio' / 'recent.json')

    def _remember_recent(self, path):
        add_recent(self._recent_file_path(), path)
        self.selected_recent_path = str(path)
        self._refresh_recent_projects()

    def _forget_recent(self, path, undo=True):
        recent_file = self._recent_file_path()
        entries = load_recent(recent_file)
        path = str(path)
        if path not in entries:
            return
        previous_index = entries.index(path)
        was_selected = self.selected_recent_path == path
        remove_recent(recent_file, path)
        if was_selected:
            self.selected_recent_path = None
        self._refresh_recent_projects()

        if not undo:
            return

        toast = Adw.Toast.new(f'«{os.path.basename(path)}» se quitó de recientes.')
        toast.set_button_label('Deshacer')
        toast.set_timeout(15)

        def restore_removed_project(_toast):
            restored = restore_recent(recent_file, path, previous_index)
            if path in restored:
                if was_selected:
                    self.selected_recent_path = path
                self._refresh_recent_projects()
                self.toast(f'«{os.path.basename(path)}» volvió a la lista.')

        toast.connect('button-clicked', restore_removed_project)
        self.home_toasts.add_toast(toast)

    def _refresh_recent_projects(self):
        if not hasattr(self, 'recent_box'):
            return
        while child := self.recent_box.get_first_child():
            self.recent_box.remove(child)
        entries = load_recent(self._recent_file_path())
        if self.selected_recent_path not in entries:
            self.selected_recent_path = None
        if not entries:
            empty = Gtk.Label(label='Todavía no hay proyectos recientes. Crea un guion o abre uno para comenzar.',
                              xalign=0, wrap=True)
            empty.add_css_class('dim-label'); empty.set_margin_top(4)
            self.recent_box.append(empty)
            return

        for path in entries:
            card = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=0)
            card.add_css_class('recent-project-card')
            if path == self.selected_recent_path:
                card.add_css_class('selected')
            row = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=6)
            project_row = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=12)
            project_row.add_css_class('home-recent-row')
            glyph = Gtk.Label(label='▤')
            glyph.add_css_class('recent-file-glyph')
            info = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=2)
            info.set_hexpand(True)
            name = Gtk.Label(label=os.path.basename(path), xalign=0)
            name.set_ellipsize(Pango.EllipsizeMode.END)
            name.add_css_class('recent-file-name')
            location = Gtk.Label(label=os.path.dirname(path), xalign=0)
            location.add_css_class('dim-label'); location.add_css_class('caption')
            location.set_ellipsize(Pango.EllipsizeMode.MIDDLE)
            info.append(name); info.append(location)
            project_row.append(glyph); project_row.append(info)

            select = Gtk.ToggleButton()
            select.set_child(project_row)
            select.set_hexpand(True)
            select.add_css_class('recent-select')
            select.set_active(path == self.selected_recent_path)
            select.set_tooltip_text('Seleccionar proyecto para mostrar sus acciones')
            select.connect('toggled', lambda button, p=path: self._select_recent_project(p, button.get_active()))
            # La lista se reconstruye con el primer clic, así que el doble clic
            # se detecta por tiempo y ruta, no con el contador de un widget.
            press = Gtk.GestureClick()
            press.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)
            press.connect('pressed', lambda *_a, p=path: self._on_recent_pressed(p))
            select.add_controller(press)

            remove = Gtk.Button(label='×')
            remove.add_css_class('flat'); remove.add_css_class('circular')
            remove.set_valign(Gtk.Align.CENTER)
            remove.set_tooltip_text('Quitar de la lista (no borra el archivo)')
            remove.connect('clicked', lambda _b, p=path: self._forget_recent(p))
            row.append(select); row.append(remove)
            card.append(row)

            if path == self.selected_recent_path:
                self._append_recent_actions(path, card)
            self.recent_box.append(card)

    def _on_recent_pressed(self, path):
        now = time.monotonic()
        last_path, last_time = getattr(self, '_last_recent_click', (None, 0.0))
        self._last_recent_click = (path, now)
        if last_path == path and now - last_time <= 0.5:
            self._last_recent_click = (None, 0.0)
            # Fuera del evento actual, para no reconstruir la lista dentro de él.
            GLib.idle_add(lambda: self.open_path(path) and False)

    def _select_recent_project(self, path, active):
        if active:
            self.selected_recent_path = path
        elif self.selected_recent_path == path:
            self.selected_recent_path = None
        self._refresh_recent_projects()

    def _append_recent_actions(self, path, parent):
        panel = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=8)
        panel.add_css_class('recent-actions-panel')
        title = Gtk.Label(label='ACCIONES DEL PROYECTO', xalign=0, wrap=True)
        title.add_css_class('recent-selected-title')
        panel.append(title)

        actions = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8)
        actions.set_homogeneous(True)
        open_button = Gtk.Button(label='Abrir proyecto')
        open_button.add_css_class('suggested-action')
        open_button.connect('clicked', lambda *_: self.open_path(path))
        complete_button = Gtk.Button(label='Exportar completo')
        complete_button.connect('clicked', lambda *_: self.export_recent_complete_project(path))
        partial_button = Gtk.Button(label='Exportar una parte')
        partial_button.add_css_class('recent-partial-button')
        partial_button.connect('clicked', lambda *_: self.export_recent_partial(path))
        actions.append(open_button); actions.append(complete_button); actions.append(partial_button)
        panel.append(actions)
        parent.append(panel)

    def _quick_export_recent(self):
        path = self.selected_recent_path
        if not path:
            self.toast('Selecciona primero un proyecto de la lista de recientes.')
            return
        dialog = Adw.AlertDialog.new(
            f'Proyecto: {os.path.basename(path)}',
            'Elige qué hacer con el proyecto seleccionado.')
        dialog.add_response('cancel', 'Cancelar')
        dialog.add_response('open', 'Abrir')
        dialog.add_response('complete', 'Exportar completo')
        dialog.add_response('partial', 'Exportar una parte')
        dialog.set_response_appearance('complete', Adw.ResponseAppearance.SUGGESTED)
        dialog.set_default_response('partial')

        def response(_dialog, answer):
            if answer == 'open':
                self.open_path(path)
            elif answer == 'complete':
                self.export_recent_complete_project(path)
            elif answer == 'partial':
                self.export_recent_partial(path)
        dialog.connect('response', response)
        dialog.present(self)

    def _read_recent_export_project(self, path):
        page = self._find_open_page(path)
        if page and page.current_file:
            title = (page.project_title or '').strip() or Path(path).stem
            story_sections = page.story.get_sections()
            metadata = dict(page.metadata)
            metadata['titulo'] = title
            snapshot = {
                'version': 2,
                'application': 'GuionStudio',
                'title': title,
                'metadata': dict(page.metadata),
                'content': page.get_text(),
                'story_sections': story_sections,
                'highlights': page.editor.export_highlights(),
            }
            return {
                'path': os.path.realpath(path),
                'title': title,
                'content': page.get_text(),
                'story_sections': story_sections,
                'metadata': metadata,
                'highlights': snapshot['highlights'],
                'source_data': snapshot,
                'snapshot_dirty': bool(page._modified),
            }
        try:
            return load_exportable_project(path)
        except (OSError, ValueError, TypeError) as error:
            self.toast(f'No se pudo preparar la exportación: {_error_text(error)}')
            if not os.path.isfile(path):
                self._forget_recent(path, undo=False)
            return None

    def export_recent_partial(self, path=None):
        path = path or self.selected_recent_path
        if not path:
            self.toast('Selecciona un proyecto reciente.')
            return
        project = self._read_recent_export_project(path)
        if not project:
            return

        dialog = Gtk.Dialog(title='Exportar una parte del proyecto', transient_for=self, modal=True)
        dialog.add_button('Cancelar', Gtk.ResponseType.CANCEL)
        dialog.add_button('Elegir archivo…', Gtk.ResponseType.ACCEPT)
        box = dialog.get_content_area()
        box.set_spacing(10)
        box.set_margin_top(16); box.set_margin_bottom(16)
        box.set_margin_start(16); box.set_margin_end(16)

        intro = Gtk.Label(label='Selecciona la parte que quieres exportar y el formato de salida.',
                          xalign=0, wrap=True)
        box.append(intro)
        section_row = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=12)
        section_label = Gtk.Label(label='Contenido', xalign=0)
        section_label.set_width_chars(13)
        section_combo = Gtk.ComboBoxText()
        section_combo.set_hexpand(True)
        available = project_sections(project)
        for key in PARTIAL_SECTION_ORDER:
            status = '' if (available.get(key) or '').strip() else ' · vacío'
            section_combo.append(key, key + status)
        section_combo.set_active_id('Sinopsis' if (available.get('Sinopsis') or '').strip() else 'Guion')
        section_row.append(section_label); section_row.append(section_combo)
        box.append(section_row)

        format_row = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=12)
        format_label = Gtk.Label(label='Formato', xalign=0)
        format_label.set_width_chars(13)
        format_combo = Gtk.ComboBoxText()
        format_combo.set_hexpand(True)
        for ext, label in FORMAT_EXTENSIONS.items():
            format_combo.append(ext, label)
        format_combo.set_active_id('docx')
        format_row.append(format_label); format_row.append(format_combo)
        box.append(format_row)

        def response(dlg, result):
            if result != Gtk.ResponseType.ACCEPT:
                dlg.destroy()
                return
            section = section_combo.get_active_id() or 'Guion'
            fmt = format_combo.get_active_id() or 'docx'
            content = available.get(section, '')
            if not content.strip():
                self.toast(f'La sección «{section}» está vacía en este proyecto.')
                return
            dlg.destroy()
            self._choose_recent_partial_file(path, project, section, fmt)
        dialog.connect('response', response)
        dialog.present()

    def _choose_recent_partial_file(self, path, project, section, fmt):
        extension = fmt
        title = safe_file_stem(project.get('title')) or Path(path).stem
        dlg = Gtk.FileDialog()
        dlg.set_title(f'Exportar {section}')
        dlg.set_initial_name(f'{title} - {section}.{extension}')
        filters = Gio.ListStore.new(Gtk.FileFilter)
        default_filter = None
        for ext, label in FORMAT_EXTENSIONS.items():
            file_filter = Gtk.FileFilter()
            file_filter.set_name(label)
            file_filter.add_pattern(f'*.{ext}')
            filters.append(file_filter)
            if ext == fmt:
                default_filter = file_filter
        dlg.set_filters(filters)
        if default_filter:
            dlg.set_default_filter(default_filter)
        dlg.save(self, None, lambda chooser, result: self._save_recent_partial_done(
            chooser, result, path, project, section, fmt))

    def _save_recent_partial_done(self, chooser, result, recent_path, project, section, fmt):
        try:
            file = chooser.save_finish(result)
        except GLib.Error as error:
            if not _is_dismissed(error):
                self.toast(f'No se pudo exportar: {_error_text(error)}')
            return
        output = file.get_path() if file else None
        if not output:
            return
        extension = '.' + fmt
        if not output.lower().endswith(extension):
            output = os.path.splitext(output)[0] + extension
        try:
            write_section(output, project, section, fmt)
            self.toast(f'{section} exportado: {os.path.basename(output)}')
        except (OSError, ValueError, TypeError) as error:
            self.toast(f'No se pudo exportar {section}: {_error_text(error)}')

    def export_recent_complete_project(self, path=None):
        path = path or self.selected_recent_path
        if not path:
            self.toast('Selecciona un proyecto reciente.')
            return
        project = self._read_recent_export_project(path)
        if not project:
            return
        dialog = Gtk.Dialog(title='Exportar proyecto completo', transient_for=self, modal=True)
        dialog.add_button('Cancelar', Gtk.ResponseType.CANCEL)
        dialog.add_button('Elegir carpeta…', Gtk.ResponseType.ACCEPT)
        box = dialog.get_content_area()
        box.set_spacing(10)
        box.set_margin_top(16); box.set_margin_bottom(16)
        box.set_margin_start(16); box.set_margin_end(16)
        box.append(Gtk.Label(
            label='Se exportarán el guion y las fichas narrativas que tengan contenido. También se incluirá el archivo editable original y los metadatos.',
            wrap=True, xalign=0))
        format_combo = Gtk.ComboBoxText()
        for ext, label in FORMAT_EXTENSIONS.items():
            format_combo.append(ext, label)
        format_combo.set_active_id('docx')
        box.append(format_combo)

        def response(dlg, result):
            if result != Gtk.ResponseType.ACCEPT:
                dlg.destroy()
                return
            fmt = format_combo.get_active_id() or 'docx'
            dlg.destroy()
            chooser = Gtk.FileDialog()
            chooser.set_title('Seleccionar carpeta para el proyecto exportado')
            chooser.select_folder(self, None, lambda c, r: self._export_recent_complete_done(
                c, r, path, project, fmt))
        dialog.connect('response', response)
        dialog.present()

    def _export_recent_complete_done(self, chooser, result, path, project, fmt):
        try:
            folder = chooser.select_folder_finish(result)
        except GLib.Error as error:
            if not _is_dismissed(error):
                self.toast(f'No se pudo seleccionar la carpeta: {_error_text(error)}')
            return
        destination = folder.get_path() if folder else None
        if not destination:
            return
        try:
            output = export_project_package(project, destination, fmt)
            self.toast(f'Proyecto completo exportado en: {output}')
        except (OSError, ValueError, TypeError) as error:
            self.toast(f'No se pudo exportar el proyecto: {_error_text(error)}')

    # ───────────────────────── pestañas / documentos ─────────────────────────

    def _attach_page(self, page):
        tab = self.tab_view.append(page)
        page.tab_page = tab
        page.on_state_changed = self._update_window_title
        page.on_view_changed = self._sync_chrome
        page.on_export_story = self.export_story_word
        page._update_tab_state()
        motion.fade_in(page, duration=300, start=0.72)
        self.tab_view.set_selected_page(tab)
        return tab

    def new_tab(self, *args, text=None):
        page = ScriptPage()
        page.set_text(WELCOME if text is None else text)
        self._attach_page(page)
        page.editor.view.grab_focus()
        return page

    def close_current_tab(self):
        tab = self.tab_view.get_selected_page()
        if tab and tab is not self.home_tab:
            self.tab_view.close_page(tab)

    def _on_close_page(self, tab_view, tab_page):
        if tab_page is self.home_tab:
            tab_view.close_page_finish(tab_page, False)
            return True
        child = tab_page.get_child()
        if isinstance(child, ScriptPage) and child._modified:
            def decided(proceed):
                tab_view.close_page_finish(tab_page, proceed)
            self._ask_unsaved(child, decided)
            return True
        tab_view.close_page_finish(tab_page, True)
        return True

    def _ask_unsaved(self, page, decided):
        dialog = Adw.AlertDialog.new(
            f'¿Guardar los cambios de «{page.get_display_title()}»?',
            'Si no los guardas, se perderán los cambios hechos desde la última vez que guardaste.')
        dialog.add_response('cancel', 'Cancelar')
        dialog.add_response('discard', 'Descartar cambios')
        dialog.add_response('save', 'Guardar')
        dialog.set_response_appearance('discard', Adw.ResponseAppearance.DESTRUCTIVE)
        dialog.set_response_appearance('save', Adw.ResponseAppearance.SUGGESTED)
        dialog.set_default_response('save')
        dialog.set_close_response('cancel')

        def on_response(_dialog, response):
            if response == 'discard':
                page.discard_recovery()
                decided(True)
            elif response == 'save':
                self._save_page(page, decided)
            else:
                decided(False)
        dialog.connect('response', on_response)
        self._select_page(page)
        dialog.present(self)

    def _on_close_request(self, *_args):
        if self._allow_close:
            return False
        dirty = [page for page in self._script_pages() if page._modified]
        if not dirty:
            return False
        names = '\n'.join(f'• {page.get_display_title()}' for page in dirty[:6])
        if len(dirty) > 6:
            names += f'\n… y {len(dirty) - 6} más'
        dialog = Adw.AlertDialog.new(
            '¿Salir con cambios sin guardar?',
            f'Estos documentos tienen cambios sin guardar:\n{names}')
        dialog.add_response('cancel', 'Cancelar')
        dialog.add_response('discard', 'Salir sin guardar')
        dialog.add_response('save', 'Guardar todo')
        dialog.set_response_appearance('discard', Adw.ResponseAppearance.DESTRUCTIVE)
        dialog.set_response_appearance('save', Adw.ResponseAppearance.SUGGESTED)
        dialog.set_default_response('save')
        dialog.set_close_response('cancel')

        def leave():
            self._allow_close = True
            self.close()

        def on_response(_dialog, response):
            if response == 'discard':
                for page in dirty:
                    page.discard_recovery()
                leave()
            elif response == 'save':
                def finished(ok):
                    if ok:
                        leave()
                    else:
                        self.toast('Algunos documentos no se pudieron guardar. '
                                   'Revisa los avisos antes de salir.')
                self._save_sequence(dirty, finished)
        dialog.connect('response', on_response)
        dialog.present(self)
        return True

    def _save_sequence(self, pages, done):
        if not pages:
            done(True)
            return
        page, rest = pages[0], pages[1:]
        self._select_page(page)
        self._save_page(page, lambda ok: self._save_sequence(rest, done) if ok else done(False))

    def _on_tab_changed(self, *args):
        page = self.current_page()
        if page:
            self._last_page = page
        self._sync_chrome()

    def _update_window_title(self, *args):
        page = self.current_page()
        if page:
            star = " •" if page._modified else ""
            self.set_title(f"{page.get_display_title()}{star} — GuionStudio")
        else:
            self.set_title("GuionStudio")

    def _on_sidebar_toggled(self, btn):
        page = self.current_page()
        if page:
            page.set_sidebar_visible(btn.get_active())

    # ───────────────────────── abrir ─────────────────────────

    def open_file(self):
        dlg = Gtk.FileDialog()
        dlg.set_title("Abrir guion")
        f_all = Gtk.FileFilter(); f_all.set_name("Todos los compatibles")
        for pattern in ("*.guion", "*.json", "*.fountain", "*.txt"):
            f_all.add_pattern(pattern)
        f1 = Gtk.FileFilter(); f1.set_name("Proyectos (*.guion, *.json)")
        f1.add_pattern("*.guion"); f1.add_pattern("*.json")
        f2 = Gtk.FileFilter(); f2.set_name("Fountain (*.fountain)"); f2.add_pattern("*.fountain")
        f3 = Gtk.FileFilter(); f3.set_name("Texto (*.txt)"); f3.add_pattern("*.txt")
        store = Gio.ListStore.new(Gtk.FileFilter)
        for f in (f_all, f1, f2, f3):
            store.append(f)
        dlg.set_filters(store)
        dlg.set_default_filter(f_all)
        dlg.open(self, None, self._on_open_done)

    def _on_open_done(self, dlg, result):
        try:
            f = dlg.open_finish(result)
        except GLib.Error as e:
            if not _is_dismissed(e):
                self.toast(f"No se pudo abrir: {e.message}")
            return
        if not f:
            return
        path = f.get_path()
        if not path:
            self.toast("Solo se pueden abrir archivos locales.")
            return
        self.open_path(path)

    def _find_open_page(self, path):
        target = os.path.realpath(path)
        for page in self._script_pages():
            for candidate in (page.current_file, page.imported_from):
                if candidate and os.path.realpath(candidate) == target:
                    return page
        return None

    def open_path(self, path):
        existing = self._find_open_page(path)
        if existing:
            self._select_page(existing)
            existing.focus_active_view()
            existing.toast('Ese proyecto ya estaba abierto')
            return existing

        page = ScriptPage()
        try:
            notice = page.load_from(path)
        except (OSError, ValueError) as error:
            self.toast(f"No se pudo abrir «{os.path.basename(path)}»: {_error_text(error)}")
            if not os.path.isfile(path):
                self._forget_recent(path, undo=False)
            return None
        self._attach_page(page)
        self._remember_recent(path)
        page.toast(notice or f"Abierto: {os.path.basename(path)}")
        page.focus_active_view()
        return page

    # ───────────────────────── guardar ─────────────────────────

    def save_current(self):
        page = self.current_page()
        if page:
            self._save_page(page)

    def save_as_current(self):
        page = self.current_page()
        if page:
            self._save_as(page)

    def _save_page(self, page, done=None):
        if page.current_file:
            ok = self._do_save(page, page.current_file)
            if done:
                done(ok)
        else:
            self._save_as(page, done)

    def _save_as(self, page, done=None):
        dlg = Gtk.FileDialog()
        dlg.set_title("Guardar guion")
        dlg.set_initial_name(page.suggested_file_name())
        f = Gtk.FileFilter(); f.set_name("Proyecto de guion (*.guion)"); f.add_pattern("*.guion")
        store = Gio.ListStore.new(Gtk.FileFilter); store.append(f)
        dlg.set_filters(store)
        dlg.set_default_filter(f)
        dlg.save(self, None, lambda d, r: self._on_save_done(d, r, page, done))

    def _on_save_done(self, dlg, result, page, done=None):
        try:
            f = dlg.save_finish(result)
        except GLib.Error as e:
            if not _is_dismissed(e):
                page.toast(f"No se pudo guardar: {e.message}")
            if done:
                done(False)
            return
        path = f.get_path() if f else None
        if not path:
            if done:
                done(False)
            return
        if not path.lower().endswith(('.guion', '.json')):
            path += '.guion'
        ok = self._do_save(page, path)
        if done:
            done(ok)

    def _show_action_feedback(self, kind='saved'):
        """Confirmación visual breve en el control de guardado/exportación."""
        if self._feedback_timeout_id:
            GLib.source_remove(self._feedback_timeout_id)
            self._feedback_timeout_id = 0
        icon = 'emblem-ok-symbolic' if kind == 'saved' else 'document-export-symbolic'
        self.save_btn.set_child(icon_widget(icon, '✓' if kind == 'saved' else '⇧', 18))
        self.save_btn.add_css_class('action-success')
        self.save_btn.set_tooltip_text('Guardado correctamente' if kind == 'saved' else 'Exportación completada')
        def restore():
            self._feedback_timeout_id = 0
            self.save_btn.set_child(icon_widget('document-save-symbolic', '↓', 18))
            self.save_btn.remove_css_class('action-success')
            self.save_btn.set_tooltip_text('Guardar (Ctrl+S)')
            return GLib.SOURCE_REMOVE
        self._feedback_timeout_id = GLib.timeout_add(1250, restore)

    def _do_save(self, page, path):
        try:
            page.save_to(path)
        except (OSError, ValueError, TypeError) as error:
            page.toast(f"No se pudo guardar: {_error_text(error)}")
            return False
        self._remember_recent(path)
        page.toast(f"Guardado: {os.path.basename(path)}")
        self._show_action_feedback('saved')
        self._update_window_title()
        return True

    # ───────────────────────── exportar ─────────────────────────

    def export_story_word(self, page=None):
        page = page if isinstance(page, ScriptPage) else self.current_page()
        if not page:
            return
        if not page.story_export_sections():
            page.toast('La historia está vacía: escribe en alguna ficha antes de exportar.')
            return
        dlg = Gtk.FileDialog()
        dlg.set_title("Guardar la historia en Word")
        stem = safe_file_stem(page.project_title) or \
            os.path.splitext(page.get_display_title())[0] or "Historia"
        dlg.set_initial_name(f"{stem} - Historia.docx")
        f = Gtk.FileFilter(); f.set_name("Documento de Word (*.docx)"); f.add_pattern("*.docx")
        store = Gio.ListStore.new(Gtk.FileFilter); store.append(f)
        dlg.set_filters(store)
        dlg.set_default_filter(f)
        dlg.save(self, None, lambda d, r: self._on_story_word_done(d, r, page))

    def _on_story_word_done(self, dlg, result, page):
        try:
            f = dlg.save_finish(result)
        except GLib.Error as e:
            if not _is_dismissed(e):
                page.toast(f"No se pudo exportar: {e.message}")
            return
        path = f.get_path() if f else None
        if not path:
            return
        if not path.lower().endswith('.docx'):
            path += '.docx'
        sections = page.story_export_sections()
        title = page.project_title or os.path.splitext(page.get_display_title())[0]
        try:
            write_docx(path, title, sections, subtitle='Desarrollo de la historia')
        except (OSError, ValueError, TypeError) as error:
            page.toast(f"No se pudo exportar: {_error_text(error)}")
            return
        page.toast(f"Historia guardada en Word: {os.path.basename(path)}")

    def edit_project_metadata(self):
        page = self.current_page()
        if not page:
            return
        dialog = Gtk.Dialog(title='Datos del proyecto', transient_for=self, modal=True)
        dialog.add_button('Cancelar', Gtk.ResponseType.CANCEL)
        dialog.add_button('Guardar datos', Gtk.ResponseType.ACCEPT)
        box = dialog.get_content_area()
        box.set_spacing(8); box.set_margin_top(14); box.set_margin_bottom(14)
        box.set_margin_start(14); box.set_margin_end(14)
        fields = [('guionista', 'Guionista'), ('version', 'Versión'), ('fecha', 'Fecha'),
                  ('productora', 'Productora'), ('tipo de metraje', 'Tipo de metraje')]
        entries = {}
        for key, label in fields:
            row = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=10)
            lbl = Gtk.Label(label=label, xalign=0); lbl.set_width_chars(16)
            entry = Gtk.Entry(); entry.set_hexpand(True); entry.set_text(str(page.metadata.get(key, '')))
            row.append(lbl); row.append(entry); box.append(row); entries[key] = entry

        def done(d, response):
            if response == Gtk.ResponseType.ACCEPT:
                page.metadata = {k: v.get_text().strip() for k, v in entries.items()}
                page._mark_modified(); page.toast('Datos del proyecto actualizados.')
            d.destroy()
        dialog.connect('response', done); dialog.present()

    def export_complete_project(self):
        page = self.current_page()
        if not page:
            return
        dialog = Gtk.Dialog(title='Exportar proyecto completo', transient_for=self, modal=True)
        dialog.add_button('Cancelar', Gtk.ResponseType.CANCEL)
        dialog.add_button('Elegir carpeta…', Gtk.ResponseType.ACCEPT)
        box = dialog.get_content_area(); box.set_spacing(8)
        box.set_margin_top(14); box.set_margin_bottom(14); box.set_margin_start(14); box.set_margin_end(14)
        box.append(Gtk.Label(label='Se crearán carpetas independientes para Guion, Argumento, Sinopsis, Storyline, Logline y Escaleta.', wrap=True, xalign=0))
        fmt = Gtk.ComboBoxText()
        for ext, label in FORMAT_EXTENSIONS.items():
            fmt.append(ext, label)
        fmt.set_active_id('docx'); box.append(fmt)

        def response(d, resp):
            if resp != Gtk.ResponseType.ACCEPT:
                d.destroy(); return
            extension = fmt.get_active_id() or 'docx'; d.destroy()
            chooser = Gtk.FileDialog(); chooser.set_title('Seleccionar carpeta de exportación')
            chooser.select_folder(self, None, lambda c, r: self._export_project_folder_done(c, r, page, extension))
        dialog.connect('response', response); dialog.present()

    def _export_project_folder_done(self, chooser, result, page, extension):
        try:
            folder = chooser.select_folder_finish(result)
            root = folder.get_path() if folder else None
        except GLib.Error as exc:
            if not _is_dismissed(exc):
                page.toast(f'No se pudo exportar el proyecto: {_error_text(exc)}')
            return
        if not root:
            return
        try:
            title = safe_file_stem(page.project_title or page.get_display_title()) or 'Proyecto'
            sections = [('Guion', page.get_text())] + page.story_export_sections()
            from .parser import extract_outline
            outline = extract_outline(page.get_text())
            sections.append(('Escaleta', '\n'.join(
                str(item.get('text', '') if isinstance(item, dict) else item)
                for item in outline)))
            meta = {'titulo': page.project_title or title, **page.metadata,
                    'fecha_exportacion': datetime.date.today().isoformat(),
                    'archivos': [name for name, content in sections if content.strip()]}
            project_dir = os.path.join(root, title); os.makedirs(project_dir, exist_ok=True)
            for name, content in sections:
                if not content.strip():
                    continue
                directory = os.path.join(project_dir, safe_file_stem(name))
                os.makedirs(directory, exist_ok=True)
                path = os.path.join(directory, f'{safe_file_stem(name)}_{title}.{extension}')
                if extension == 'docx':
                    if name == 'Guion':
                        write_script_docx(path, content, title,
                                          author=page.metadata.get('guionista', 'GuionStudio'),
                                          metadata=page.metadata)
                    else:
                        details = ' · '.join(f'{k}: {v}' for k, v in page.metadata.items() if v)
                        write_docx(path, f'{name}: {title}', [(name, content)],
                                   subtitle=details, author=page.metadata.get('guionista', ''))
                elif extension == 'pdf':
                    write_script_pdf(path, content, f'{name}: {title}', metadata=page.metadata)
                elif extension == 'html':
                    _atomic_text_write(path, export_html(content, f'{name}: {title}', page.metadata))
                elif extension == 'rtf':
                    _atomic_text_write(path, export_rtf(content, {'titulo': f'{name}: {title}', **page.metadata}))
                elif extension == 'fountain':
                    _atomic_text_write(path, export_fountain(content, f'{name}: {title}', page.metadata))
                else:
                    body = (f'{name.upper()} — {title}\n' +
                            ' | '.join(f'{k}: {v}' for k, v in meta.items() if v and k != 'archivos') +
                            '\n\n' + content)
                    _atomic_text_write(path, body)
            _atomic_text_write(os.path.join(project_dir, 'metadata.json'),
                               json.dumps(meta, ensure_ascii=False, indent=2))
            page.toast(f'Proyecto exportado en: {project_dir}')
        except (OSError, ValueError, TypeError) as exc:
            page.toast(f'No se pudo exportar el proyecto: {_error_text(exc)}')

    def spanish_spellcheck(self):
        page = self.current_page()
        if not page:
            self.toast('Abre un proyecto para configurar el diccionario.')
            return

        script_checker = getattr(page.editor, 'spellchecker', None)
        story_checker = getattr(page.story, 'spellchecker', None)
        checker = story_checker if page.view_name == 'story' else script_checker
        if checker is None:
            self.toast('No se pudo inicializar el corrector ortográfico.')
            return

        from .spelling import LANGUAGES, DOWNLOADABLE_LANGUAGES
        dialog = Gtk.Dialog(title='Diccionario y corrección ortográfica', transient_for=self, modal=True)
        dialog.add_button('Cerrar', Gtk.ResponseType.CLOSE)
        dialog.add_button('Instalar diccionarios españoles', 1002)
        dialog.add_button('Descargar idioma', 1001)
        dialog.add_button('Activar idioma', Gtk.ResponseType.APPLY)
        box = dialog.get_content_area()
        box.set_spacing(10)
        for side in ('top', 'bottom', 'start', 'end'):
            getattr(box, f'set_margin_{side}')(16)

        box.append(Gtk.Label(label='Idioma de corrección', xalign=0))
        selector = Gtk.ComboBoxText()
        status = Gtk.Label(label='', xalign=0, wrap=True)
        status.set_max_width_chars(68)

        def refresh_language_selector():
            selector.remove_all()
            for code, label in LANGUAGES.items():
                installed = code in checker.available
                suffix = ' — instalado' if installed else (' — descargar' if code in DOWNLOADABLE_LANGUAGES else ' — incluido en la versión española')
                selector.append(code, label + suffix)
            active = checker.language if checker.language in LANGUAGES else 'es_ES'
            selector.set_active_id(active)
            status.set_text(checker.status_message())

        refresh_language_selector()
        box.append(selector)
        box.append(status)
        note = Gtk.Label(
            label=('Las palabras dudosas se subrayan en rojo tanto en el guion como en las fichas '
                   'de Argumento, Sinopsis, Storyline y Logline. Haz clic derecho sobre una palabra '
                   'subrayada para ver sugerencias. GuionStudio no modifica el texto automáticamente. '
                   'Los diccionarios adicionales se descargan desde LibreOffice y quedan guardados '
                   'en tu perfil de usuario.'),
            xalign=0, wrap=True
        )
        note.add_css_class('dim-label')
        box.append(note)

        def sync_language(code):
            results = []
            for target in (script_checker, story_checker):
                if target and code in target.available:
                    results.append(target.set_language(code))
            return bool(results) and all(results)

        def on_response(dlg, response):
            code = selector.get_active_id()
            if response == 1001:
                if code not in DOWNLOADABLE_LANGUAGES:
                    status.set_text('Selecciona un idioma adicional disponible para descarga.')
                    return
                status.set_text(f'Descargando {LANGUAGES[code]}…')
                for button in dlg.get_widget_for_response(1001), dlg.get_widget_for_response(Gtk.ResponseType.APPLY):
                    if button:
                        button.set_sensitive(False)

                def download_worker():
                    result = checker.download_dictionary(code)
                    GLib.idle_add(finish_download, result)

                def finish_download(result):
                    success, message = result
                    if success:
                        for target in (script_checker, story_checker):
                            if target:
                                target._load_backend()
                                target._schedule_scan()
                        refresh_language_selector()
                    status.set_text(message)
                    for button in dlg.get_widget_for_response(1001), dlg.get_widget_for_response(Gtk.ResponseType.APPLY):
                        if button:
                            button.set_sensitive(True)
                    return GLib.SOURCE_REMOVE

                threading.Thread(target=download_worker, daemon=True).start()
                return
            if response == 1002:
                if checker.install_components():
                    for target in (script_checker, story_checker):
                        if target:
                            target._load_backend()
                    refresh_language_selector()
                    status.set_text('Diccionarios españoles instalados. ' + checker.status_message())
                else:
                    status.set_text('No se pudieron instalar los diccionarios españoles incluidos en esta versión.')
                return
            if response == Gtk.ResponseType.APPLY:
                if code not in checker.available:
                    status.set_text(f'{LANGUAGES.get(code, code)} aún no está instalado. Pulsa «Descargar idioma».')
                    return
                if sync_language(code):
                    status.set_text(f'Idioma activo: {LANGUAGES.get(code, code)}.')
                else:
                    status.set_text('No se pudo activar el idioma seleccionado.')
                return
            dlg.destroy()

        dialog.connect('response', on_response)
        dialog.present()

    def find_replace_dialog(self):
        page = self.current_page()
        if not page:
            return
        editor = page.editor
        dialog = Gtk.Dialog(title='Buscar y reemplazar', transient_for=self, modal=True)
        dialog.add_button('Cerrar', Gtk.ResponseType.CLOSE)
        box = dialog.get_content_area(); box.set_spacing(8)
        box.set_margin_top(12); box.set_margin_bottom(12); box.set_margin_start(12); box.set_margin_end(12)
        find = Gtk.Entry(); find.set_placeholder_text('Texto que deseas buscar')
        replace = Gtk.Entry(); replace.set_placeholder_text('Reemplazar por')
        box.append(find); box.append(replace)
        status = Gtk.Label(label='', xalign=0); box.append(status)
        actions = Gtk.Box(spacing=8)
        nxt = Gtk.Button(label='Buscar siguiente'); one = Gtk.Button(label='Reemplazar selección')
        allb = Gtk.Button(label='Reemplazar todos')
        for b in (nxt, one, allb):
            actions.append(b)
        box.append(actions)

        def search():
            needle = find.get_text()
            if not needle:
                return
            buf = editor.buffer; start = buf.get_iter_at_mark(buf.get_insert())
            found = start.forward_search(needle, Gtk.TextSearchFlags.CASE_INSENSITIVE, None)
            if not found:
                found = buf.get_start_iter().forward_search(needle, Gtk.TextSearchFlags.CASE_INSENSITIVE, None)
            if found:
                a, b = found; buf.select_range(a, b); editor.view.scroll_to_iter(a, .15, False, 0, 0)
                status.set_text('Coincidencia encontrada.')
            else:
                status.set_text('No se encontraron coincidencias.')

        def replace_one(*_):
            buf = editor.buffer; bounds = buf.get_selection_bounds()
            if bounds and buf.get_text(*bounds, True).casefold() == find.get_text().casefold():
                a, b = bounds
                editor.replace_range_preserving_highlights(a, b, replace.get_text())
            search()

        def replace_all(*_):
            import re
            needle = find.get_text()
            if not needle:
                return
            buf = editor.buffer; text = buf.get_text(buf.get_start_iter(), buf.get_end_iter(), True)
            matches = list(re.finditer(re.escape(needle), text, re.IGNORECASE))
            buf.begin_user_action()
            try:
                for match in reversed(matches):
                    editor.replace_range_preserving_highlights(
                        match.start(), match.end(), replace.get_text())
            finally:
                buf.end_user_action()
            if matches and editor.on_user_changed:
                editor.on_user_changed()
            status.set_text(f'{len(matches)} reemplazo(s) realizado(s).')
        nxt.connect('clicked', lambda *_: search()); one.connect('clicked', replace_one); allb.connect('clicked', replace_all)
        dialog.connect('response', lambda d, _r: d.destroy()); dialog.present()

    def export_dialog(self):
        page = self.current_page()
        if not page:
            return
        dlg = Gtk.FileDialog()
        dlg.set_title("Exportar guion")
        base = os.path.splitext(page.get_display_title())[0] or "guion"
        dlg.set_initial_name(base + ".docx")
        fd = Gtk.FileFilter(); fd.set_name("Documento de Word (*.docx)"); fd.add_pattern("*.docx")
        fp = Gtk.FileFilter(); fp.set_name("Documento PDF (*.pdf)"); fp.add_pattern("*.pdf")
        ft = Gtk.FileFilter(); ft.set_name("Texto plano (*.txt)"); ft.add_pattern("*.txt")
        fh = Gtk.FileFilter(); fh.set_name("HTML (*.html)"); fh.add_pattern("*.html")
        fw = Gtk.FileFilter(); fw.set_name("Word RTF (*.rtf)"); fw.add_pattern("*.rtf")
        ff = Gtk.FileFilter(); ff.set_name("Fountain (*.fountain)"); ff.add_pattern("*.fountain")
        store = Gio.ListStore.new(Gtk.FileFilter)
        for f in (fd, fp, ft, fh, fw, ff):
            store.append(f)
        dlg.set_filters(store)
        dlg.set_default_filter(fd)
        dlg.save(self, None, lambda d, r: self._on_export_done(d, r, page))

    def _on_export_done(self, dlg, result, page):
        try:
            f = dlg.save_finish(result)
        except GLib.Error as e:
            if not _is_dismissed(e):
                page.toast(f"No se pudo exportar: {e.message}")
            return
        path = f.get_path() if f else None
        if not path:
            return
        lowered = path.lower()
        if not lowered.endswith(('.docx', '.pdf', '.html', '.rtf', '.fountain', '.txt')):
            path += '.docx'
            lowered = path.lower()
        text = page.get_text()
        title = page.project_title or os.path.splitext(page.get_display_title())[0] or "Guion"

        try:
            if lowered.endswith('.docx'):
                write_script_docx(path, text, title,
                                  author=page.metadata.get('guionista', 'GuionStudio'),
                                  metadata=page.metadata)
            elif lowered.endswith('.pdf'):
                write_script_pdf(path, text, title, metadata=page.metadata)
            elif lowered.endswith('.html'):
                _atomic_text_write(path, export_html(text, title, page.metadata))
            elif lowered.endswith('.rtf'):
                _atomic_text_write(path, export_rtf(text, {'titulo': title, **page.metadata}))
            elif lowered.endswith('.fountain'):
                _atomic_text_write(path, export_fountain(text, title, page.metadata))
            else:
                _atomic_text_write(path, export_txt(text, title, page.metadata))
        except (OSError, ValueError, TypeError) as error:
            page.toast(f"No se pudo exportar: {_error_text(error)}")
            return
        page.toast(f"Exportado: {os.path.basename(path)}")
        self._show_action_feedback('exported')
