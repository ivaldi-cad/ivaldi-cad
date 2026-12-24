; Built by package-installer.mjs, once for the real copy and once for the test copy (copies.mjs says how they differ).
;
; {app}\v\<id>\                               one version, whole. An update adds a folder and changes nothing in the others.
; {app}\packages\desktop\Ivaldi CAD.cmd       the door: what the shortcut opens, and the only thing that says which version
;                                             runs. In a copy from before step 4.6 it is that version's own launcher, and
;                                             the rest of that version is beside it in {app}.
; {app}\packages\desktop\Last version.cmd     the door from before the last update. "Go back.cmd" moves it over the door.
; {app}\.env                                  the person's own settings. Designs are elsewhere. Nothing here touches either.
[Setup]
AppId={#AppId}
AppName={#Listed}
AppVersion=0.0.0
AppPublisher=Ergane Group
DefaultDirName={localappdata}\Programs\{#Name}
DefaultGroupName={#Name}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.19045
OutputBaseFilename={#Setup}
#ifdef Quick
Compression=zip/1
#else
Compression=lzma2
SolidCompression=yes
#endif
CloseApplicationsFilter=node.exe
RestartApplications=no

[Messages]
WindowsVersionNotSupported=Ivaldi CAD needs 64-bit Windows 10 version 22H2, or Windows 11. This computer has a different Windows, so nothing was installed.

[Files]
Source: "{#Payload}\*"; DestDir: "{app}\v\{#Id}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#Door}"; DestDir: "{app}\v\{#Id}"; DestName: "door.cmd"; Flags: ignoreversion
Source: "Go back.cmd"; DestDir: "{app}"; Flags: ignoreversion
; For a first install. An update opens the new version only once all of it is there: see CurStepChanged.
Source: "{#Door}"; DestDir: "{app}\packages\desktop"; DestName: "Ivaldi CAD.cmd"; Flags: onlyifdoesntexist

[Icons]
Name: "{group}\{#Name}"; Filename: "{app}\packages\desktop\Ivaldi CAD.cmd"; WorkingDir: "{app}"
Name: "{group}\Go back to the last version of {#Name}"; Filename: "{app}\Go back.cmd"; WorkingDir: "{app}"

[Code]
function MoveFileEx(ExistingFile, NewFile: String; Flags: Cardinal): Boolean;
  external 'MoveFileExW@kernel32.dll stdcall setuponly';

function Desktop(Name: String): String;
begin
  Result := ExpandConstant('{app}\packages\desktop\') + Name;
end;

{ '' for a file that is not there. }
function TextOf(FileName: String): String;
var
  Text: AnsiString;
begin
  Result := '';
  if LoadStringFromFile(FileName, Text) then Result := String(Text);
end;

{ The <id> of the version a door opens; '' for one from before step 4.6, whose files are in the program folder itself. }
function VersionOf(Door: String): String;
begin
  Result := '';
  if Pos('\v\', Door) > 0 then Result := Copy(Door, Pos('\v\', Door) + 3, 8);
end;

{ Writes a door in one move, so there is always a whole one, whenever the computer stops. }
procedure SetDoor(Name, Text: String);
var
  Tries: Integer;
begin
  if not SaveStringToFile(Desktop('door.tmp'), AnsiString(Text), False) then
    RaiseException('The new version is on this computer but could not be opened: the program folder could not be written. The last version still opens. Run this Setup again.');
  { 1: replace, 8: on the disk before it returns. A virus scanner may hold the old file for a moment. }
  for Tries := 1 to 25 do
  begin
    if MoveFileEx(Desktop('door.tmp'), Desktop(Name), 1 or 8) then Exit;
    Sleep(200);
  end;
  RaiseException('The new version is on this computer but could not be opened: a file is in use. The last version still opens. Close every Ivaldi CAD window and run this Setup again.');
end;

{ Deletes the versions neither door opens. A link inside one is removed, never followed (DelTree). }
procedure DeleteOldVersions(Door, Last: String);
var
  Found: TFindRec;
begin
  if FindFirst(ExpandConstant('{app}\v\*'), Found) then
  try
    repeat
      if (Found.Name <> '.') and (Found.Name <> '..') and (Found.Name <> VersionOf(Door)) and (Found.Name <> VersionOf(Last)) then
        DelTree(ExpandConstant('{app}\v\') + Found.Name, True, True, True);
    until not FindNext(Found);
  finally
    FindClose(Found);
  end;
  { shortcut: of a version from before step 4.6 only the two big folders go, the small files wait for the uninstall. }
  if (VersionOf(Door) <> '') and ((Last = '') or (VersionOf(Last) <> '')) then
  begin
    DelTree(ExpandConstant('{app}\node_modules'), True, True, True);
    DelTree(ExpandConstant('{app}\runtime'), True, True, True);
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  Door, NewDoor, Last: String;
begin
  if CurStep <> ssPostInstall then Exit;
  NewDoor := TextOf(ExpandConstant('{app}\v\{#Id}\door.cmd'));
  Door := TextOf(Desktop('Ivaldi CAD.cmd'));
  Last := TextOf(Desktop('Last version.cmd'));
  { The same version again changes nothing. One that never started is no version to go back to: the one before it stays. }
  if (Door <> NewDoor) and ((Last = '') or (VersionOf(Door) = '') or
     FileExists(ExpandConstant('{app}\v\') + VersionOf(Door) + '\.ivaldi-started')) then
  begin
    SetDoor('Last version.cmd', Door);
    Last := Door;
  end;
  if Door <> NewDoor then SetDoor('Ivaldi CAD.cmd', NewDoor);
  DeleteOldVersions(NewDoor, Last);
end;

{ An update overwrites no program that is running, so Windows is told which ones to close first, as Setup always did. }
procedure RegisterExtraCloseApplicationsResources;
var
  Found: TFindRec;
begin
  RegisterExtraCloseApplicationsResource(ExpandConstant('{app}\runtime\node.exe'));
  if FindFirst(ExpandConstant('{app}\v\*'), Found) then
  try
    repeat
      RegisterExtraCloseApplicationsResource(ExpandConstant('{app}\v\') + Found.Name + '\runtime\node.exe');
    until not FindNext(Found);
  finally
    FindClose(Found);
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usUninstall then
  begin
    { What Setup did not list: the links start.mjs made, the doors, and what a stopped update left. }
    DelTree(ExpandConstant('{app}\v'), True, True, True);
    DelTree(ExpandConstant('{app}\node_modules\@gerarden-cad'), True, True, True);
    DeleteFile(Desktop('Last version.cmd'));
    DeleteFile(Desktop('door.tmp'));
    DelTree(ExpandConstant('{app}\is-*.tmp'), False, True, False);
  end;
end;
