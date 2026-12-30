@echo off
rem The entry point of the videoFn plugin on Windows. claude-plugin-launcher.sh
rem is the Mac version, and it explains the three paths. Claude Code and Codex
rem run this file with cmd.exe, because each Windows computer has it.
rem
rem Keep the CRLF line ends: cmd.exe can miss a label in a file without them.
rem Keep the text ASCII: cmd.exe reads the file in the code page of the computer.
setlocal EnableExtensions DisableDelayedExpansion

rem Path 1. The app writes the location file in the format of
rem formatBrokerLocation (electron/integrations/claude-extension.ts), with one
rem member on each line. The quotes divide a line into the name and the value.
rem A path with characters outside the code page does not match here. The
rem standard folders below do, because Windows gives their names itself.
set "location=%VIDEOFN_BROKER_LOCATION%"
if not defined location set "location=%LOCALAPPDATA%\videoFn\mcp-broker-location.json"
set "version="
set "broker="
if not exist "%location%" goto bundled
for /f usebackq^ tokens^=2-4^ delims^=^" %%A in ("%location%") do (
  if "%%A"=="version" set "version=%%B"
  if "%%A"=="brokerPath" set "broker=%%C"
)
if not "%version%"==": 1," goto bundled
if not defined broker goto bundled
set "broker=%broker:\\=\%"
if exist "%broker%" goto run

:bundled
set "directories=%VIDEOFN_APPLICATION_DIRECTORIES%"
if not defined directories set "directories=%LOCALAPPDATA%\Programs;%ProgramFiles%"
for %%D in ("%directories:;=" "%") do (
  if exist "%%~D\videoFn\resources\videofn-mcp-broker.exe" (
    set "broker=%%~D\videoFn\resources\videofn-mcp-broker.exe"
    goto run
  )
)
rem The alias of the broker in a Microsoft Store package. bundledBrokerPaths in
rem claude-extension-launcher.cjs explains it.
if defined VIDEOFN_APPLICATION_DIRECTORIES goto missing
set "broker=%LOCALAPPDATA%\Microsoft\WindowsApps\videofn-mcp-broker.exe"
if exist "%broker%" goto run

rem Path 2.
:missing
set "node="
for %%N in (node.exe) do set "node=%%~$PATH:N"
if not defined node goto setup
"%node%" "%~dp0index.cjs"
exit /b

rem Path 3. A batch file cannot read JSON, so PowerShell serves the setup text.
rem Each Windows computer has this version of PowerShell.
:setup
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0setup.ps1"
exit /b

:run
"%broker%"
exit /b
