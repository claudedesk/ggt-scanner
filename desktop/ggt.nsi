Unicode true
!include "MUI2.nsh"
Name "GG&&T Scanner"
OutFile "GGT-Scanner-Setup-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\GGT Scanner"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define MUI_ICON "win/ggt.ico"
!define MUI_UNICON "win/ggt.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\GGT Scanner.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open GG&&T Scanner"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "GG&T Scanner"
VIAddVersionKey "FileDescription" "GG&T Scanner installer"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" ""
Section "Install"
  SetOutPath "$INSTDIR"
  File /r "win/*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\GG&T Scanner"
  CreateShortCut "$SMPROGRAMS\GG&T Scanner\GG&T Scanner.lnk" "$INSTDIR\GGT Scanner.exe" "" "$INSTDIR\ggt.ico"
  CreateShortCut "$DESKTOP\GG&T Scanner.lnk" "$INSTDIR\GGT Scanner.exe" "" "$INSTDIR\ggt.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GGTScanner" "DisplayName" "GG&T Scanner"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GGTScanner" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GGTScanner" "DisplayIcon" "$INSTDIR\ggt.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GGTScanner" "DisplayVersion" "${VERSION}"
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GGTScanner" "NoModify" 1
SectionEnd
Section "Uninstall"
  Delete "$DESKTOP\GG&T Scanner.lnk"
  RMDir /r "$SMPROGRAMS\GG&T Scanner"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GGTScanner"
SectionEnd
