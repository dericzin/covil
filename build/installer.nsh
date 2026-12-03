; Incluído pelo electron-builder no instalador NSIS do Covil.

; "Abrir o Covil quando o Windows iniciar" (src/main/startup.ts) grava o valor
; "Covil" em HKCU\...\Run e o "ligado/desligado" do Gerenciador de Tarefas em
; ...\Explorer\StartupApproved\Run. O desinstalador apaga os dois para o Windows
; não ficar procurando um .exe que não existe mais.
;
; Na atualização automática o instalador novo roda o desinstalador antigo com
; --updated: aí a entrada fica, porque o Covil continua na mesma pasta.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Covil"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "Covil"
  ${endIf}
!macroend
