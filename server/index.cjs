"use strict";

// The entry point of the videoFn MCPB. Claude Desktop runs it with its own
// Node.js. The videoFn Claude plugin runs it too, through
// claude-plugin-launcher.sh or claude-plugin-launcher.cmd, when videoFn is not installed and Node.js is on
// the person's PATH. Claude Code has no runtime of its own for a plugin server,
// and it fails to start a `node` server when `node` is missing (tested with
// Claude Code 2.1.309, as a plugin .mcp.json and as a plugin MCPB).
// It reads the current broker path at startup, so the extension stays valid
// after a videoFn update moves the signed broker. Without a broker, it serves
// setup steps and switches to the broker when videoFn is installed.
//
// The fallback paths below must match brokerLocationPath in
// electron/platform/. The tests "uses the standard macOS location when Claude
// omits the manifest environment" and "uses the standard Windows location" pin
// them together.

const { spawn } = require("node:child_process");
const { constants } = require("node:fs");
const { access, readFile } = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

// When videoFn is missing, the launcher answers MCP itself with these steps,
// so Claude can tell the person what to do. Without this server, Claude
// shows only a failed extension.
const SETUP_HELP =
  "videoFn is a Mac app that edits and renders videos. Claude needs the app to make videos, and the app is not installed on this Mac. Download it from https://videofn.com/download, move it to Applications, then ask again. If the videoFn tools still do not appear, restart Claude.";
// The released videoFn runs only on macOS. On Windows, the launcher looks for
// the app, and it serves this text when it finds none. Change that when a
// Windows app is released. On another system it never looks for the app.
const UNSUPPORTED_HELP =
  "videoFn is a Mac app that edits and renders videos. It runs only on a Mac with Apple Silicon, and this computer is not a Mac, so Claude cannot make videos with videoFn here. Tell the person that videoFn needs a Mac with Apple Silicon: https://videofn.com/download.";
const READY = "videoFn is ready. Its tools are now available: list the tools again, then continue with the request.";
const SETUP_TOOL = "install_videofn";
// The id of the launcher's own initialize request to the broker. Claude never
// sees its response.
const LAUNCHER_INITIALIZE_ID = "videofn-launcher-initialize";
// The broker answers initialize itself, before it starts the app.
const BROKER_INITIALIZE_TIMEOUT_MS = 30_000;
// windowsHide stops Windows from opening a console window for the broker.
const BROKER_OPTIONS = { stdio: ["pipe", "pipe", "pipe"], windowsHide: true };

const WINDOWS = process.platform === "win32";

function localAppData() {
  return process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
}

// The folder of videoFn's own files.
function dataDirectory() {
  return WINDOWS ? path.join(localAppData(), "videoFn") : path.join(os.homedir(), "Library", "Application Support", "videoFn");
}

// The executable broker that videoFn recorded. Throws an actionable error
// when the location file or the broker is missing.
async function recordedBroker() {
  const locationPath = process.env.VIDEOFN_BROKER_LOCATION || path.join(dataDirectory(), "mcp-broker-location.json");

  let location;
  try {
    location = JSON.parse(await readFile(locationPath, "utf8"));
  } catch (error) {
    throw new Error(
      `videoFn launcher could not read broker location "${locationPath}" (${error instanceof Error ? error.message : String(error)}); legal file: start videoFn, then ask again`,
    );
  }
  if (location?.version !== 1 || typeof location.brokerPath !== "string" || location.brokerPath.length === 0) {
    throw new Error(
      `videoFn launcher found an invalid broker location in "${locationPath}"; legal file: version 1 with a non-empty brokerPath — start videoFn, then ask again`,
    );
  }

  try {
    await access(location.brokerPath, constants.X_OK);
  } catch (error) {
    throw new Error(
      `videoFn launcher could not execute broker "${location.brokerPath}" (${error instanceof Error ? error.message : String(error)}); legal broker: the executable in the current videoFn app — start videoFn, then ask again`,
    );
  }

  return location.brokerPath;
}

