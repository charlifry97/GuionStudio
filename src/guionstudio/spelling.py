# spelling.py
#
# Revisión ortográfica no intrusiva para el editor de GuionStudio.
# Spylls/Hunspell y los diccionarios se incluyen en Flatpak; PyEnchant es opcional.

import json
import logging
import os
import re
import shutil
import sys
import threading
import urllib.request
import urllib.error

import gi
gi.require_version('Gtk', '4.0')
from gi.repository import Gtk, Gdk, GLib, Pango


LANGUAGES = {
    'es_ES': 'Español (España)',
    'es_MX': 'Español (México)',
    'en_US': 'Inglés (Estados Unidos)',
    'en_GB': 'Inglés (Reino Unido)',
    'fr_FR': 'Francés',
    'de_DE': 'Alemán',
    'it_IT': 'Italiano',
    'pt_BR': 'Portugués (Brasil)',
    'pt_PT': 'Portugués (Portugal)',
    'nl_NL': 'Neerlandés',
    'ca_ES': 'Catalán',
    'ru_RU': 'Ruso',
}

# Diccionarios Hunspell publicados por LibreOffice. Cada entrada indica la
# carpeta y los nombres reales de los archivos upstream; se guardan localmente
# con el código normalizado que utiliza GuionStudio.
DOWNLOADABLE_LANGUAGES = {
    'en_US': ('en', 'en_US'),
    'en_GB': ('en', 'en_GB'),
    'fr_FR': ('fr_FR', 'fr'),
    'de_DE': ('de', 'de_DE_frami'),
    'it_IT': ('it_IT', 'it_IT'),
    'pt_BR': ('pt_BR', 'pt_BR'),
    'pt_PT': ('pt_PT', 'pt_PT'),
    'nl_NL': ('nl_NL', 'nl_NL'),
    'ca_ES': ('ca', 'ca'),
    'ru_RU': ('ru_RU', 'ru_RU'),
}
BUNDLED_LANGUAGES = ('es_ES', 'es_MX')
DICTIONARY_BASE_URL = 'https://raw.githubusercontent.com/LibreOffice/dictionaries/master'
WORD_RE = re.compile(r"[A-Za-zÁÉÍÓÚÜÑáéíóúüñА-Яа-яЁё]+", re.UNICODE)

_LOG = logging.getLogger(__name__)


def _settings_path():
    base = os.environ.get('XDG_CONFIG_HOME', os.path.join(os.path.expanduser('~'), '.config'))
    return os.path.join(base, 'guionstudio', 'spelling.json')


