"""Pruebas de exportación directa desde proyectos recientes."""
import json
import os
import tempfile
import unittest
import zipfile

from guionstudio.project_exports import (
    load_exportable_project, project_sections, write_section,
    export_complete_project, FORMAT_EXTENSIONS,
)


class RecentProjectExportTests(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp(prefix='guionstudio-export-test-')
        self.source = os.path.join(self.root, 'Proyecto.guion')
        with open(self.source, 'w', encoding='utf-8') as handle:
            json.dump({
                'version': 2,
                'title': 'La casa de sal',
                'metadata': {'guionista': 'Autora de prueba', 'version': '1.0'},
                'content': '# ACTO 1\nINT. CASA - DÍA\nUna puerta se abre.\n',
                'story_sections': {
                    'Argumento': 'Una mujer vuelve a la casa donde creció.',
                    'Sinopsis': 'Una mujer regresa y descubre un secreto.',
                    'Storyline': 'Regresar es enfrentarse al pasado.',
                    'Logline': 'Una mujer vuelve a casa para descubrir la verdad.'
                },
                'highlights': {},
            }, handle, ensure_ascii=False)
        self.project = load_exportable_project(self.source)

    def test_load_project_and_keep_requested_sections(self):
        self.assertEqual(self.project['title'], 'La casa de sal')
        sections = project_sections(self.project)
        self.assertEqual(
            [name for name in ('Sinopsis', 'Argumento', 'Guion', 'Logline', 'Storyline')
             if sections[name].strip()],
            ['Sinopsis', 'Argumento', 'Guion', 'Logline', 'Storyline'])

    def test_partial_exports_support_all_formats(self):
        expected = {
            'docx': b'PK', 'pdf': b'%PDF-', 'txt': b'T\xc3\xadtulo:',
            'html': b'<!DOCTYPE html>', 'rtf': b'{\\rtf1', 'fountain': b'T\xc3\xadtulo:'
        }
        for fmt in FORMAT_EXTENSIONS:
            with self.subTest(fmt=fmt):
                output = os.path.join(self.root, f'sinopsis.{fmt}')
                write_section(output, self.project, 'Sinopsis', fmt)
                with open(output, 'rb') as handle:
                    raw = handle.read()
                self.assertTrue(raw.startswith(expected[fmt]), (fmt, raw[:30]))
                if fmt == 'docx':
                    with zipfile.ZipFile(output) as archive:
                        self.assertIn('word/document.xml', archive.namelist())

    def test_full_export_has_parts_metadata_and_editable_source(self):
        directory = export_complete_project(self.project, self.root, 'txt')
        self.assertTrue(os.path.isfile(os.path.join(directory, 'La casa de sal.guion')))
        self.assertTrue(os.path.isfile(os.path.join(directory, 'metadata.json')))
        for section in ('Sinopsis', 'Argumento', 'Guion', 'Logline', 'Storyline'):
            self.assertTrue(os.path.isdir(os.path.join(directory, section)), section)
        with open(os.path.join(directory, 'metadata.json'), encoding='utf-8') as handle:
            metadata = json.load(handle)
        self.assertEqual(metadata['titulo'], 'La casa de sal')
        self.assertEqual(len(metadata['archivos_exportados']), 6)  # incluye la escaleta derivada

    def test_empty_section_is_rejected_cleanly(self):
        self.project['story_sections']['Sinopsis'] = ''
        with self.assertRaisesRegex(ValueError, 'está vacía'):
            write_section(os.path.join(self.root, 'empty.txt'), self.project, 'Sinopsis', 'txt')


if __name__ == '__main__':
    unittest.main()
