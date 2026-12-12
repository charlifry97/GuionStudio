"""Pruebas del backend Hunspell empaquetado y de la instalación local de diccionarios."""
import os
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

from tests import gtk_fake

GLIB = gtk_fake.install()
from guionstudio.spelling import SpellChecker, LANGUAGES, DOWNLOADABLE_LANGUAGES, WORD_RE  # noqa: E402


def _mark_spelling_errors(checker):
    buffer = checker.editor.buffer
    for match in WORD_RE.finditer(buffer.text):
        if len(match.group(0)) > 1 and not checker._check_word(match.group(0)):
            buffer.apply_tag_by_name(
                checker.tag.name,
                buffer.get_iter_at_offset(match.start()),
                buffer.get_iter_at_offset(match.end()),
            )


def _run_last_idle():
    # Ejecuta solo el callback idle recién programado, no el escaneo de 550 ms.
    source_id = max(GLIB.timeouts)
    callback = GLIB.timeouts.pop(source_id)
    callback()


class FakeDictionary:
    def lookup(self, word):
        return word.lower() in {'casa', 'niño', 'acción'}

    def suggest(self, word):
        # Simula Spylls: su API puede devolver un generador, no una lista.
        return iter(['casa', 'casas'] if word == 'csa' else [])


class FakeSpyllsDictionary:
    @staticmethod
    def from_files(prefix):
        if not prefix:
            raise FileNotFoundError(prefix)
        return FakeDictionary()


class FakeEditor:
    def __init__(self):
        self.buffer = gtk_fake.TextBuffer()
        self.view = gtk_fake.TextView(self.buffer)


class SpellCheckerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.data_home = os.path.join(self.temp.name, 'data')
        self.source = os.path.join(self.temp.name, 'bundled')
        os.makedirs(self.source)
        for code in ('es_ES', 'es_MX'):
            for ext in ('aff', 'dic'):
                with open(os.path.join(self.source, f'{code}.{ext}'), 'w', encoding='utf-8') as f:
                    f.write('test')
        self.modules = {
            'spylls': types.ModuleType('spylls'),
            'spylls.hunspell': types.ModuleType('spylls.hunspell'),
        }
        self.modules['spylls.hunspell'].Dictionary = FakeSpyllsDictionary
        self.modules['spylls'].hunspell = self.modules['spylls.hunspell']
        self.patcher = patch.dict(sys.modules, self.modules)
        self.patcher.start()
        self.addCleanup(self.patcher.stop)
        self.env = patch.dict(os.environ, {
            'XDG_DATA_HOME': self.data_home,
            'XDG_CONFIG_HOME': os.path.join(self.temp.name, 'config'),
        })
        self.env.start()
        self.addCleanup(self.env.stop)
        self.bundled = patch.object(SpellChecker, '_bundled_dictionary_dirs', return_value=[self.source])
        self.bundled.start()
        self.addCleanup(self.bundled.stop)

    def test_additional_language_catalog_is_available_and_russian_words_are_tokenized(self):
        self.assertIn('en_US', LANGUAGES)
        self.assertIn('fr_FR', DOWNLOADABLE_LANGUAGES)
        self.assertEqual(WORD_RE.findall('Привет, mundo'), ['Привет', 'mundo'])

    def test_bundled_hunspell_backend_loads_both_spanish_variants(self):
        checker = SpellChecker(FakeEditor())
        self.assertEqual(checker.available, ['es_ES', 'es_MX'])
        self.assertEqual(checker.backend_name, 'Hunspell (Spylls)')
        self.assertTrue(checker._check_word('casa'))
        self.assertFalse(checker._check_word('csa'))
        self.assertEqual(checker._suggest('csa'), ['casa', 'casas'])

    def test_install_components_copies_both_aff_and_dic_pairs(self):
        checker = SpellChecker(FakeEditor())
        self.assertTrue(checker.install_components())
        for code in ('es_ES', 'es_MX'):
            for ext in ('aff', 'dic'):
                self.assertTrue(os.path.isfile(os.path.join(
                    self.data_home, 'guionstudio', 'dictionaries', f'{code}.{ext}'
                )))
        self.assertTrue(checker.components_installed_for_user())
        self.assertEqual(checker.dictionary_code, 'es_ES')

    def test_right_click_on_proper_names_in_any_case_does_not_require_tag_boundary(self):
        checker = SpellChecker(FakeEditor())
        gesture = types.SimpleNamespace(
            set_state=lambda state: setattr(gesture, 'claimed', state)
        )
        for word in ('CUETO', 'Cueto', 'cueto', 'ELIO', 'Elio', 'elio'):
            checker.editor.buffer.set_text(word)
            checker.editor.view.get_iter_at_position = lambda x, y: (
                True, gtk_fake.FakeIter(checker.editor.buffer, x), 0
            )
            # Simula un rango rojo cuyo iterador de clic cae en el borde de
            # la etiqueta; la detección no debe depender de has_tag().
            checker.editor.buffer.apply_tag_by_name(
                checker.tag.name,
                checker.editor.buffer.get_iter_at_offset(0),
                checker.editor.buffer.get_iter_at_offset(len(word)),
            )
            checker._on_secondary_click(gesture, 1, min(2, len(word) - 1), 0)
            _run_last_idle()
            self.assertTrue(checker._popover.get_visible())
            title = checker._popover.get_child().get_first_child()
            self.assertEqual(title.get_label(), f'Corregir «{word}»')

    def test_hover_opens_error_menu_after_exactly_333ms(self):
        checker = SpellChecker(FakeEditor())
        checker.editor.buffer.set_text('csa casa')
        _mark_spelling_errors(checker)
        checker.editor.view.get_iter_at_position = lambda x, y: (
            True, gtk_fake.FakeIter(checker.editor.buffer, 1), 0
        )
        checker._on_pointer_motion(checker._motion_controller, 1, 0)
        self.assertIsNone(checker._popover)
        source_id = checker._hover_source
        self.assertIn(source_id, GLIB.timeouts)
        self.assertEqual(GLIB.delays[source_id], 333)
        _run_last_idle()
        self.assertTrue(checker._popover.get_visible())
        self.assertEqual(
            checker._popover.get_child().get_first_child().get_label(),
            'Corregir «csa»',
        )

    def test_hover_does_not_open_menu_when_pointer_leaves_before_delay(self):
        checker = SpellChecker(FakeEditor())
        checker.editor.buffer.set_text('csa casa')
        _mark_spelling_errors(checker)
        checker.editor.view.get_iter_at_position = lambda x, y: (
            True, gtk_fake.FakeIter(checker.editor.buffer, 1), 0
        )
        checker._on_pointer_motion(checker._motion_controller, 1, 0)
        pending = checker._hover_source
        checker._on_pointer_leave(checker._motion_controller)
        self.assertNotIn(pending, GLIB.timeouts)
        self.assertIsNone(checker._popover)

    def test_hover_shows_dictionary_message_when_no_suggestions(self):
        checker = SpellChecker(FakeEditor())
        checker.editor.buffer.set_text('inventadísima')
        checker.dictionary = FakeDictionary()
        checker._suggest = lambda _word: []
        checker.editor.view.get_iter_at_position = lambda x, y: (
            True, gtk_fake.FakeIter(checker.editor.buffer, 3), 0
        )
        _mark_spelling_errors(checker)
        checker._on_pointer_motion(checker._motion_controller, 3, 0)
        _run_last_idle()
        labels = [child.get_label() for child in checker._popover.get_child()._children
                  if hasattr(child, 'get_label')]
        self.assertIn('Esta palabra no existe en el diccionario', labels)
        self.assertIn('Añadir al diccionario', labels)

    def test_right_click_uses_existing_error_tag_without_rechecking_dictionary(self):
        checker = SpellChecker(FakeEditor())
        checker.editor.buffer.set_text('csa')
        _mark_spelling_errors(checker)
        # El clic debe usar la etiqueta que ya aplicó el escaneo; el backend
        # no debe decidir una segunda vez si el menú puede abrirse.
        checker.editor.view.get_iter_at_position = lambda x, y: (
            True, gtk_fake.FakeIter(checker.editor.buffer, 1), 0
        )
        gesture = types.SimpleNamespace(set_state=lambda state: setattr(gesture, 'claimed', state))
        checker._on_secondary_click(gesture, 1, 1, 0)
        _run_last_idle()
        self.assertTrue(checker._popover.get_visible())
        self.assertEqual(
            checker._popover.get_child().get_first_child().get_label(),
            'Corregir «csa»',
        )

    def test_right_click_uses_each_separate_tagged_occurrence(self):
        checker = SpellChecker(FakeEditor())
        checker.editor.buffer.set_text('csa casa csa')
        _mark_spelling_errors(checker)
        gesture = types.SimpleNamespace(set_state=lambda state: setattr(gesture, 'claimed', state))
        view = checker.editor.view
        for offset in (1, 10):
            view.get_iter_at_position = lambda x, y, offset=offset: (
                True, gtk_fake.FakeIter(checker.editor.buffer, offset), 0
            )
            checker._on_secondary_click(gesture, 1, offset, 0)
            _run_last_idle()
            self.assertEqual(
                checker._popover.get_child().get_first_child().get_label(),
                'Corregir «csa»',
            )

    def test_right_click_does_not_search_from_an_untagged_space_to_nearby_error(self):
        checker = SpellChecker(FakeEditor())
        checker.editor.buffer.set_text('csa casa')
        _mark_spelling_errors(checker)
        checker.editor.view.get_iter_at_position = lambda x, y: (
            True, gtk_fake.FakeIter(checker.editor.buffer, 3), 0
        )
        gesture = types.SimpleNamespace(set_state=lambda state: setattr(gesture, 'claimed', state))
        checker._on_secondary_click(gesture, 1, 3, 0)
        self.assertIsNone(checker._popover)

    def test_right_click_inside_misspelled_word_opens_recommendation_menu(self):
        checker = SpellChecker(FakeEditor())
        checker.editor.buffer.set_text('xx csa yy')
        # El clic cae sobre el segundo carácter de «csa»: no hay selección.
        checker.editor.view.coordinate_offset_x = 3
        checker.editor.view.get_iter_at_location = lambda x, y: (
            True, gtk_fake.FakeIter(checker.editor.buffer, x)
        )
        gesture = types.SimpleNamespace(set_state=lambda state: setattr(gesture, 'claimed', state))
        _mark_spelling_errors(checker)
        checker._on_secondary_click(gesture, 1, 2, 0)
        _run_last_idle()
        self.assertEqual(getattr(gesture, 'claimed', None), 1)
        self.assertIsNotNone(checker._popover)
        self.assertTrue(checker._popover.get_visible())
        menu_box = checker._popover.get_child()
        labels = [child.get_label() for child in menu_box._children if hasattr(child, 'get_label')]
        self.assertIn('✓  casa', labels)
        self.assertIn('Esta palabra no existe en el diccionario', labels)

    def test_right_click_defers_popover_until_event_dispatch_finishes(self):
        checker = SpellChecker(FakeEditor())
        checker.editor.buffer.set_text('csa')
        checker.editor.view.get_iter_at_position = lambda x, y: (
            True, gtk_fake.FakeIter(checker.editor.buffer, 1), 0
        )
        gesture = types.SimpleNamespace(
            set_state=lambda state: setattr(gesture, 'claimed', state)
        )
        _mark_spelling_errors(checker)
        checker._on_secondary_click(gesture, 1, 1, 0)
        self.assertIsNone(checker._popover)
        _run_last_idle()
        self.assertIsNotNone(checker._popover)
        self.assertTrue(checker._popover.get_visible())

    def test_right_click_falls_back_when_position_lookup_returns_false(self):
        checker = SpellChecker(FakeEditor())
        checker.editor.buffer.set_text('csa')
        checker.editor.view.get_iter_at_position = lambda x, y: (
            False, gtk_fake.FakeIter(checker.editor.buffer, 1), 0
        )
        checker.editor.view.get_iter_at_location = lambda x, y: (
            True, gtk_fake.FakeIter(checker.editor.buffer, 1)
        )
        gesture = types.SimpleNamespace(
            set_state=lambda state: setattr(gesture, 'claimed', state)
        )
        _mark_spelling_errors(checker)
        checker._on_secondary_click(gesture, 1, 1, 0)
        _run_last_idle()
        self.assertIsNotNone(checker._popover)
        self.assertTrue(checker._popover.get_visible())

    def test_right_click_uses_gtk4_window_to_buffer_mapping(self):
        checker = SpellChecker(FakeEditor())
        checker.editor.buffer.set_text('0123456789csa')
        view = checker.editor.view
        # GTK 4 requiere convertir las coordenadas del evento al espacio del
        # búfer antes de consultar el iterador.
        calls = []
        view.window_to_buffer_coords = lambda kind, x, y: (calls.append((kind, x, y)) or (x + 10, y + 20))
        view.get_iter_at_position = lambda x, y: (
            True, gtk_fake.FakeIter(checker.editor.buffer, x), 0
        )
        gesture = types.SimpleNamespace(
            set_state=lambda state: setattr(gesture, 'claimed', state)
        )
        _mark_spelling_errors(checker)
        checker._on_secondary_click(gesture, 1, 1, 0)
        _run_last_idle()
        self.assertEqual(len(calls), 1)
        self.assertIsNotNone(checker._popover)
        self.assertTrue(checker._popover.get_visible())

    def test_right_click_uses_character_under_pointer(self):
        checker = SpellChecker(FakeEditor())
        checker.editor.buffer.set_text('csa')
        checker.editor.view.get_iter_at_position = lambda x, y: (
            True, gtk_fake.FakeIter(checker.editor.buffer, 2), 0
        )
        gesture = types.SimpleNamespace(
            set_state=lambda state: setattr(gesture, 'claimed', state)
        )
        _mark_spelling_errors(checker)
        checker._on_secondary_click(gesture, 1, 2, 0)
        _run_last_idle()
        self.assertIsNotNone(checker._popover)
        self.assertTrue(checker._popover.get_visible())

    def test_right_click_uses_trailing_character_inside_marked_word(self):
        checker = SpellChecker(FakeEditor())
        checker.editor.buffer.set_text('csa')
        checker.editor.view.get_iter_at_position = lambda x, y: (
            True, gtk_fake.FakeIter(checker.editor.buffer, 1), 1
        )
        gesture = types.SimpleNamespace(
            set_state=lambda state: setattr(gesture, 'claimed', state)
        )
        _mark_spelling_errors(checker)
        checker._on_secondary_click(gesture, 1, 1, 0)
        _run_last_idle()
        self.assertIsNotNone(checker._popover)
        self.assertTrue(checker._popover.get_visible())

    def test_right_click_on_space_after_error_does_not_open_menu(self):
        checker = SpellChecker(FakeEditor())
        checker.editor.buffer.set_text('csa casa')
        checker.editor.view.get_iter_at_position = lambda x, y: (
            True, gtk_fake.FakeIter(checker.editor.buffer, 3), 0
        )
        gesture = types.SimpleNamespace(
            set_state=lambda state: setattr(gesture, 'claimed', state)
        )
        _mark_spelling_errors(checker)
        checker._on_secondary_click(gesture, 1, 3, 0)
        self.assertIsNone(checker._popover)

    def test_right_click_works_without_selecting_or_double_clicking(self):
        checker = SpellChecker(FakeEditor())
        checker.editor.buffer.set_text('csa')
        checker.editor.view.coordinate_offset_x = 1
        gesture = types.SimpleNamespace(set_state=lambda state: setattr(gesture, 'claimed', state))
        _mark_spelling_errors(checker)
        checker._on_secondary_click(gesture, 1, 0, 0)
        _run_last_idle()
        self.assertTrue(checker._popover.get_visible())
        self.assertEqual(checker.editor.buffer.get_selection_bounds(), ())

    def test_right_click_on_correct_word_does_not_open_spelling_menu(self):
        checker = SpellChecker(FakeEditor())
        checker.editor.buffer.set_text('casa csa')
        gesture = types.SimpleNamespace(set_state=lambda state: setattr(gesture, 'claimed', state))
        _mark_spelling_errors(checker)
        checker._on_secondary_click(gesture, 1, 1, 0)
        self.assertIsNone(checker._popover)

    def test_add_word_to_personal_dictionary_persists_and_is_not_flagged(self):
        checker = SpellChecker(FakeEditor())
        self.assertFalse(checker._check_word('GuionStudio'))
        self.assertTrue(checker.add_to_dictionary('GuionStudio'))
        self.assertTrue(checker._check_word('GuionStudio'))
        # La lista personal persiste al crear otra instancia del corrector.
        another = SpellChecker(FakeEditor())
        self.assertTrue(another._check_word('guionstudio'))
        self.assertFalse(another._check_word('inventadísima'))

    def test_personal_words_are_separated_by_language(self):
        checker = SpellChecker(FakeEditor())
        self.assertTrue(checker.add_to_dictionary('GuionStudio', 'es_MX'))
        self.assertFalse(checker._check_word('GuionStudio'))
        self.assertTrue(checker.set_language('es_MX'))
        self.assertTrue(checker._check_word('GuionStudio'))

    def test_add_to_dictionary_rejects_invalid_input(self):
        checker = SpellChecker(FakeEditor())
        self.assertFalse(checker.add_to_dictionary('palabra con espacios'))
        self.assertFalse(checker.add_to_dictionary('12345'))
        self.assertFalse(checker.add_to_dictionary('válida', 'en_US'))

    def test_suggestion_menu_offers_add_to_personal_dictionary(self):
        checker = SpellChecker(FakeEditor())
        checker.editor.buffer.set_text('csa')
        gesture = types.SimpleNamespace(set_state=lambda state: setattr(gesture, 'claimed', state))
        _mark_spelling_errors(checker)
        checker._on_secondary_click(gesture, 1, 1, 0)
        _run_last_idle()
        children = checker._popover.get_child()._children
        add_button = next(child for child in children
                          if getattr(child, 'get_label', lambda: '')() == 'Añadir al diccionario')
        callbacks = add_button._handlers['clicked']
        callbacks[0][0](add_button, *callbacks[0][1])
        self.assertTrue(checker._check_word('csa'))
        self.assertFalse(checker._popover.get_visible())

    def test_language_switch_uses_selected_dictionary(self):
        checker = SpellChecker(FakeEditor())
        self.assertTrue(checker.set_language('es_MX'))
        self.assertEqual(checker.dictionary_code, 'es_MX')
        self.assertFalse(checker.set_language('en_US'))


if __name__ == '__main__':
    unittest.main()
