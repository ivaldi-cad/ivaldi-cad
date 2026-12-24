; Built by package-installer.mjs, once for the real copy and once for the test copy (copies.mjs says how they differ).
;
; {app}\v\<id>\                               one version, whole. An update adds a folder and changes nothing in the others.
; {app}\v\<id>\.ivaldi-files                  the mark that Setup made that folder, and the list of what it put there.
; {app}\packages\desktop\Ivaldi CAD.cmd       the door: what the shortcut opens. It alone says which version runs and which one
;                                             was there before it, so both always change together. In a copy from before
;                                             step 4.6 it is that version's own launcher, and the rest is beside it in {app}.
; {app}\packages\desktop\Old launcher.cmd     that launcher, once an update has put a door in its place.
; {app}\.env                                  the person's own settings.
;
; A person may keep designs anywhere, also in here (IVALDI_DATA=v\My designs). So nothing below deletes a folder with what
; is in it: only files Setup listed, links, and folders that are empty by then. What is in doubt stays.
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
; First, so that what a stopped Setup leaves has its mark too.
Source: "{#List}"; DestDir: "{app}\v\{#Id}"; DestName: ".ivaldi-files"; Flags: ignoreversion
Source: "{#Payload}\*"; DestDir: "{app}\v\{#Id}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#Door}"; DestDir: "{app}\v\{#Id}"; DestName: "door.cmd"; Flags: ignoreversion
Source: "Go back.cmd"; DestDir: "{app}"; Flags: ignoreversion
; For a first install. An update opens the new version only once all of it is there: see CurStepChanged.
Source: "{#Door}"; DestDir: "{app}\packages\desktop"; DestName: "Ivaldi CAD.cmd"; Flags: onlyifdoesntexist

[Icons]
Name: "{group}\{#Name}"; Filename: "{app}\packages\desktop\Ivaldi CAD.cmd"; WorkingDir: "{app}"
Name: "{group}\Go back to the last version of {#Name}"; Filename: "{app}\Go back.cmd"; WorkingDir: "{app}"

[Code]
const
  Mark = 'Ivaldi CAD Setup ';

var
  NotOpened: Boolean;

function MoveFileEx(ExistingFile, NewFile: String; Flags: Cardinal): Boolean;
  external 'MoveFileExW@kernel32.dll stdcall setuponly';
function FlushFileBuffers(Handle: THandle): Boolean;
  external 'FlushFileBuffers@kernel32.dll stdcall setuponly';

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

{ What stands in Text between After and Before; '' when After is not in it. }
function Between(Text, After, Before: String): String;
begin
  Result := '';
  if Pos(After, Text) = 0 then Exit;
  Result := Copy(Text, Pos(After, Text) + Length(After), Length(Text));
  Result := Copy(Result, 1, Pos(Before, Result) - 1);
end;

