project('guionstudio',
  version: '3.3.16',
  meson_version: '>= 0.60.0',
)

python = find_program('python3', required: true)
datadir = get_option('datadir')
bindir = get_option('bindir')
pkgdatadir = join_paths(datadir, 'guionstudio')
build_script = join_paths(meson.project_source_root(), 'gnome', 'build_web.py')

# Build Vite dist/ bundle (outputs a stamp file so Meson never hits reserved target/dir issues)
custom_target('guionstudio-web-build',
  output: 'guionstudio-web.stamp',
  command: [
    python,
    build_script,
    'build',
    meson.project_source_root(),
    '@OUTPUT@',
  ],
  build_always_stale: true,
  build_by_default: true,
)

# Install compiled dist/ directory into <prefix>/share/guionstudio/dist
meson.add_install_script(
  python,
  build_script,
  'install',
  meson.project_source_root(),
  join_paths(pkgdatadir, 'dist'),
)

# Expose native GTK4 + Libadwaita + WebKitGTK 6.0 launcher as a runnable Meson target
configure_file(
  input: join_paths('gnome', 'guionstudio.py'),
  output: 'guionstudio',
  copy: true,
  install: true,
  install_dir: bindir,
  install_mode: 'rwxr-xr-x',
)

# Install desktop entry and vector icon for GNOME shell integration
install_data(
  join_paths('gnome', 'io.github.guionstudio.GuionStudio.desktop'),
  install_dir: join_paths(datadir, 'applications'),
)

install_data(
  join_paths('gnome', 'io.github.guionstudio.GuionStudio.svg'),
  install_dir: join_paths(datadir, 'icons', 'hicolor', 'scalable', 'apps'),
)
