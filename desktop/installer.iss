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
WelcomeLabel2=This installs [name/ver] on your computer.%n%nThe first time you open it, it downloads about 610 MB of models that find, read and clean text. Everything runs on this computer, and your projects stay on it.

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
{ "No" is the default, and what an uninstall without windows does. }
function Wants(Question: String): Boolean;
begin
  Result := SuppressibleMsgBox(Question, mbConfirmation, MB_YESNO or MB_DEFBUTTON2, IDNO) = IDYES;
end;

function Deleted(Folder: String): Boolean;
begin
  Result := not DirExists(Folder) or DelTree(Folder, True, True, True);
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  Data: String;
  Done: Boolean;
begin
  if CurUninstallStep <> usPostUninstall then
    Exit;
  Data := ExpandConstant('{localappdata}\{#Name}');
  Done := True;
  if DirExists(Data + '\models') then
    if Wants('Delete the downloaded models too? They take about 610 MB.') then
      Done := Deleted(Data + '\models');
  if DirExists(Data + '\workspaces') or DirExists(Data + '\settings') then
    if Wants('Delete your projects and settings too?' + #13#10#13#10 +
      'This deletes all your series, chapters and pages, your own fonts and your API key. ' +
      'It can''t be undone.' + #13#10#13#10 +
      'If you choose No, they stay in ' + Data + ' and are there again when you reinstall {#Name}.') then
    begin
      Done := Deleted(Data + '\workspaces') and Done;
      Done := Deleted(Data + '\settings') and Done;
      DelTree(Data + '\logs', True, True, True);
      DeleteFile(Data + '\port.txt');
    end;
  { Only works once it is empty. }
  RemoveDir(Data);
  if not Done then
    SuppressibleMsgBox('Some files could not be deleted. You can delete them yourself in ' + Data + '.',
      mbError, MB_OK, IDOK);
end;