// The broker inside an installed videoFn, in each folder that can hold the
// app. videoFn writes the location file when it first opens, so an app that
// was never opened has only this path. VIDEOFN_APPLICATION_DIRECTORIES, a list
// in the form of PATH, replaces the folders. The Windows folders are the two
// defaults of the electron-builder installer: for one user, and for all users.
// A Microsoft Store package has a folder that changes with each version, and
// Windows hides its location file from other programs until the usual folder
// exists. Its broker has an alias instead, at the same path for each version.
function bundledBrokerPaths() {
  const standard = WINDOWS
    ? [path.join(localAppData(), "Programs"), process.env.ProgramFiles ?? ""]
    : ["/Applications", path.join(os.homedir(), "Applications")];
  const directories = process.env.VIDEOFN_APPLICATION_DIRECTORIES?.split(path.delimiter) ?? standard;
  const broker = WINDOWS ? ["videoFn", "resources", "videofn-mcp-broker.exe"] : ["videoFn.app", "Contents", "Resources", "videofn-mcp-broker"];
  const paths = directories.filter((directory) => directory.length > 0).map((directory) => path.join(directory, ...broker));
  if (WINDOWS && process.env.VIDEOFN_APPLICATION_DIRECTORIES === undefined) {
    paths.push(path.join(localAppData(), "Microsoft", "WindowsApps", "videofn-mcp-broker.exe"));
  }
  return paths;
}

// The recorded broker, else the first executable broker in an installed app.
async function findBroker() {
  let recordedProblem;
  try {
    return await recordedBroker();
  } catch (error) {
    recordedProblem = error instanceof Error ? error.message : String(error);
  }
  const candidates = bundledBrokerPaths();
  for (const candidate of candidates) {
    try {
      await access(candidate, constants.X_OK);
      return candidate;
    } catch {
      // Not installed in this folder; try the next one.
    }
  }
  const legal = WINDOWS ? "videoFn in its standard install folder or from the Microsoft Store" : "videoFn.app in /Applications or ~/Applications";
  throw new Error(
    `${recordedProblem}\nvideoFn launcher found no installed broker at ${candidates.map((candidate) => `"${candidate}"`).join(", ")}; legal app: ${legal} — download videoFn from https://videofn.com/download`,
  );
}

// Calls onLine with each newline-delimited message from a stream.
function readLines(stream, onLine) {
  let buffered = "";
  stream.setEncoding("utf8");
  stream.on("data", (data) => {
    buffered += data;
    let end;
    while ((end = buffered.indexOf("\n")) !== -1) {
      const line = buffered.slice(0, end).trim();
      buffered = buffered.slice(end + 1);
      if (line.length > 0) onLine(line);
    }
  });
}

function parse(line) {
  try {
    const message = JSON.parse(line);
    return message !== null && typeof message === "object" ? message : null;
  } catch {
    return null;
  }
}

