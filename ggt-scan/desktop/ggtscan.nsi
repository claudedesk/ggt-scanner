Unicode true
!include "MUI2.nsh"
Name "GGT Scan"
OutFile "GGT-Scan-Setup-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\GGT Scan"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define MUI_ICON "win/ggtscan.ico"
!define MUI_UNICON "win/ggtscan.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\GGT Scan.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open GGT Scan"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "GGT Scan"
VIAddVersionKey "FileDescription" "GGT Scan installer"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" ""
Section "Install"
  SetOutPath "$INSTDIR"
  File /r "win/*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\GGT Scan"
  CreateShortCut "$SMPROGRAMS\GGT Scan\GGT Scan.lnk" "$INSTDIR\GGT Scan.exe" "" "$INSTDIR\ggtscan.ico"
  CreateShortCut "$DESKTOP\GGT Scan.lnk" "$INSTDIR\GGT Scan.exe" "" "$INSTDIR\ggtscan.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GGTScan" "DisplayName" "GGT Scan"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GGTScan" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GGTScan" "DisplayIcon" "$INSTDIR\ggtscan.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GGTScan" "DisplayVersion" "${VERSION}"
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GGTScan" "NoModify" 1
SectionEnd
Section "Uninstall"
  Delete "$DESKTOP\GGT Scan.lnk"
  RMDir /r "$SMPROGRAMS\GGT Scan"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GGTScan"
SectionEnd
