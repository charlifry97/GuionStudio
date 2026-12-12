# project_exports.py
#
# Copyright 2026 Carlos
# SPDX-License-Identifier: GPL-3.0-or-later

"""Servicios de exportación para proyectos .guion, abiertos o recientes."""

import json
import os
import shutil
import tempfile
from pathlib import Path

from .project_io import read_project, safe_file_stem, STORY_KEYS
from .parser import extract_outline
from .exporter import export_html, export_txt, export_fountain, export_rtf
from .docx_export import write_docx, write_script_docx
from .pdf_export import write_script_pdf


# Orden deliberado para el selector de exportación parcial.
PARTIAL_SECTION_ORDER = ('Sinopsis', 'Argumento', 'Guion', 'Logline', 'Storyline')
FORMAT_EXTENSIONS = {
    'docx': 'Documento Word (.docx)',
    'pdf': 'Documento PDF (.pdf)',
    'txt': 'Texto plano (.txt)',
    'html': 'Página HTML (.html)',
    'rtf': 'Texto enriquecido (.rtf)',
    'fountain': 'Fountain (.fountain)',
}


def load_exportable_project(path):
    """Carga un proyecto reciente y conserva sus datos exportables."""
    data = read_project(path)
    if not data.get('is_project'):
        raise ValueError('El archivo no es un proyecto .guion válido.')
    title = (data.get('title') or '').strip() or Path(path).stem
    metadata = data.get('metadata') or {}
    # Clave reconocida por los exportadores de texto/PDF/Word.
    normalized_metadata = dict(metadata)
    normalized_metadata['titulo'] = title
    return {
        'path': os.path.realpath(path),
        'title': title,
        'content': data.get('content', ''),
        'story_sections': dict(data.get('story_sections') or {}),
        'metadata': normalized_metadata,
        'highlights': data.get('highlights') or {},
        'source_data': data,
    }


def project_sections(project):
    """Devuelve las partes del proyecto, en orden editorial estable."""
    source = project.get('story_sections') or {}
    content = project.get('content') or ''
    result = {
        'Sinopsis': source.get('Sinopsis', ''),
        'Argumento': source.get('Argumento', ''),
        'Guion': content,
        'Logline': source.get('Logline', ''),
        'Storyline': source.get('Storyline', ''),
    }
    # La escaleta se deriva del guion y no reemplaza su contenido original.
    outline = extract_outline(content)
    if outline:
        result['Escaleta'] = '\n'.join(
            str(item.get('text', '') if isinstance(item, dict) else item)
            for item in outline
        )
    return result


def write_section(path, project, section, fmt):
    """Exporta una parte concreta del proyecto a uno de los seis formatos."""
    if fmt not in FORMAT_EXTENSIONS:
        raise ValueError(f'Formato de exportación no admitido: {fmt}')
    content = project_sections(project).get(section)
    if content is None:
        raise ValueError(f'La sección «{section}» no existe en este proyecto.')
    if not content.strip():
        raise ValueError(f'La sección «{section}» está vacía.')

    title = project['title']
    doc_title = f'{section} — {title}'
    metadata = dict(project.get('metadata') or {})

    if fmt == 'docx':
        author = metadata.get('guionista') or 'GuionStudio'
        if section == 'Guion':
            write_script_docx(path, content, title, author=author, metadata=metadata)
        else:
            details = ' · '.join(
                f'{key}: {value}' for key, value in metadata.items()
                if value and key != 'titulo'
            )
            write_docx(path, doc_title, [(section, content)], subtitle=details, author=author)
    elif fmt == 'pdf':
        # El exportador PDF mantiene tipografía Courier y paginación consistente.
        write_script_pdf(path, content, doc_title, metadata=metadata)
    elif fmt == 'html':
        _atomic_text_write(path, export_html(content, doc_title, metadata))
    elif fmt == 'rtf':
        metadata['titulo'] = doc_title
        _atomic_text_write(path, export_rtf(content, metadata))
    elif fmt == 'fountain':
        _atomic_text_write(path, export_fountain(content, doc_title, metadata))
    else:  # txt
        _atomic_text_write(path, export_txt(content, doc_title, metadata))
    return path


def export_complete_project(project, destination, fmt):
    """Crea un paquete completo: una carpeta por sección + proyecto editable."""
    if fmt not in FORMAT_EXTENSIONS:
        raise ValueError(f'Formato de exportación no admitido: {fmt}')
    title = safe_file_stem(project.get('title')) or 'Proyecto'
    project_dir = os.path.join(destination, title)
    os.makedirs(project_dir, exist_ok=True)

    sections = project_sections(project)
    exported = []
    for section, content in sections.items():
        if not content or not content.strip():
            continue
        section_dir = os.path.join(project_dir, safe_file_stem(section) or 'Seccion')
        os.makedirs(section_dir, exist_ok=True)
        filename = f'{safe_file_stem(section)}_{title}.{fmt}'
        output_path = os.path.join(section_dir, filename)
        write_section(output_path, project, section, fmt)
        exported.append({'seccion': section, 'archivo': os.path.relpath(output_path, project_dir)})

    # Copia del archivo fuente: permite conservar la versión editable exacta.
    source_path = project.get('path')
    if source_path and os.path.isfile(source_path):
        source_ext = Path(source_path).suffix or '.guion'
        editable_copy = os.path.join(project_dir, f'{title}{source_ext}')
        if project.get('snapshot_dirty') and isinstance(project.get('source_data'), dict):
            _atomic_text_write(editable_copy, json.dumps(
                project['source_data'], ensure_ascii=False, indent=2))
        else:
            shutil.copy2(source_path, editable_copy)

    meta = {
        'aplicacion': 'GuionStudio',
        'titulo': project.get('title', title),
        'metadatos': {k: v for k, v in project.get('metadata', {}).items()
                      if k != 'titulo'},
        'formato_exportacion': fmt,
        'archivos_exportados': exported,
    }
    _atomic_text_write(os.path.join(project_dir, 'metadata.json'),
                       json.dumps(meta, ensure_ascii=False, indent=2))
    return project_dir


def _atomic_text_write(path, text):
    """Escritura atómica para no dejar exportaciones parciales si falla el disco."""
    path = os.path.realpath(path)
    directory = os.path.dirname(path) or '.'
    os.makedirs(directory, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix='.guionstudio-', suffix='.tmp', dir=directory)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8', newline='') as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    except Exception:
        try:
            os.unlink(temporary)
        except OSError:
            pass
        raise