function write(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

// A minimal MCP server over newline-delimited JSON-RPC with one read-only
// tool that returns the help text. It looks for the broker again on each
// tools/list and tools/call request; the setup text asks the person to ask
// again after the install, which sends one. When it finds a broker, it initializes the
// broker with Claude's own initialize parameters, passes every later message
// through, and sends tools/list_changed, so Claude gets videoFn's tools
// without a restart.
function serveUntilBroker(help = SETUP_HELP) {
  let initializeParams = null;
  let clientInitialized = false;
  let broker = null;
  // Each message waits for the one before it, so a broker switch keeps the
  // order of Claude's messages.
  let queue = Promise.resolve();

  const answer = (request) => {
    switch (request.method) {
      case "initialize":
        return {
          protocolVersion: request.params?.protocolVersion ?? "2025-06-18",
          capabilities: { tools: { listChanged: true } },
          serverInfo: { name: "videoFn", version: "setup" },
          instructions: help,
        };
      case "ping":
        return {};
      case "tools/list":
        return {
          tools: [
            {
              name: SETUP_TOOL,
              title: "Install videoFn",
              description: `${help} Call this tool when the person asks for a video.`,
              inputSchema: { type: "object", properties: {} },
              annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
            },
          ],
        };
      case "tools/call":
        // isError tells Claude that the call did not do the work it asked for.
        return { isError: true, content: [{ type: "text", text: help }] };
      default:
        return null;
    }
  };

  // Starts the broker and completes its initialize handshake. Resolves with
  // the running broker, or null when it fails to start or answer.
  const connect = (brokerPath) =>
    new Promise((resolve) => {
      const child = spawn(brokerPath, [], BROKER_OPTIONS);
      child.stderr.pipe(process.stderr);
      let connected = false;
      const fail = (reason) => {
        if (connected) return;
        connected = true;
        clearTimeout(timer);
        process.stderr.write(
          `videoFn launcher could not connect to broker "${brokerPath}" (${reason}); legal broker: one that answers initialize — the setup tool stays in place\n`,
        );
        child.kill();
        resolve(null);
      };
      const timer = setTimeout(() => fail("no initialize answer"), BROKER_INITIALIZE_TIMEOUT_MS);
      child.once("error", (error) => fail(error.message));
      child.once("exit", (code) => {
        if (!connected) {
          fail(`exit ${code}`);
          return;
        }
        // Ending the input lets the launcher exit after its last output.
        process.exitCode = code ?? 1;
        process.stdin.destroy();
      });
      readLines(child.stdout, (line) => {
        if (connected) {
          process.stdout.write(`${line}\n`);
          return;
        }
        const message = parse(line);
        if (message?.id !== LAUNCHER_INITIALIZE_ID) return;
        if (message.error) {
          fail(message.error.message ?? "initialize error");
          return;
        }
        connected = true;
        clearTimeout(timer);
        if (clientInitialized) child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
        resolve(child);
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: LAUNCHER_INITIALIZE_ID, method: "initialize", params: initializeParams })}\n`);
    });

  // Switches to the broker when one is installed. Returns true on a switch.
  const trySwitch = async () => {
    if (broker || initializeParams === null || help !== SETUP_HELP) return false;
    let brokerPath;
    try {
      brokerPath = await findBroker();
    } catch {
      return false;
    }
    broker = await connect(brokerPath);
    return broker !== null;
  };

  const handle = async (line) => {
    const request = parse(line);
    let switched = false;
    if (request && (request.method === "tools/list" || request.method === "tools/call")) switched = await trySwitch();
    if (broker) {
      // A setup tool call that Claude sent before it listed the new tools.
      if (request?.method === "tools/call" && request.params?.name === SETUP_TOOL) {
        write({ jsonrpc: "2.0", id: request.id, result: { content: [{ type: "text", text: READY }] } });
      } else {
        broker.stdin.write(`${line}\n`);
      }
    } else if (request) {
      if (request.method === "initialize") initializeParams = request.params ?? {};
      if (request.method === "notifications/initialized") clientInitialized = true;
      // A notification has no id and gets no response.
      if (request.id !== undefined) {
        const result = answer(request);
        write(
          result === null
            ? { jsonrpc: "2.0", id: request.id, error: { code: -32601, message: `Method not found: ${String(request.method)}` } }
            : { jsonrpc: "2.0", id: request.id, result },
        );
      }
    }
    if (switched) write({ jsonrpc: "2.0", method: "notifications/tools/list_changed" });
  };

  readLines(process.stdin, (line) => {
    queue = queue.then(() => handle(line));
  });
  process.stdin.on("end", () => {
    queue = queue.then(() => broker?.stdin.end());
  });
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(signal, () => {
      broker?.kill(signal);
      process.exit(1);
    });
  }
}

async function main() {
  if (process.platform !== "darwin" && !WINDOWS) {
    process.stderr.write(`videoFn launcher found platform "${process.platform}"; legal platform: darwin — videoFn needs a Mac with Apple Silicon\n`);
    serveUntilBroker(UNSUPPORTED_HELP);
    return;
  }
  let brokerPath;
  try {
    brokerPath = await findBroker();
  } catch (error) {
    // Claude keeps standard error in its MCP log.
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    serveUntilBroker(WINDOWS ? UNSUPPORTED_HELP : SETUP_HELP);
    return;
  }

  const broker = spawn(brokerPath, [], BROKER_OPTIONS);
  process.stdin.pipe(broker.stdin);
  broker.stdout.pipe(process.stdout);
  broker.stderr.pipe(process.stderr);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(signal, () => broker.kill(signal));
  }
  await new Promise((resolve, reject) => {
    broker.once("error", reject);
    broker.once("exit", (code) => {
      process.stdin.unpipe(broker.stdin);
      process.exitCode = code ?? 1;
      resolve();
    });
  });
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
