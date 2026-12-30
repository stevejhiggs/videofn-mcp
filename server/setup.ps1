# Path 3 of claude-plugin-launcher.cmd: a minimal MCP server over
# newline-delimited JSON-RPC, with one read-only tool that returns the help
# text. Keep the text ASCII: Windows PowerShell reads a file without a byte order
# mark in the code page of the computer.
$ErrorActionPreference = "Stop"

# Load the one module that this file uses by its path. By default, PowerShell
# looks for a command in all the installed modules. That took 24 to 30 seconds
# on a computer with many modules, and Claude Code stops waiting after 30.
$PSModuleAutoLoadingPreference = "None"
Import-Module "$PSHOME\Modules\Microsoft.PowerShell.Utility\Microsoft.PowerShell.Utility.psd1"

# There is no released Windows app. Change this text when there is one.
$help = "videoFn is a Mac app that edits and renders videos. It runs only on a Mac with Apple Silicon, and this computer is not a Mac, so Claude cannot make videos with videoFn here. Tell the person that videoFn needs a Mac with Apple Silicon: https://videofn.com/download."

$utf8 = New-Object System.Text.UTF8Encoding $false
$reader = New-Object System.IO.StreamReader ([Console]::OpenStandardInput(), $utf8)
$writer = New-Object System.IO.StreamWriter ([Console]::OpenStandardOutput(), $utf8)
$writer.NewLine = "`n"
$writer.AutoFlush = $true
[Console]::Error.WriteLine("videoFn launcher found no videoFn app and no Node.js on Windows; legal system: a Mac with Apple Silicon - read https://videofn.com/download")

while ($null -ne ($line = $reader.ReadLine())) {
  try { $request = $line | ConvertFrom-Json } catch { continue }
  # A notification has no id and gets no response.
  if ($null -eq $request -or $null -eq $request.id) { continue }
  $response = [ordered]@{ jsonrpc = "2.0"; id = $request.id }
  switch ($request.method) {
    "initialize" {
      $version = $request.params.protocolVersion
      if (-not $version) { $version = "2025-06-18" }
      $response.result = [ordered]@{
        protocolVersion = $version
        capabilities = @{ tools = @{} }
        serverInfo = [ordered]@{ name = "videoFn"; version = "setup" }
        instructions = $help
      }
    }
    "ping" { $response.result = @{} }
    "tools/list" {
      $tool = [ordered]@{
        name = "install_videofn"
        title = "Install videoFn"
        description = "$help Call this tool when the person asks for a video."
        inputSchema = [ordered]@{ type = "object"; properties = @{} }
        annotations = [ordered]@{ readOnlyHint = $true; destructiveHint = $false; openWorldHint = $false }
      }
      $response.result = @{ tools = @($tool) }
    }
    # isError tells the assistant that the call did not do the work it asked for.
    "tools/call" { $response.result = [ordered]@{ isError = $true; content = @([ordered]@{ type = "text"; text = $help }) } }
    default { $response.error = [ordered]@{ code = -32601; message = "Method not found" } }
  }
  $writer.WriteLine((ConvertTo-Json $response -Compress -Depth 10))
}
