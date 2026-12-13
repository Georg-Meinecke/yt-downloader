; Optionale PATH-Integration für die mitgelieferten Werkzeuge.
;
; Der Installer prüft, ob yt-dlp/ffmpeg bereits im PATH des Benutzers stehen.
; Nur wenn nicht, wird $INSTDIR\resources\bin an den Benutzer-PATH angehängt
; (keine Adminrechte nötig). Der vorherige PATH-Wert wird gesichert und bei
; der Deinstallation wiederhergestellt.

!include LogicLib.nsh

!macro customInstall
  SearchPath $R0 "yt-dlp.exe"
  SearchPath $R1 "ffmpeg.exe"
  ${If} $R0 == ""
  ${OrIf} $R1 == ""
    ReadRegDWORD $R2 HKCU "Software\YT Downloader" "PathAdded"
    ${If} $R2 == ""
      DetailPrint "Bundled tools are not on the PATH - adding $INSTDIR\resources\bin"
      ReadRegStr $R3 HKCU "Environment" "Path"
      WriteRegExpandStr HKCU "Software\YT Downloader" "PathBackup" "$R3"
      ${If} $R3 == ""
        WriteRegExpandStr HKCU "Environment" "Path" "$INSTDIR\resources\bin"
      ${Else}
        WriteRegExpandStr HKCU "Environment" "Path" "$R3;$INSTDIR\resources\bin"
      ${EndIf}
      WriteRegDWORD HKCU "Software\YT Downloader" "PathAdded" 1
      SendMessage ${HWND_BROADCAST} ${WM_SETTINGCHANGE} 0 "STR:Environment" /TIMEOUT=5000
    ${EndIf}
  ${EndIf}
!macroend

!macro customUnInstall
  ReadRegDWORD $R2 HKCU "Software\YT Downloader" "PathAdded"
  ${If} $R2 == "1"
    ReadRegStr $R3 HKCU "Software\YT Downloader" "PathBackup"
    ${If} $R3 == ""
      DeleteRegValue HKCU "Environment" "Path"
    ${Else}
      WriteRegExpandStr HKCU "Environment" "Path" "$R3"
    ${EndIf}
    SendMessage ${HWND_BROADCAST} ${WM_SETTINGCHANGE} 0 "STR:Environment" /TIMEOUT=5000
  ${EndIf}
  DeleteRegValue HKCU "Software\YT Downloader" "PathAdded"
  DeleteRegValue HKCU "Software\YT Downloader" "PathBackup"
!macroend
