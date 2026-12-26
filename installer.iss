; 小说精读器 · Inno Setup 安装脚本
; 编译：ISCC.exe installer.iss  → dist\installer\NovelReader-Setup-<版本>.exe
; 安装布局：<所选上级文件夹>\NovelReader\app（软件本体）+ <所选上级文件夹>\NovelReader\data（默认存储空间）

#define MyAppName "小说精读器"
#define MyAppVersion "1.3.0"
#define MyAppExeName "NovelReader.exe"

[Setup]
AppId={{8E3B7A36-5C5B-4E63-9F53-4E3A6A1B9C2D}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher=NovelReader
VersionInfoVersion=1.3.0.0
VersionInfoProductName=NovelReader
VersionInfoDescription=小说精读器 安装程序
DefaultDirName={code:GetDefaultAppDir}
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=no
AllowNoIcons=yes
PrivilegesRequired=lowest
OutputDir=dist\installer
OutputBaseFilename=NovelReader-Setup-{#MyAppVersion}
SetupIconFile=assets\icon.ico
UninstallDisplayIcon={app}\{#MyAppExeName}
UninstallDisplayName={#MyAppName}
Compression=lzma2/normal
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
CloseApplications=yes
RestartApplications=no
SetupLogging=yes

[Languages]
Name: "chinesesimplified"; MessagesFile: "tools\ChineseSimplified.isl"

[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式「小说精读器」（会替换旧的快捷方式）"; GroupDescription: "附加任务："

[Files]
Source: "dist\NovelReader-win32-x64\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Dirs]
Name: "{code:GetRootDir}\data"; Flags: uninsneveruninstall

[Icons]
Name: "{autodesktop}\小说精读器"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"; IconFilename: "{app}\{#MyAppExeName}"; Comment: "小说精读器 · 看小说学英语"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "立即运行 小说精读器"; Flags: nowait postinstall skipifsilent

[Code]
var
  ParentPage: TInputDirWizardPage;
  DetectedRoot: String;   { 之前装过的 <A> 目录（…\NovelReader），没有则为空 }

{ 探测之前是否装过：1) 卸载注册表里的 InstallLocation；2) 桌面快捷方式「小说精读器.lnk」指向的 app\NovelReader.exe }
function DetectPreviousRoot(): String;
var
  S, Target, AppDir: String;
  Shell: Variant;
begin
  Result := '';
  if RegQueryStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{8E3B7A36-5C5B-4E63-9F53-4E3A6A1B9C2D}_is1', 'InstallLocation', S) then
  begin
    AppDir := RemoveBackslashUnlessRoot(Trim(S));
    if (CompareText(ExtractFileName(AppDir), 'app') = 0) and FileExists(AddBackslash(AppDir) + 'NovelReader.exe') then
    begin
      Result := ExtractFileDir(AppDir);
      Exit;
    end;
  end;
  try
    Shell := CreateOleObject('WScript.Shell');
    Target := Shell.CreateShortcut(ExpandConstant('{userdesktop}\小说精读器.lnk')).TargetPath;
    if (Target <> '') and FileExists(Target) then
    begin
      AppDir := ExtractFileDir(Target);
      if (CompareText(ExtractFileName(AppDir), 'app') = 0) and (CompareText(ExtractFileName(ExtractFileDir(AppDir)), 'NovelReader') = 0) then
        Result := ExtractFileDir(AppDir);
    end;
  except
    Result := '';
  end;
end;

function GetDefaultParent(): String;
var
  P: String;
begin
  { 支持命令行 /PARENT="上级文件夹"（静默安装 / 自动化测试用）；交互式安装时用户可在向导页里改 }
  P := Trim(ExpandConstant('{param:PARENT|}'));
  while (Length(P) > 3) and (P[Length(P)] = '\') do
    Delete(P, Length(P), 1);
  if (Length(P) >= 3) and (P[2] = ':') and (P[3] = '\') then
    Result := P
  else
  begin
    if DetectedRoot = '' then
      DetectedRoot := DetectPreviousRoot();
    if DetectedRoot <> '' then
      Result := ExtractFileDir(DetectedRoot)          { 沿用上次的安装位置 → 原地更新 }
    else if DirExists('D:\') then
      Result := 'D:\Software\Tools'
    else
      Result := 'C:\Software\Tools';
  end;
end;

function GetDefaultAppDir(Param: String): String;
begin
  Result := AddBackslash(GetDefaultParent()) + 'NovelReader\app';
end;

function GetRootDir(Param: String): String;
begin
  Result := ExtractFileDir(ExpandConstant('{app}'));
end;

procedure InitializeWizard;
var
  SubTxt: String;
begin
  if DetectedRoot = '' then
    DetectedRoot := DetectPreviousRoot();
  SubTxt := '安装程序会在下面这个文件夹里创建 NovelReader 文件夹：' + #13#10 +
    '    app   —— 软件本体（NovelReader.exe 等，约 400 MB）' + #13#10 +
    '    data  —— 默认存储空间（书库、生词本、统计、设置和 API 密钥）' + #13#10 + #13#10 +
    '以后导入的书都存在 data 里；更新或重装软件只替换 app，不会动 data。';
  if DetectedRoot <> '' then
    SubTxt := '检测到之前装过：' + DetectedRoot + #13#10 +
      '下面已经默认沿用原来的位置，直接点「下一步」就是覆盖更新（只替换 app，保留 data）。' + #13#10#13#10 + SubTxt;
  ParentPage := CreateInputDirPage(wpSelectDir, '选择安装位置', '要把 小说精读器 装到哪里？', SubTxt, False, '');
  ParentPage.Add('上级文件夹（例如 D:\Software\Tools）：');
  ParentPage.Values[0] := GetDefaultParent();
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  P: String;
begin
  Result := True;
  if CurPageID = ParentPage.ID then
  begin
    P := Trim(ParentPage.Values[0]);
    while (Length(P) > 3) and (P[Length(P)] = '\') do
      Delete(P, Length(P), 1);
    if (Length(P) < 3) or (P[2] <> ':') or (P[3] <> '\') then
    begin
      MsgBox('请输入完整的文件夹路径，例如 D:\Software\Tools', mbError, MB_OK);
      Result := False;
      Exit;
    end;
    ParentPage.Values[0] := P;
    WizardForm.DirEdit.Text := AddBackslash(P) + 'NovelReader\app';
  end;
end;

{ ---------- 检测程序是否正在运行 ---------- }
function IsAppRunning(): Boolean;
var
  ResultCode: Integer;
  Tmp: String;
  Txt: AnsiString;
begin
  Result := False;
  Tmp := ExpandConstant('{tmp}\nr_tasklist.txt');
  DeleteFile(Tmp);
  if Exec(ExpandConstant('{cmd}'), '/C tasklist /FI "IMAGENAME eq NovelReader.exe" /NH > "' + Tmp + '" 2>nul', '', SW_HIDE, ewWaitUntilTerminated, ResultCode) then
  begin
    if FileExists(Tmp) and LoadStringFromFile(Tmp, Txt) then
      Result := Pos('NovelReader.exe', Txt) > 0;
    DeleteFile(Tmp);
  end;
end;

function InitializeSetup(): Boolean;
begin
  Result := True;
  DetectedRoot := DetectPreviousRoot();
  if IsAppRunning() then
  begin
    if not WizardSilent then
      MsgBox('小说精读器正在运行，请先关闭它（包括任务栏里的窗口），再重新运行安装程序。', mbError, MB_OK);
    Result := False;
  end;
end;

{ ---------- 清理遗留的后台服务进程（正常退出会自己关掉；被强杀时可能残留 python server.py 占用词典文件） ---------- }
procedure KillOrphanServers;
var
  ResultCode: Integer;
  PS: String;
begin
  PS := ExpandConstant('{win}\System32\WindowsPowerShell\v1.0\powershell.exe');
  if not FileExists(PS) then
    Exit;
  Exec(PS, '-NoProfile -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like ''*NovelReader*server.py*'' -and $_.Name -like ''python*'' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Sleep(600);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  if not WizardSilent then
    WizardForm.StatusLabel.Caption := '正在检查旧的后台服务…';
  KillOrphanServers;
end;

{ ---------- 迁移已有数据 → <A>\data ---------- }
procedure CopyFileIfMissing(Src, Dst: String);
var
  FindRec: TFindRec;
  ItemName, Target, BooksDir: String;
begin
  if not DirExists(Src) then
    Exit;
  if CompareText(AddBackslash(Src), AddBackslash(Dst)) = 0 then
    Exit;
  ForceDirectories(Dst);
  if FileExists(AddBackslash(Src) + 'config.json') and not FileExists(AddBackslash(Dst) + 'config.json') then
    CopyFile(AddBackslash(Src) + 'config.json', AddBackslash(Dst) + 'config.json', False);
  if FileExists(AddBackslash(Src) + 'vocab.json') and not FileExists(AddBackslash(Dst) + 'vocab.json') then
    CopyFile(AddBackslash(Src) + 'vocab.json', AddBackslash(Dst) + 'vocab.json', False);
  if FileExists(AddBackslash(Src) + 'stats.json') and not FileExists(AddBackslash(Dst) + 'stats.json') then
    CopyFile(AddBackslash(Src) + 'stats.json', AddBackslash(Dst) + 'stats.json', False);
  BooksDir := AddBackslash(Src) + 'books';
  if DirExists(BooksDir) then
  begin
    ForceDirectories(AddBackslash(Dst) + 'books');
    if FindFirst(AddBackslash(BooksDir) + '*.json', FindRec) then
    begin
      try
        repeat
          ItemName := FindRec.Name;
          Target := AddBackslash(Dst) + 'books\' + ItemName;
          if not FileExists(Target) then
            CopyFile(AddBackslash(BooksDir) + ItemName, Target, False);
        until not FindNext(FindRec);
      finally
        FindClose(FindRec);
      end;
    end;
  end;
end;

procedure MigrateData;
var
  NewData, OldData, StorageJson, Src: String;
  Content: AnsiString;
  I: Integer;
begin
  NewData := AddBackslash(GetRootDir('')) + 'data';
  ForceDirectories(NewData);
  { 来源 1：%APPDATA%\NovelReader\data（或 storage.json 指定的位置） }
  OldData := ExpandConstant('{userappdata}\NovelReader\data');
  StorageJson := ExpandConstant('{userappdata}\NovelReader\storage.json');
  if FileExists(StorageJson) and LoadStringFromFile(StorageJson, Content) then
  begin
    I := Pos('"data_dir"', Content);
    if I > 0 then
    begin
      Delete(Content, 1, I + 10);
      I := Pos('"', Content);
      if I > 0 then
      begin
        Delete(Content, 1, I);
        I := Pos('"', Content);
        if I > 0 then
        begin
          Src := Copy(Content, 1, I - 1);
          StringChangeEx(Src, '\\', '\', True);
          if DirExists(Src) then
            OldData := Src;
        end;
      end;
    end;
  end;
  CopyFileIfMissing(OldData, NewData);
  { 来源 2：之前安装位置里的 data（旧版安装脚本装的也认） }
  if DetectedRoot <> '' then
    CopyFileIfMissing(AddBackslash(DetectedRoot) + 'data', NewData);
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
    MigrateData;
end;