class SpellChecker:
    """Subraya errores probables y ofrece correcciones desde el menú contextual."""

    def __init__(self, editor):
        self.editor = editor
        self.dictionary = None
        self.enchant = None
        self._spylls_dictionary = None
        self._spylls_available = []
        self.backend_name = None
        self.dictionary_code = None
        self.available = []
        self.language = self._load_language()
        self._personal_words_cache = {}
        self._source = 0
        self._popover = None
        self._buffer_handler = None
        self._hover_source = 0
        self._hover_target = None
        self._hover_opened_word = None
        self._popover_leave_source = 0
        self.tag = self._error_tag(editor.buffer)
        self._load_backend()
        self._buffer_handler = editor.buffer.connect('changed', self._on_changed)
        # El menú se invoca exclusivamente con clic derecho sobre la palabra.
        click = Gtk.GestureClick()
        click.set_button(3)
        click.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)
        click.connect('pressed', self._on_secondary_click)
        editor.view.add_controller(click)

        # Menú automático al mantener el puntero sobre un error. El temporizador
        # se reinicia solo al cambiar de palabra, no en cada evento de movimiento.
        motion = Gtk.EventControllerMotion.new()
        motion.connect('motion', self._on_pointer_motion)
        motion.connect('leave', self._on_pointer_leave)
        editor.view.add_controller(motion)
        self._motion_controller = motion
        self._schedule_scan()

    def _load_language(self):
        try:
            with open(_settings_path(), encoding='utf-8') as f:
                value = json.load(f).get('language', 'es_ES')
            return value if value in LANGUAGES else 'es_ES'
        except (OSError, ValueError, AttributeError):
            return 'es_ES'

    def _save_language(self):
        path = _settings_path()
        try:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, 'w', encoding='utf-8') as f:
                json.dump({'language': self.language}, f, ensure_ascii=False, indent=2)
        except OSError:
            pass

    @staticmethod
    def _user_dictionary_dir():
        base = os.environ.get('XDG_DATA_HOME', os.path.join(os.path.expanduser('~'), '.local', 'share'))
        return os.path.join(base, 'guionstudio', 'dictionaries')

    @staticmethod
    def _bundled_dictionary_dirs():
        module_dir = os.path.dirname(os.path.abspath(__file__))
        candidates = [
            os.path.join(module_dir, '..', 'dictionaries'),
            os.path.join(sys.prefix, 'share', 'guionstudio', 'dictionaries'),
        ]
        result = []
        for candidate in candidates:
            candidate = os.path.abspath(candidate)
            if candidate not in result and os.path.isdir(candidate):
                result.append(candidate)
        return result

    def _personal_dictionary_path(self, language=None):
        code = language or self.language
        return os.path.join(self._user_dictionary_dir(), f'personal-{code}.json')

    def _load_personal_words(self, language=None):
        code = language or self.language
        if code in self._personal_words_cache:
            return set(self._personal_words_cache[code])
        path = self._personal_dictionary_path(code)
        try:
            with open(path, encoding='utf-8') as f:
                data = json.load(f)
            words = data.get('words', []) if isinstance(data, dict) else []
            result = {str(word).strip().casefold() for word in words if str(word).strip()}
        except (OSError, ValueError, TypeError, AttributeError):
            result = set()
        self._personal_words_cache[code] = result
        return set(result)

    def add_to_dictionary(self, word, language=None):
        """Guarda una palabra aceptada por el usuario en su diccionario personal."""
        code = language or self.language
        word = str(word).strip()
        if code not in LANGUAGES or code not in self.available or not WORD_RE.fullmatch(word):
            return False
        path = self._personal_dictionary_path(code)
        temporary = path + '.tmp'
        try:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            words = self._load_personal_words(code)
            words.add(word.casefold())
            with open(temporary, 'w', encoding='utf-8') as f:
                json.dump({'language': code, 'words': sorted(words)}, f, ensure_ascii=False, indent=2)
            os.replace(temporary, path)
            self._personal_words_cache[code] = words
        except OSError:
            try:
                if os.path.exists(temporary):
                    os.remove(temporary)
            except OSError:
                pass
            return False
        self._schedule_scan()
        return True

    def _dictionary_prefix(self, language):
        filename = f'{language}.aff'
        directories = [self._user_dictionary_dir(), *self._bundled_dictionary_dirs()]
        for directory in directories:
            aff = os.path.join(directory, filename)
            dic = os.path.join(directory, f'{language}.dic')
            if os.path.isfile(aff) and os.path.isfile(dic):
                return os.path.join(directory, language)
        return None

    def components_installed_for_user(self, language=None):
        languages = [language] if language else list(BUNDLED_LANGUAGES)
        directory = self._user_dictionary_dir()
        return all(
            os.path.isfile(os.path.join(directory, f'{code}.aff'))
            and os.path.isfile(os.path.join(directory, f'{code}.dic'))
            for code in languages
        )

    def download_dictionary(self, language):
        """Descarga e instala un diccionario Hunspell en el perfil del usuario."""
        if language not in DOWNLOADABLE_LANGUAGES:
            return False, 'Este idioma no está disponible para descarga desde GuionStudio.'
        folder, upstream_stem = DOWNLOADABLE_LANGUAGES[language]
        destination = self._user_dictionary_dir()
        temporary_paths = []
        try:
            os.makedirs(destination, exist_ok=True)
            for extension in ('aff', 'dic'):
                url = f'{DICTIONARY_BASE_URL}/{folder}/{upstream_stem}.{extension}'
                request = urllib.request.Request(
                    url, headers={'User-Agent': 'GuionStudio/2.1.18 dictionary manager'}
                )
                with urllib.request.urlopen(request, timeout=35) as response:
                    data = response.read(32 * 1024 * 1024 + 1)
                if not data or len(data) > 32 * 1024 * 1024:
                    raise ValueError(f'Archivo {extension} vacío o demasiado grande.')
                temp = os.path.join(destination, f'.{language}.{extension}.download')
                with open(temp, 'wb') as stream:
                    stream.write(data)
                temporary_paths.append((temp, os.path.join(destination, f'{language}.{extension}')))
            for temp, final in temporary_paths:
                os.replace(temp, final)
        except (OSError, urllib.error.URLError, ValueError) as error:
            for temp, _final in temporary_paths:
                try:
                    os.remove(temp)
                except OSError:
                    pass
            return False, f'No se pudo descargar el diccionario: {error}'
        return True, f'{LANGUAGES[language]} instalado correctamente.'

    def install_components(self):
        """Instala los diccionarios españoles incluidos en el paquete Flatpak."""
        sources = self._bundled_dictionary_dirs()
        if not sources:
            return False
        source_dir = next((directory for directory in sources
                           if all(os.path.isfile(os.path.join(directory, f'{code}.{ext}'))
                                  for code in BUNDLED_LANGUAGES for ext in ('aff', 'dic'))), None)
        if not source_dir:
            return False
        destination = self._user_dictionary_dir()
        try:
            os.makedirs(destination, exist_ok=True)
            for code in BUNDLED_LANGUAGES:
                for extension in ('aff', 'dic'):
                    shutil.copy2(
                        os.path.join(source_dir, f'{code}.{extension}'),
                        os.path.join(destination, f'{code}.{extension}'),
                    )
        except OSError:
            return False
        self._load_backend()
        if self.language not in self.available:
            self.language = 'es_ES'
        self.set_language(self.language)
        return self.dictionary is not None

    def rebind_buffer(self, buffer):
        """Mueve el corrector a otra ficha sin duplicar controladores del ratón."""
        old = getattr(self.editor, 'buffer', None)
        if old is buffer:
            self._schedule_scan()
            return
        if old is not None and self._buffer_handler is not None:
            try:
                old.disconnect(self._buffer_handler)
            except (TypeError, RuntimeError):
                pass
        self.editor.view.set_buffer(buffer)
        # El adaptador expone buffer dinámicamente; el tag debe existir en cada ficha.
        self.tag = self._error_tag(buffer)
        self._buffer_handler = buffer.connect('changed', self._on_changed)
        self._schedule_scan()

    def _load_backend(self):
        self.dictionary = None
        self.dictionary_code = None
        self.backend_name = None
        self.enchant = None
        self._spylls_dictionary = None
        self.available = []
        enchant_languages = set()
        try:
            import enchant
            self.enchant = enchant
            enchant_languages = set(enchant.list_languages())
        except Exception:
            self.enchant = None

        # Spylls es un motor Hunspell escrito en Python puro. Se incluye en
        # Flatpak para que el corrector no dependa de bibliotecas del anfitrión.
        try:
            from spylls.hunspell import Dictionary as SpyllsDictionary
            self._spylls_dictionary = SpyllsDictionary
            self._spylls_available = [
                code for code in LANGUAGES if self._dictionary_prefix(code)
            ]
        except Exception:
            self._spylls_dictionary = None
            self._spylls_available = []

        user_languages = {
            code for code in LANGUAGES if self._dictionary_prefix(code)
        }
        self._spylls_available = sorted(set(self._spylls_available) | user_languages)
        self.available = sorted(
            (enchant_languages | set(self._spylls_available)) & set(LANGUAGES)
        )
        preferred = self.language if self.language in self.available else None
        if preferred is None:
            preferred = next((code for code in ('es_ES', 'es_MX') if code in self.available), None)
        if preferred:
            self._activate_language(preferred)

    def _activate_language(self, language):
        if self.enchant:
            try:
                if language in self.enchant.list_languages():
                    self.dictionary = self.enchant.Dict(language)
                    self.dictionary_code = language
                    self.backend_name = 'PyEnchant / Enchant'
                    self.language = language
                    return True
            except Exception:
                self.dictionary = None
        if self._spylls_dictionary and language in self._spylls_available:
            try:
                prefix = self._dictionary_prefix(language)
                self.dictionary = self._spylls_dictionary.from_files(prefix)
                self.dictionary_code = language
                self.backend_name = 'Hunspell (Spylls)'
                self.language = language
                return True
            except Exception:
                self.dictionary = None
        self.dictionary = None
        self.dictionary_code = None
        self.backend_name = None
        return False

    def _check_word(self, word):
        if word.casefold() in self._load_personal_words():
            return True
        if not self.dictionary:
            return True
        if self.backend_name == 'Hunspell (Spylls)':
            return bool(self.dictionary.lookup(word))
        return bool(self.dictionary.check(word))

    def _suggest(self, word):
        """Devuelve sugerencias como lista, independientemente del backend.

        Spylls/Hunspell puede entregar un generador, mientras que otros
        backends suelen devolver una lista. Normalizamos aquí la interfaz
        para que el menú pueda limitar y recorrer las sugerencias.
        """
        if not self.dictionary:
            return []
        try:
            result = self.dictionary.suggest(word)
            if result is None:
                return []
            return list(result)
        except Exception:
            return []

    def _other_languages(self, word, active):
        """Idiomas instalados, distintos del activo, que reconocen la palabra."""
        loaded = self.__dict__.setdefault('_other_dictionaries', {})
        found = []
        for code in list(self.available):
            if code == active:
                continue
            try:
                if code not in loaded:
                    if self.enchant and code in self.enchant.list_languages():
                        loaded[code] = self.enchant.Dict(code).check
                    else:
                        loaded[code] = self._spylls_dictionary.from_files(
                            self._dictionary_prefix(code)).lookup
                if loaded[code](word):
                    found.append(code)
            except Exception:
                _LOG.exception('No se pudo consultar el diccionario %s', code)
        return found

    def _request_suggestions(self, word, on_ready):
        """Calcula las sugerencias fuera del hilo de la interfaz.

        Spylls puede tardar muchos segundos con algunas palabras. Devuelve la
        lista si está lista enseguida; si no, devuelve None y llama a
        `on_ready` en el hilo principal cuando termine.
        """
        cache = self.__dict__.setdefault('_suggestion_cache', {})
        key = (self.dictionary_code, id(self.dictionary), word)
        if key in cache:
            return cache[key]
        pending = self.__dict__.setdefault('_pending_suggestions', {})
        lock = self.__dict__.setdefault('_suggestion_lock', threading.Lock())
        with lock:
            job = pending.get(key)
            if job is None:
                job = pending[key] = {'done': threading.Event(), 'callback': None}

                stages = self.__dict__.setdefault('_stages', {})
                turn = self.__dict__.setdefault('_search_turn', threading.Lock())
                stages[word] = ('En espera: terminando otra búsqueda…'
                                if turn.locked() else 'Preparando la búsqueda…')

                def stage(text):
                    stages[word] = text
                    with lock:
                        callback = job['callback']
                    if callback:
                        GLib.idle_add(callback)

                def work():
                    turn.acquire()
                    hits = self.__dict__.setdefault('_other_hits', {})
                    stage('Buscando en otros idiomas instalados…')
                    hits[word] = self._other_languages(word, key[0])
                    stage('Buscando sugerencias… (puede tardar)')
                    try:
                        result = self._suggest(word)[:8]
                    finally:
                        turn.release()
                    with lock:
                        cache[key] = result
                        pending.pop(key, None)
                        callback = job['callback']
                        job['done'].set()
                    if callback:
                        GLib.idle_add(callback)

                threading.Thread(target=work, daemon=True).start()
        job['done'].wait(0.15)
        with lock:
            if job['done'].is_set():
                return cache[key]
            job['callback'] = on_ready
        return None

    def _refresh_menu(self, request, word, start, end, rect):
        # Solo actualiza si el mismo menú sigue abierto y el texto no cambió.
        if request == self._menu_request and self._popover and self._popover.get_visible():
            buffer = self.editor.buffer
            current = buffer.get_text(buffer.get_iter_at_offset(start),
                                      buffer.get_iter_at_offset(end), False)
            if current == word:
                self._show_suggestion_menu(word, start, end, rect)
        return GLib.SOURCE_REMOVE

    def status_message(self):
        if self.dictionary is None:
            if self._spylls_dictionary is None and self.enchant is None:
                return ('No está disponible el motor ortográfico. La versión Flatpak debe incluir '
                        'Spylls o PyEnchant con Enchant y un proveedor Hunspell.')
            if not self.available:
                return 'El motor está disponible, pero no hay diccionarios instalados. Descarga uno desde el menú Diccionario.'
            return 'No se pudo cargar el diccionario seleccionado.'
        return f"{self.backend_name} activo · Diccionario: {self.dictionary_code}."

    def set_language(self, language):
        if language not in LANGUAGES or language not in self.available:
            return False
        if not self._activate_language(language):
            return False
        self._save_language()
        self._schedule_scan()
        return True

    def _on_changed(self, *_):
        self._cancel_hover()
        self._schedule_scan()

    def _schedule_scan(self):
        if self._source:
            GLib.source_remove(self._source)
            self._source = 0
        if not self.dictionary:
            return
        self._source = GLib.timeout_add(550, self._scan)

    def _scan(self):
        self._source = 0
        buf = self.editor.buffer
        start, end = buf.get_bounds()
        buf.remove_tag(self.tag, start, end)
        if not self.dictionary:
            return GLib.SOURCE_REMOVE
        text = buf.get_text(start, end, True)
        for match in WORD_RE.finditer(text):
            word = match.group(0)
            # Palabras de una letra, siglas y nombres propios no se fuerzan como error.
            if len(word) > 1 and not self._check_word(word):
                a = buf.get_iter_at_offset(match.start())
                b = buf.get_iter_at_offset(match.end())
                buf.apply_tag(self.tag, a, b)
        return GLib.SOURCE_REMOVE

    def _widget_to_buffer_coords(self, x, y):
        """Convierte las coordenadas locales del gesto a coordenadas del búfer.

        GTK 4 documenta window_to_buffer_coords() como la conversión que debe
        aplicarse a las coordenadas recibidas desde un evento antes de llamar
        a get_iter_at_location()/get_iter_at_position().
        """
        view = self.editor.view
        x, y = int(round(x)), int(round(y))
        try:
            return view.window_to_buffer_coords(
                Gtk.TextWindowType.WIDGET, x, y
            )
        except (AttributeError, TypeError, ValueError):
            # Último recurso para vistas/adaptadores que no expongan la API.
            try:
                visible = view.get_visible_rect()
                window_x, window_y = view.buffer_to_window_coords(
                    Gtk.TextWindowType.WIDGET, visible.x, visible.y
                )
                return (
                    int(visible.x + x - window_x),
                    int(visible.y + y - window_y),
                )
            except (AttributeError, TypeError, ValueError):
                return x, y

    @staticmethod
    def _iter_info(result):
        """Normaliza el resultado GI conservando el desplazamiento trailing."""
        if isinstance(result, tuple):
            if len(result) >= 2 and isinstance(result[0], bool):
                if not result[0]:
                    return None, 0
                trailing = result[2] if len(result) >= 3 else 0
                return result[1], max(0, int(trailing or 0))
            if len(result) >= 2:
                return result[0], max(0, int(result[1] or 0))
            return (result[0], 0) if result else (None, 0)
        return result, 0

    def _error_tag(self, buffer):
        tag = buffer.get_tag_table().lookup('spelling-error')
        if tag is None:
            tag = buffer.create_tag(
                'spelling-error', underline=Pango.Underline.ERROR, foreground='#c01c28')
        return tag

    def _word_at(self, x, y):
        """Devuelve la palabra bajo el puntero si no está en el diccionario."""
        try:
            if not self.dictionary:
                return None
            buffer = self.editor.buffer
            text = buffer.get_text(buffer.get_start_iter(), buffer.get_end_iter(), True)
            bx, by = self._widget_to_buffer_coords(x, y)
            iterator = None
            for name in ('get_iter_at_position', 'get_iter_at_location'):
                try:
                    iterator, _ = self._iter_info(
                        getattr(self.editor.view, name)(int(bx), int(by)))
                except (AttributeError, TypeError, ValueError, RuntimeError):
                    iterator = None
                if iterator is not None:
                    break
            if iterator is None:
                return None
            offset = iterator.get_offset()
            for match in WORD_RE.finditer(text):
                if match.start() > offset:
                    break
                if offset < match.end():
                    word = match.group()
                    marked = buffer.get_iter_at_offset(offset).has_tag(self.tag)
                    if len(word) <= 1 or (not marked and self._check_word(word)):
                        return None
                    return word, match.start(), match.end()
            return None
        except Exception:
            _LOG.exception('No se pudo localizar la palabra bajo el puntero')
            return None

    def _cancel_hover(self):
        if self._hover_source:
            try:
                GLib.source_remove(self._hover_source)
            except Exception:
                _LOG.exception('No se pudo cancelar el temporizador del menú automático')
            self._hover_source = 0
        self._hover_target = None

    def _on_pointer_motion(self, _controller, x, y):
        """Programa el menú tras 100 ms sobre una palabra marcada como error."""
        self._cancel_popover_leave()
        found = self._word_at(x, y)
        if not found:
            self._cancel_hover()
            # Si el puntero vuelve al texto y ya no está sobre el error que
            # abrió el menú, se cierra. Al entrar en el popover GTK dispara
            # 'leave' en la vista y no se cierra aquí.
            if self._hover_opened_word and self._popover and self._popover.get_visible():
                self._popover.popdown()
                self._hover_opened_word = None
            return

        word, start, end = found
        target = (word, start, end, int(round(x)), int(round(y)))
        identity = (word, start, end)
        if self._hover_target and self._hover_target[:3] == identity:
            # Sigue dentro de la misma palabra: no reiniciar los 333 ms.
            self._hover_target = target
            return
        if self._hover_opened_word == identity and self._popover and self._popover.get_visible():
            self._hover_target = target
            return

        self._cancel_hover()
        self._hover_target = target
        self._hover_source = GLib.timeout_add(
            333, lambda expected=identity: self._open_hover_menu(expected)
        )

    def _open_hover_menu(self, expected):
        self._hover_source = 0
        target = self._hover_target
        if not target or target[:3] != expected:
            return GLib.SOURCE_REMOVE
        word, start, end, x, y = target
        # Confirma que el puntero sigue encima del mismo rango justo antes
        # de abrir el menú (el contenido pudo cambiar durante la espera).
        current = self._word_at(x, y)
        if not current or current[:3] != (word, start, end):
            self._hover_target = None
            return GLib.SOURCE_REMOVE
        rect = Gdk.Rectangle()
        rect.x, rect.y, rect.width, rect.height = x, y, 1, 1
        self._show_suggestion_menu(word, start, end, rect)
        self._hover_opened_word = (word, start, end)
        return GLib.SOURCE_REMOVE

    def _cancel_popover_leave(self):
        if self._popover_leave_source:
            try:
                GLib.source_remove(self._popover_leave_source)
            except Exception:
                _LOG.exception('No se pudo cancelar el cierre diferido del menú')
            self._popover_leave_source = 0

    def _on_popover_enter(self, _controller, *_coords):
        self._cancel_popover_leave()

    def _on_popover_leave(self, _controller):
        # Pequeña tolerancia para permitir que el puntero vuelva al texto o
        # entre en otro elemento del menú sin cerrar durante la transición.
        self._cancel_popover_leave()
        self._popover_leave_source = GLib.timeout_add(
            150, self._close_hover_popover
        )

    def _close_hover_popover(self):
        self._popover_leave_source = 0
        if self._popover and self._popover.get_visible():
            self._popover.popdown()
        self._hover_opened_word = None
        return GLib.SOURCE_REMOVE

    def _on_pointer_leave(self, _controller):
        # El puntero puede estar entrando en el popover; no cerrar aquí.
        self._cancel_hover()

    def _on_secondary_click(self, gesture, _n, x, y):
        """Captura el clic y difiere la apertura del popover fuera del evento.

        Mostrar/unparentar un Gtk.Popover dentro de la fase CAPTURE del mismo
        evento puede interferir con la gestión de secuencias de GTK. Se agenda
        la presentación en el ciclo principal después de terminar el evento.
        """
        if not self.dictionary:
            return
        try:
            found = self._word_at(x, y)
            if not found:
                _LOG.warning('Clic derecho sin palabra que corregir en x=%s y=%s', x, y)
                return
            gesture.set_state(Gtk.EventSequenceState.CLAIMED)
            word, start, end = found
            rect = Gdk.Rectangle()
            rect.x, rect.y, rect.width, rect.height = int(x), int(y), 1, 1
            # Copia valores simples: no conservar objetos del evento GTK.
            GLib.idle_add(
                lambda: self._show_suggestion_menu(word, start, end, rect) or GLib.SOURCE_REMOVE
            )
        except Exception:
            _LOG.exception('Falló el controlador del clic derecho ortográfico')

    def _show_suggestion_menu(self, word, start, end, rect):
        try:
            request = self._menu_request = getattr(self, '_menu_request', 0) + 1
            suggestions = self._request_suggestions(
                word, lambda: self._refresh_menu(request, word, start, end, rect))
            pop = self._popover
            if pop is None:
                pop = Gtk.Popover()
                pop.add_css_class('glass-popover')
                pop.add_css_class('suggestion-popover')
                pop.set_autohide(True)
                pop.set_parent(self.editor.view)
                pop_motion = Gtk.EventControllerMotion.new()
                pop_motion.connect('enter', self._on_popover_enter)
                pop_motion.connect('leave', self._on_popover_leave)
                pop.add_controller(pop_motion)
                self._popover_motion_controller = pop_motion
                self._popover = pop
            elif pop.get_visible():
                pop.popdown()
            pop.set_pointing_to(rect)
            box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=5)
            box.set_margin_top(11); box.set_margin_bottom(9)
            box.set_margin_start(10); box.set_margin_end(10)
            title = Gtk.Label(label=f'Corregir «{word}»', xalign=0)
            title.add_css_class('spell-title')
            title.set_margin_start(5); title.set_margin_end(5)
            title.set_margin_bottom(3)
            box.append(title)
            missing = Gtk.Label(label=('Marcada en rojo, pero el diccionario la reconoce'
                                       if self._check_word(word) else
                                       'Esta palabra no existe en el diccionario'), xalign=0)
            missing.add_css_class('spell-section')
            box.append(missing)
            hits = self.__dict__.get('_other_hits', {}).get(word, [])
            for code in hits if suggestions is not None else []:
                if code == self.dictionary_code:
                    continue
                other = Gtk.Button(label=f'Aceptar «{word}»: existe en {LANGUAGES[code]}')
                other.set_has_frame(False)
                other.add_css_class('spell-secondary')
                other.connect('clicked', self._add_word_from_menu, pop, word)
                box.append(other)
            if suggestions:
                recommended = Gtk.Label(label='SUGERENCIAS', xalign=0)
                recommended.add_css_class('spell-section')
                recommended.set_margin_start(5); recommended.set_margin_top(2)
                box.append(recommended)
                for index, suggestion in enumerate(suggestions):
                    label = f'✓  {suggestion}' if index == 0 else suggestion
                    button = Gtk.Button(label=label)
                    button.set_has_frame(False)
                    button.set_halign(Gtk.Align.FILL)
                    button.set_hexpand(True)
                    if index == 0:
                        button.add_css_class('suggested-action')
                    button.connect('clicked', self._replace_from_menu, pop, start, end, suggestion)
                    box.append(button)
            else:
                text = (self.__dict__.get('_stages', {}).get(word, 'Buscando…')
                        if suggestions is None
                        else 'Búsqueda terminada: no hay sugerencias')
                box.append(Gtk.Label(label=text, xalign=0))
            add_word = Gtk.Button(label='Añadir al diccionario')
            add_word.set_has_frame(False)
            add_word.add_css_class('spell-secondary')
            add_word.connect('clicked', self._add_word_from_menu, pop, word)
            box.append(add_word)
            ignore = Gtk.Button(label='Ignorar por ahora')
            ignore.set_has_frame(False)
            ignore.add_css_class('spell-secondary')
            ignore.connect('clicked', lambda *_: pop.popdown())
            box.append(ignore)
            pop.set_child(box)
            pop.popup()
        except Exception:
            _LOG.exception('No se pudo construir o mostrar el menú de corrección')
            try:
                if self._popover and self._popover.get_visible():
                    self._popover.popdown()
            except Exception:
                _LOG.exception('Tampoco se pudo cerrar el menú de corrección')

    def _add_word_from_menu(self, _button, pop, word):
        if self.add_to_dictionary(word):
            self._hover_opened_word = None
            pop.popdown()

    def _replace_from_menu(self, _button, pop, start, end, suggestion):
        self.editor.replace_range_preserving_highlights(start, end, suggestion)
        self._hover_opened_word = None
        pop.popdown()
