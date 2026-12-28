; The Windows installer, made with Inno Setup. desktop/build_windows.py passes in Name, Version,
; Stage (the folder with everything to install) and Output.

[Setup]
AppId={#Name}
AppName={#Name}
AppVersion={#Version}
AppVerName={#Name} {#Version}
AppPublisher=Bubblewright
AppPublisherURL=https://github.com/hackermen0/Bubblewright
AppSupportURL=https://github.com/hackermen0/Bubblewright/issues
VersionInfoVersion={#Version}
; For this Windows account only, so nobody is asked for an administrator's password.
PrivilegesRequired=lowest
DefaultDirName={autopf}\{#Name}
DisableProgramGroupPage=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
AppMutex={#Name}.Running
SetupIconFile=icon.ico
WizardSmallImageFile=icon.png
WizardSmallImageFileDynamicDark=icon.png
WizardImageFile=wizard.png
WizardImageFileDynamicDark=wizard.png
; It says how much is downloaded later.
DisableWelcomePage=no
UninstallDisplayName={#Name}
UninstallDisplayIcon={app}\Bubblewright.exe
WizardStyle=modern dynamic
Compression=lzma2/max
SolidCompression=yes
OutputDir={#Output}
OutputBaseFilename={#Name}-Setup

[Messages]
WelcomeLabel2=This installs [name/ver] on your computer.%n%nThe first time you open it, it downloads about 650 MB of models that find, read and clean text. Everything runs on this computer, and your projects stay on it.

[Tasks]
Name: desktopicon; Description: "Add a shortcut to the desktop"; Flags: unchecked

[InstallDelete]
; Files that an update no longer has would stay otherwise.
Type: filesandordirs; Name: "{app}\python"
Type: filesandordirs; Name: "{app}\Backend"
Type: filesandordirs; Name: "{app}\editor"
; The first test installer kept its tools here.
Type: filesandordirs; Name: "{app}\env"
Type: filesandordirs; Name: "{app}\cache"
Type: files; Name: "{app}\uv.exe"
Type: files; Name: "{app}\port.txt"
Type: files; Name: "{app}\requirements.lock"
Type: files; Name: "{app}\Bubblewright.install"

[Files]
Source: "{#Stage}\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{autoprograms}\{#Name}"; Filename: "{app}\Bubblewright.exe"
Name: "{autodesktop}\{#Name}"; Filename: "{app}\Bubblewright.exe"; Tasks: desktopicon

[Registry]
; The list of installed apps would show the first test installer as well.
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Uninstall\{#Name}"; ValueType: none; Flags: deletekey

[Run]
Filename: "{app}\Bubblewright.exe"; Description: "Open {#Name}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; Python adds files of its own while it runs.
Type: filesandordirs; Name: "{app}\python"
Type: filesandordirs; Name: "{app}\Backend"
Type: dirifempty; Name: "{app}"

[Code]
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  Data: String;
begin
  Data := ExpandConstant('{localappdata}\{#Name}');
  if (CurUninstallStep = usPostUninstall) and DirExists(Data + '\models') then
    if SuppressibleMsgBox('Delete the downloaded models too? They take about 650 MB.' + #13#10#13#10 +
      'Your projects and settings stay in ' + Data + ' either way.',
      mbConfirmation, MB_YESNO or MB_DEFBUTTON2, IDNO) = IDYES then
      DelTree(Data + '\models', True, True, True);
end;
