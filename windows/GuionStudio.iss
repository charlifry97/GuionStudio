; Instalador de GuionStudio para Windows (Inno Setup 6).
; Lo compila windows/build-windows.ps1, que pasa la versión y las carpetas con /D:
;   ISCC /DAppVersion=3.3.9 /DSourceDir=...\dist\GuionStudio /DIconFile=...\GuionStudio.ico
;        /DOutputDir=...\salida windows\GuionStudio.iss

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif

[Setup]
AppId={{6F1C2A5E-3B7D-4E2A-9C41-5A7D0E8B2F13}
AppName=GuionStudio
AppVersion={#AppVersion}
AppVerName=GuionStudio {#AppVersion}
AppPublisher=GuionStudio
AppPublisherURL=https://charlifry97.github.io/GuionStudio/
AppSupportURL=https://github.com/charlifry97/GuionStudio/issues
AppUpdatesURL=https://github.com/charlifry97/GuionStudio/releases
AppCopyright=Software libre con licencia GPL-3.0
VersionInfoVersion={#AppVersion}
VersionInfoDescription=Instalador de GuionStudio
DefaultDirName={autopf}\GuionStudio
DefaultGroupName=GuionStudio
DisableProgramGroupPage=yes
; Para todos los usuarios (añade la regla del cortafuegos de la Sincronización LAN);
; quien no sea administrador puede elegir «solo para mí»
PrivilegesRequired=admin
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
LicenseFile=..\COPYING
SetupIconFile={#IconFile}
UninstallDisplayIcon={app}\GuionStudio.exe
UninstallDisplayName=GuionStudio
OutputDir={#OutputDir}
OutputBaseFilename=GuionStudio-{#AppVersion}-windows-setup
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes

[Languages]
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\GuionStudio"; Filename: "{app}\GuionStudio.exe"
Name: "{autodesktop}\GuionStudio"; Filename: "{app}\GuionStudio.exe"; Tasks: desktopicon

[Run]
; Sincronización LAN: el móvil se conecta a este PC por el puerto 47831, y quien colabora por wifi, por el 47832 (solo desde la red local)
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""GuionStudio LAN"""; Flags: runhidden; Check: IsAdminInstallMode
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""GuionStudio LAN"" dir=in action=allow program=""{app}\GuionStudio.exe"" protocol=TCP localport=47831,47832 remoteip=localsubnet profile=private,public enable=yes"; Flags: runhidden; Check: IsAdminInstallMode
Filename: "{app}\GuionStudio.exe"; Description: "{cm:LaunchProgram,GuionStudio}"; Flags: nowait postinstall skipifsilent
; «Actualizar programa» instala en silencio: al terminar se vuelve a abrir GuionStudio
Filename: "{app}\GuionStudio.exe"; Flags: nowait runasoriginaluser; Check: WizardSilent

[UninstallRun]
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""GuionStudio LAN"""; Flags: runhidden; RunOnceId: "QuitarReglaLAN"; Check: IsAdminInstallMode
; Los proyectos (Documentos\GuionStudio) y los ajustes no se borran al desinstalar