{ The version a door opens; '' for one from before step 4.6. }
function VersionOf(Door: String): String;
begin
  Result := Between(Door, '%~dp0..\..\v\', '\');
end;

{ The list in a version's folder, when the Setup of the copy AppId made that folder under that name. }
function ListIn(Folder, AppId: String; var Lines: TArrayOfString): Boolean;
begin
  Result := False;
  if LoadStringsFromFile(Folder + '\.ivaldi-files', Lines) then
    if GetArrayLength(Lines) > 0 then
      Result := Lines[0] = Mark + AppId + ' ' + ExtractFileName(Folder);
end;

{ Taking a link away never touches what it points at. start.mjs makes these. }
procedure DeleteLinks(Folder: String);
var
  Found: TFindRec;
begin
  Folder := Folder + '\node_modules\@gerarden-cad';
  if FindFirst(Folder + '\*', Found) then
  try
    repeat
      if (Found.Attributes and $400) <> 0 then RemoveDir(Folder + '\' + Found.Name);
    until not FindNext(Found);
  finally
    FindClose(Found);
  end;
  RemoveDir(Folder);
end;

{ Only what the list names. RemoveDir takes no folder that still has something in it. }
procedure DeleteVersion(Folder: String; Lines: TArrayOfString);
var
  I: Integer;
  AllGone: Boolean;
begin
  { Windows does not always get to close an open copy first. It takes away no program that runs, so that goes first: a
    version still open after a step back stays whole, until a later Setup. }
  if FileExists(Folder + '\runtime\node.exe') then
    if not DeleteFile(Folder + '\runtime\node.exe') then
    begin
      Log('Left, because it is open: ' + Folder);
      Exit;
    end;
  DeleteLinks(Folder);
  AllGone := True;
  for I := 1 to GetArrayLength(Lines) - 1 do
    if FileExists(Folder + '\' + Lines[I]) then
      if not DeleteFile(Folder + '\' + Lines[I]) then AllGone := False;
  { The list goes last: what could not be deleted now is still known next time. }
  if AllGone then DeleteFile(Folder + '\.ivaldi-files');
  for I := GetArrayLength(Lines) - 1 downto 1 do
    if Copy(Lines[I], Length(Lines[I]), 1) = '\' then RemoveDir(Folder + '\' + Lines[I]);
  if not RemoveDir(Folder) then Log('Left, because Setup did not put all of it there: ' + Folder);
end;

{ Every version of this copy, except the ones the door names. }
procedure DeleteVersions(Door: String);
var
  Found: TFindRec;
  Lines: TArrayOfString;
begin
  if FindFirst(ExpandConstant('{app}\v\*'), Found) then
  try
    repeat
      if Pos('\v\' + Found.Name + '\', Door) = 0 then
        if ListIn(ExpandConstant('{app}\v\') + Found.Name, '{#AppId}', Lines) then
          DeleteVersion(ExpandConstant('{app}\v\') + Found.Name, Lines);
    until not FindNext(Found);
  finally
    FindClose(Found);
  end;
  RemoveDir(ExpandConstant('{app}\v'));
end;

{ Is the other copy's program in this folder? Also when Windows does not list it, and by whatever name the folder is reached. }
function HoldsOther(Folder: String): Boolean;
var
  Found: TFindRec;
  Lines: TArrayOfString;
begin
  Folder := AddBackslash(Folder);
  { Before step 4.6 there was only the real copy, with its mark in the program folder itself. }
  Result := ('{#Other}' = 'IvaldiCAD-Internal') and FileExists(Folder + '.ivaldi-installed');
  if FindFirst(Folder + 'v\*', Found) then
  try
    repeat
      if ListIn(Folder + 'v\' + Found.Name, '{#Other}', Lines) then Result := True;
    until not FindNext(Found);
  finally
    FindClose(Found);
  end;
end;

{ Why Setup may not use this folder; '' when it may. }
function Refusal(Folder: String): String;
var
  Other, Last: String;
  Overlap: Boolean;
begin
  Result := '';
  Overlap := False;
  Folder := RemoveBackslashUnlessRoot(ExpandFileName(Folder));
  if RegQueryStringValue(HKEY_CURRENT_USER, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{#Other}_is1', 'Inno Setup: App Path', Other) then
    if DirExists(Other) then
      Overlap := PathStartsWith(AddBackslash(Folder), AddBackslash(Other), True) or PathStartsWith(AddBackslash(Other), AddBackslash(Folder), True);
  repeat
    if HoldsOther(Folder) then Overlap := True;
    Last := Folder;
    Folder := ExtractFileDir(Folder);
  until (Folder = Last) or (Folder = '');
  if Overlap then
    Result := 'This folder has {#OtherName} in it, or is inside it or around it. {#Name} needs a folder of its own, so that neither can change the other. Nothing was changed. Choose another folder.';
end;

{ On the page, before Setup goes on. }
function NextButtonClick(CurPageID: Integer): Boolean;
var
  Why: String;
begin
  Result := True;
  if (CurPageID <> wpSelectDir) or WizardSilent then Exit;
  Why := Refusal(WizardDirValue);
  Result := Why = '';
  if not Result then MsgBox(Why, mbError, MB_OK);
end;

{ With nobody there, or when Setup did not ask for the folder. Nothing is copied yet. }
function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := Refusal(ExpandConstant('{app}'));
end;

function OnDisk(FileName: String): Boolean;
var
  Written: TFileStream;
begin
  Result := False;
  try
    Written := TFileStream.Create(FileName, fmOpenWrite);
    try
      Result := FlushFileBuffers(Written.Handle);
    finally
      Written.Free;
    end;
  except
    Log('Not on the disk yet: ' + GetExceptionMessage);
  end;
end;

{ Writes the file beside its place and moves it there in one move, so there is always a whole one, whenever the computer stops. }
function Put(Name, Text: String): Boolean;
var
  Tries: Integer;
begin
  Result := False;
  if not SaveStringToFile(Desktop('door.tmp'), AnsiString(Text), False) then Exit;
  { A virus scanner may hold a file for a moment. 1: replace, 8: on the disk before it returns. }
  for Tries := 1 to 25 do
  begin
    if OnDisk(Desktop('door.tmp')) then
      if MoveFileEx(Desktop('door.tmp'), Desktop(Name), 1 or 8) then
      begin
        Result := True;
        Exit;
      end;
    Sleep(200);
  end;
end;

{ Now all of the new version is there, one move opens it. Until that move the door is the old one, whole. }
procedure CurStepChanged(CurStep: TSetupStep);
var
  Door, NewDoor, Before: String;
  Ready: Boolean;
begin
  if CurStep <> ssPostInstall then Exit;
  Door := TextOf(Desktop('Ivaldi CAD.cmd'));
  { The same version again changes nothing. }
  if VersionOf(Door) <> '{#Id}' then
  begin
    Ready := True;
    Before := Between(Door, 'rem before: ', #13);
    if Door = '' then
      Before := 'none'
    else if VersionOf(Door) = '' then
    begin
      Before := 'Old launcher.cmd';
      Ready := Put(Before, Door);
    end
    { A version that never started is no version to go back to: the one before it stays. }
    else if (Before = 'none') or FileExists(ExpandConstant('{app}\v\') + VersionOf(Door) + '\.ivaldi-started') then
      Before := '..\..\v\' + VersionOf(Door) + '\door.cmd';
    NewDoor := TextOf(ExpandConstant('{app}\v\{#Id}\door.cmd'));
    StringChangeEx(NewDoor, 'rem before: none', 'rem before: ' + Before, True);
    if Ready then Ready := Put('Ivaldi CAD.cmd', NewDoor);
    if not Ready then
    begin
      NotOpened := True;
      SuppressibleMsgBox('The new version is on this computer, but it could not be opened, because a file is in use. The shortcut still opens the version you had, and nothing is lost. Close every {#Name} window and run this Setup again.', mbError, MB_OK, IDOK);
      Exit;
    end;
    Door := NewDoor;
  end;
  DeleteVersions(Door);
end;

{ With nobody there to read that message, whoever started Setup sees it did not work. }
function GetCustomSetupExitCode: Integer;
begin
  Result := 0;
  if NotOpened then Result := 9;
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

{ Says what is still in the program folder. The uninstaller itself goes last, so its own files do not count. }
procedure SayWhatIsLeft;
var
  Found: TFindRec;
  Left: String;
begin
  if FindFirst(ExpandConstant('{app}\*'), Found) then
  try
    repeat
      if (Found.Name <> '.') and (Found.Name <> '..') and not PathStartsWith(Found.Name, 'unins000.', True) then
        Left := Left + #13#10 + Found.Name;
    until not FindNext(Found);
  finally
    FindClose(Found);
  end;
  if Left <> '' then
    SuppressibleMsgBox('Not everything in this folder was put there by Setup, so this was left as it is. Your own settings or designs may be in it.' + #13#10#13#10 + ExpandConstant('{app}') + Left, mbInformation, MB_OK, IDOK);
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usUninstall then
  begin
    DeleteVersions('');
    DeleteLinks(ExpandConstant('{app}'));
    DeleteFile(Desktop('Old launcher.cmd'));
    DeleteFile(Desktop('door.tmp'));
  end;
  if CurUninstallStep = usPostUninstall then SayWhatIsLeft;
end;
