[Setup]
AppId=IvaldiCAD-Internal
AppName=Ivaldi CAD (Internal Test)
AppVersion=0.0.0
AppPublisher=Ergane Group
DefaultDirName={localappdata}\Programs\Ivaldi CAD
DefaultGroupName=Ivaldi CAD
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.19045
OutputBaseFilename=ivaldi-cad-windows-x64-setup
Compression=lzma2
SolidCompression=yes
CloseApplicationsFilter=node.exe
RestartApplications=no

[Messages]
WindowsVersionNotSupported=Ivaldi CAD needs 64-bit Windows 10 version 22H2, or Windows 11. This computer has a different Windows, so nothing was installed.

[Files]
Source: "{#Payload}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\Ivaldi CAD"; Filename: "{app}\packages\desktop\Ivaldi CAD.cmd"; WorkingDir: "{app}"

[Code]
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usUninstall then
  begin
    { Remove the junctions made by start.mjs before uninstalling the tracked files. }
    #include JunctionCleanup
  end;
end;
