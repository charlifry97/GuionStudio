# Compila GuionStudio para Windows: GuionStudio.exe (pywebview + WebView2) dentro de un
# instalador de Inno Setup que crea el acceso en el menú Inicio. Se ejecuta en un PC con
# Windows 10/11 (o en GitHub Actions, ver .github/workflows/windows.yml) con Node 22,
# Python 3.12 e Inno Setup 6 (si falta, se instala con winget o Chocolatey).
#
# Uso (PowerShell):  powershell -ExecutionPolicy Bypass -File windows\build-windows.ps1
#   → windows\salida\GuionStudio-<versión>-windows-setup.exe
$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

function Ejecutar([string]$Programa, [string[]]$Argumentos) {
  & $Programa @Argumentos
  if ($LASTEXITCODE -ne 0) { throw "Falló: $Programa $($Argumentos -join ' ') (código $LASTEXITCODE)" }
}

$Raiz = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Set-Location $Raiz
$Version = (node -p "require('./package.json').version").Trim()
$Salida = Join-Path $Raiz "windows\salida"
$Trabajo = Join-Path $Raiz "windows\build"
foreach ($d in @($Salida, $Trabajo)) {
  if (Test-Path $d) { Remove-Item -Recurse -Force $d }
  New-Item -ItemType Directory -Path $d | Out-Null
}

Write-Host "==> 1/5 Interfaz web"
Ejecutar "npm" @("ci", "--no-audit", "--no-fund")
Ejecutar "npm" @("run", "build")

Write-Host "==> 2/5 Entorno de Python (pywebview + PyInstaller + Pillow + pypdf)"
# El «python» del PATH (en GitHub, el 3.12 de setup-python); si no hay, el lanzador «py»
[string[]]$VenvArgs = @("-m", "venv", "$Trabajo\venv")
if (Get-Command python -ErrorAction SilentlyContinue) {
  Ejecutar "python" $VenvArgs
} else {
  Ejecutar "py" (@("-3.12") + $VenvArgs)
}
$VenvPy = "$Trabajo\venv\Scripts\python.exe"
Ejecutar $VenvPy @("-m", "pip", "install", "--quiet", "--upgrade", "pip")
Ejecutar $VenvPy @("-m", "pip", "install", "--quiet", "pywebview>=5.3", "pyinstaller>=6.10", "pillow>=10", "pypdf>=4")

Write-Host "==> 3/5 Icono"
$Ico = "$Trabajo\GuionStudio.ico"
Ejecutar $VenvPy @("-c", "import sys; from PIL import Image; Image.open(sys.argv[1]).convert('RGBA').save(sys.argv[2], sizes=[(s, s) for s in (16, 24, 32, 48, 64, 128, 256)])", "$Raiz\macos\AppIcon-1024.png", $Ico)

Write-Host "==> 4/5 GuionStudio.exe"
Ejecutar "$Trabajo\venv\Scripts\pyinstaller.exe" @(
  "--noconfirm", "--clean", "--windowed",
  "--name", "GuionStudio",
  "--icon", $Ico,
  "--paths", "$Raiz\gnome",
  "--hidden-import", "guionstudio",
  "--hidden-import", "PIL.Image",
  "--hidden-import", "pypdf",
  "--exclude-module", "gi",
  "--add-data", "$Raiz\dist;web-dist",
  "--distpath", "$Trabajo\dist", "--workpath", "$Trabajo\pyi", "--specpath", $Trabajo,
  "$Raiz\windows\guionstudio_win.py"
)
$App = "$Trabajo\dist\GuionStudio"
# La app empaquetada arranca y encuentra todo lo que necesita (sin abrir ventana).
# Es una app de ventana (sin consola): escribe el resultado en el archivo que se le indica.
$Log = "$Trabajo\smoke.txt"
$env:GUIONSTUDIO_SMOKE = $Log
$Prueba = Start-Process -FilePath "$App\GuionStudio.exe" -Wait -PassThru
Remove-Item Env:\GUIONSTUDIO_SMOKE
if (Test-Path $Log) { Get-Content $Log -Encoding UTF8 | Write-Host }
if ($Prueba.ExitCode -ne 0 -or -not (Test-Path $Log) -or -not (Select-String -Path $Log -Pattern "GuionStudio OK" -Quiet)) {
  throw "La prueba de arranque falló (código $($Prueba.ExitCode))"
}

Write-Host "==> 5/5 Instalador (Inno Setup)"
function Buscar-ISCC {
  $Candidatos = @(
    "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe",
    "$env:ProgramFiles\Inno Setup 6\ISCC.exe",
    "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe"
  )
  $Encontrado = $Candidatos | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
  if (-not $Encontrado) {
    $Cmd = Get-Command ISCC.exe -ErrorAction SilentlyContinue
    if ($Cmd) { $Encontrado = $Cmd.Source }
  }
  return $Encontrado
}
$Iscc = Buscar-ISCC
if (-not $Iscc) {
  Write-Host "Inno Setup no está instalado: instalándolo…"
  if (Get-Command choco -ErrorAction SilentlyContinue) {
    Ejecutar "choco" @("install", "innosetup", "-y", "--no-progress")
  } else {
    Ejecutar "winget" @("install", "--id", "JRSoftware.InnoSetup", "-e", "--silent",
      "--accept-package-agreements", "--accept-source-agreements")
  }
  $Iscc = Buscar-ISCC
  if (-not $Iscc) { throw "No se encontró ISCC.exe de Inno Setup 6" }
}
Ejecutar $Iscc @("/Q", "/DAppVersion=$Version", "/DSourceDir=$App", "/DIconFile=$Ico",
  "/DOutputDir=$Salida", "$Raiz\windows\GuionStudio.iss")

$Setup = Join-Path $Salida "GuionStudio-$Version-windows-setup.exe"
if (-not (Test-Path $Setup)) { throw "No se generó $Setup" }
$Mb = [math]::Round((Get-Item $Setup).Length / 1MB, 1)
Write-Host "Listo: $Setup ($Mb MB)"
