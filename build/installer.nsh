; 1.4.0'dan itibaren LanChat kullanıcı klasörüne kurulur (yönetici izni gerekmez, güncellemeler sessiz olur).
; 1.2.0/1.3.0 "tüm kullanıcılar için" Program Files'a kurulmuştu; onu bir kez kaldırıyoruz ki iki kopya kalmasın.
; Ayarlar ve mesaj geçmişi (AppData\Roaming\LanChat) kaldırmada silinmez.
!macro customInit
  ReadRegStr $R8 HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${UNINSTALL_APP_KEY}" "UninstallString"
  ${If} $R8 != ""
    ReadRegStr $R9 HKLM "${INSTALL_REGISTRY_KEY}" "InstallLocation"
    ${If} $R9 == ""
      StrCpy $R9 "$PROGRAMFILES64\LanChat"
    ${EndIf}
    ${IfNot} ${Silent}
      MessageBox MB_OKCANCEL|MB_ICONINFORMATION "LanChat artık bilgisayardaki tüm kullanıcılar için değil, sadece senin için kurulacak. Böylece güncellemeler tek tıkla, izin sormadan gelir.$\r$\n$\r$\nÖnce eski sürüm kaldırılacak. Ayarların ve mesajların korunur. Windows izin isterse 'Evet'e bas." IDOK lanchat_remove_old
      Quit
    ${EndIf}
    lanchat_remove_old:
    ; Açık eski LanChat varsa kapat (kaldırıcı kendisi de sorar ama sessiz modda takılmasın).
    nsExec::Exec 'taskkill /F /IM "LanChat.exe"'
    Pop $R7
    ExecShell "runas" "$R9\Uninstall LanChat.exe" "/S /allusers"
    ; Kaldırıcı kendini geçici klasöre kopyalayıp hemen döner; kayıt silinene kadar bekle (en fazla 90 sn).
    StrCpy $R7 0
    ${Do}
      Sleep 500
      IntOp $R7 $R7 + 1
      ReadRegStr $R8 HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${UNINSTALL_APP_KEY}" "UninstallString"
      ${If} $R8 == ""
        ${ExitDo}
      ${EndIf}
    ${LoopUntil} $R7 >= 180
    Sleep 1000
  ${EndIf}
!macroend
