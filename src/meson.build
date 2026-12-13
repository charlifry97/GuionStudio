pkgdatadir = get_option('prefix') / get_option('datadir') / meson.project_name()
moduledir = pkgdatadir / 'guionstudio'
gnome = import('gnome')

gnome.compile_resources('guionstudio',
  'guionstudio.gresource.xml',
  gresource_bundle: true,
  install: true,
  install_dir: pkgdatadir,
)

python = import('python')

conf = configuration_data()
conf.set('PYTHON', python.find_installation('python3').full_path())
conf.set('VERSION', meson.project_version())
conf.set('localedir', get_option('prefix') / get_option('localedir'))
conf.set('pkgdatadir', pkgdatadir)

configure_file(
  input: 'guionstudio.in',
  output: 'guionstudio',
  configuration: conf,
  install: true,
  install_dir: get_option('bindir'),
  install_mode: 'rwxr-xr-x'
)

# Lista de archivos de Python (con la variable con el nombre correcto)
guionstudio_sources = [
  'guionstudio/__init__.py',
  'guionstudio/main.py',
  'guionstudio/window.py',
  'guionstudio/script_page.py',
  'guionstudio/parser.py',
  'guionstudio/editor.py',
  'guionstudio/structure_panel.py',
  'guionstudio/exporter.py',
  'guionstudio/story_memory.py',
  'guionstudio/story_workspace.py',
  'guionstudio/project_io.py',
  'guionstudio/project_exports.py',
  'guionstudio/docx_export.py',
  'guionstudio/pdf_export.py',
  'guionstudio/icons.py',
  'guionstudio/motion.py',
  'guionstudio/theme.py',
  'guionstudio/zoom_bar.py',
  'guionstudio/paper_color.py',
  'guionstudio/project_search.py',
  'guionstudio/spelling.py',
]

install_data(guionstudio_sources, install_dir: moduledir)