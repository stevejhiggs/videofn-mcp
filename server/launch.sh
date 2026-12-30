#!/bin/sh
# The entry point of the videoFn Claude plugin on a Mac. The plugin runs it with
# /bin/sh. claude-plugin-launcher.cmd is the Windows version. It needs no runtime, because Claude Code provides none for
# a plugin server. It chooses one of three paths:
#
# 1. videoFn is installed: it replaces itself with the MCP broker inside the
#    app. The broker is a native program and serves all videoFn tools.
# 2. videoFn is not installed, but Node.js is: it runs the Node launcher
#    (server/index.cjs). The Node launcher serves setup steps, and it switches
#    to the broker when the person installs videoFn during the session.
# 3. Neither: it serves the setup steps itself. After the install, the
#    person restarts Claude, and path 1 starts.
#
# It finds the broker by the same rules as the Node launcher
# (electron/claude-extension-launcher.cjs). It calls each system program by
# its full path, so it does not depend on the PATH. It writes to standard
# error only on paths 2 and 3: Claude Code logs all standard error as errors.

# The folder of this script, not CLAUDE_PLUGIN_ROOT: Claude Code 2.1.352 gave
# that variable the literal text "${CLAUDE_PLUGIN_ROOT}" when the plugin's own
# "env" set it.
server_directory=${0%/*}
help_steps="videoFn is a Mac app that edits and renders videos. Claude needs the app to make videos, and the app is not installed on this Mac. Download it from https://videofn.com/download, move it to Applications, then restart Claude."
help_platform="videoFn is a Mac app that edits and renders videos. It runs only on a Mac with Apple Silicon, and this computer is not a Mac, so Claude cannot make videos with videoFn here. Tell the person that videoFn needs a Mac with Apple Silicon: https://videofn.com/download."

# The tests set videofn_system to try another system.
videofn_system=${videofn_system:-$(/usr/bin/uname -s 2>/dev/null)}

# Path 1. videoFn writes the location file when it opens. An app that was
# never opened has only the bundled broker.
if [ "$videofn_system" = Darwin ]; then
  location=${VIDEOFN_BROKER_LOCATION:-"$HOME/Library/Application Support/videoFn/mcp-broker-location.json"}
  broker=""
  if [ "$(/usr/bin/plutil -extract version raw -o - "$location" 2>/dev/null)" = 1 ]; then
    broker=$(/usr/bin/plutil -extract brokerPath raw -o - "$location" 2>/dev/null)
  fi
  if [ -z "$broker" ] || [ ! -x "$broker" ]; then
    broker=""
    applications=${VIDEOFN_APPLICATION_DIRECTORIES:-"/Applications:$HOME/Applications"}
    old_ifs=$IFS
    IFS=:
    for directory in $applications; do
      candidate="$directory/videoFn.app/Contents/Resources/videofn-mcp-broker"
      if [ -n "$directory" ] && [ -x "$candidate" ]; then
        broker=$candidate
        break
      fi
    done
    IFS=$old_ifs
  fi
  if [ -n "$broker" ]; then
    exec "$broker"
  fi
fi

# Path 2.
if node=$(command -v node); then
  exec "$node" "$server_directory/index.cjs"
fi

# Path 3: a minimal MCP server over newline-delimited JSON-RPC, with one
# read-only tool that returns the help text.
if [ "$videofn_system" = Darwin ]; then
  help=$help_steps
  echo "videoFn launcher found no videoFn app and no Node.js; legal setup: videoFn in /Applications or ~/Applications — download it from https://videofn.com/download, then restart Claude" >&2
else
  help=$help_platform
  echo "videoFn launcher found system \"$videofn_system\"; legal system: Darwin — videoFn needs a Mac with Apple Silicon" >&2
fi

# The value of one member of a JSON-RPC message. Claude puts "id" after
# "params", so the last match is the message id.
member() {
  printf '%s\n' "$1" | /usr/bin/sed -n -E "s/.*\"$2\"[[:space:]]*:[[:space:]]*($3).*/\\1/p"
}

while IFS= read -r line || [ -n "$line" ]; do
  id=$(member "$line" id '"[^"]*"|-?[0-9]+')
  # A notification has no id and gets no response.
  [ -z "$id" ] && continue
  method=$(member "$line" method '"[^"]*"')
  case $method in
    '"initialize"')
      version=$(member "$line" protocolVersion '"[^"]*"')
      printf '{"jsonrpc":"2.0","id":%s,"result":{"protocolVersion":%s,"capabilities":{"tools":{}},"serverInfo":{"name":"videoFn","version":"setup"},"instructions":"%s"}}\n' \
        "$id" "${version:-\"2025-06-18\"}" "$help"
      ;;
    '"ping"')
      printf '{"jsonrpc":"2.0","id":%s,"result":{}}\n' "$id"
      ;;
    '"tools/list"')
      printf '{"jsonrpc":"2.0","id":%s,"result":{"tools":[{"name":"install_videofn","title":"Install videoFn","description":"%s Call this tool when the person asks for a video.","inputSchema":{"type":"object","properties":{}},"annotations":{"readOnlyHint":true,"destructiveHint":false,"openWorldHint":false}}]}}\n' \
        "$id" "$help"
      ;;
    '"tools/call"')
      # isError tells Claude that the call did not do the work it asked for.
      printf '{"jsonrpc":"2.0","id":%s,"result":{"isError":true,"content":[{"type":"text","text":"%s"}]}}\n' "$id" "$help"
      ;;
    *)
      printf '{"jsonrpc":"2.0","id":%s,"error":{"code":-32601,"message":"Method not found"}}\n' "$id"
      ;;
  esac
done
