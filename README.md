# videoFn MCP

**Video editor for your AI assistant. Builds, checks and renders edits on your Mac.**

[![videoFn: make and edit videos with Claude or ChatGPT](https://videofn.com/brand/og.png)](https://videofn.com)

[videoFn](https://videofn.com) gives Claude, ChatGPT, Codex or any MCP client
the tools to edit video on your Mac. Your assistant builds the edit, checks its own work and fixes the
problems it finds. You watch the live preview, give notes in plain English and
export the finished MP4.

> [!IMPORTANT]
> **You need the videoFn app to make videos.** This plugin and connector only
> connect your assistant to the app. They contain no video editor. Download
> videoFn for your Apple Silicon Mac from
> [videofn.com/download](https://videofn.com/download), move it to
> Applications and open it one time. Until the app is installed, your
> assistant can only tell you where to download it.

This repository publishes the videoFn Claude plugin, the videoFn connector for
Claude Desktop (`videoFn.mcpb`) and the metadata for the
[MCP Registry](https://registry.modelcontextprotocol.io).

## What it does

videoFn is a native video editor for Apple Silicon Macs with a built-in MCP
server. You brief your AI assistant, and it uses videoFn's tools to build the
edit from your footage, screen recordings, photos, music or documents.

- **[It checks its own work.](https://videofn.com/landing/ai-video-review)** videoFn measures text legibility against moving
  backgrounds, cut pacing, speech cuts, audio and visual sync, and the exported
  file. The assistant fixes what the checks find.
- **You stay in control.** The live preview shows the edit as it takes shape.
  Give notes in plain English, or change timing yourself in the editor.
- **[Rendering happens on your Mac.](https://videofn.com/landing/local-video-rendering)** No uploads, no render queue.
  Transcription, voiceover, noise reduction, subject tracking and image
  background removal also run on the device. Your assistant receives
  transcripts, measurements and the preview frames it asks for, under its
  provider's terms.
- **[Buy it once.](https://videofn.com/pricing)** videoFn is free to try with a watermark on exports. One
  purchase removes the watermark. No account, no subscription, no credits.
  Your AI assistant is billed separately by its provider.

## What people make with it

- [Product demos](https://videofn.com/landing/product-demo-video) and launch
  videos from [screen recordings](https://videofn.com/landing/screen-recording)
- [App Store preview videos](https://videofn.com/landing/app-store-preview-video)
- [Release notes and changelog videos](https://videofn.com/landing/changelog-video)
- [Vertical social clips](https://videofn.com/landing/social-clips) with
  captions from longer recordings
- [Explainers](https://videofn.com/landing/explainer-video) from a script, a
  [PDF](https://videofn.com/landing/pdf-to-video), a
  [Word document](https://videofn.com/landing/word-to-video) or a
  [spreadsheet](https://videofn.com/landing/excel-to-video)
- [Talking-head cleanup](https://videofn.com/landing/speech-cleanup): remove
  filler words and long pauses, add
  [subtitles](https://videofn.com/landing/captions-and-subtitles)
- [Beat-synced edits](https://videofn.com/landing/audio-synced-editing),
  [lyric videos](https://videofn.com/landing/lyric-video),
  [music videos from photos](https://videofn.com/landing/music-video-from-photos),
  [YouTube intros](https://videofn.com/landing/youtube-intro) and
  [video ads](https://videofn.com/landing/video-ads)

See [all use cases](https://videofn.com/landing) and
[all features](https://videofn.com/features).

## Example prompts

- "Make a 30-second launch video from the screen recording in my Downloads
  folder. Add captions and some upbeat music."
- "Cut the ums and long pauses from this interview and add subtitles."
- "Turn this PDF report into a two-minute narrated explainer with animated
  charts."
- "Make a vertical clip of the best 45 seconds of this podcast recording."

## Guides

- [Can Claude edit videos? How to do it on Mac](https://videofn.com/guides/can-claude-edit-videos)
- [Edit video with Claude](https://videofn.com/landing/edit-video-with-claude)
  and [edit video with ChatGPT](https://videofn.com/landing/edit-video-with-chatgpt)
- [How to make a product demo video for your app](https://videofn.com/guides/make-a-product-demo-video)
- [How to add subtitles to a video on Mac](https://videofn.com/guides/add-subtitles-to-video-mac)
- [How to remove silence from a video on Mac](https://videofn.com/guides/remove-silence-from-video)
- [How to cut a video to the beat of a song](https://videofn.com/guides/cut-video-to-the-beat)

## Requirements

- An Apple Silicon Mac
- **The videoFn app**, from [videofn.com/download](https://videofn.com/download). Every edit and render happens in the app.
- An MCP client: Claude Desktop, Claude Code, ChatGPT, OpenAI Codex or another
  client

## Install

1. Download videoFn from [videofn.com/download](https://videofn.com/download)
   and open it.
2. On the launch screen, select **Connect** for your assistant.
3. Ask your assistant for a video.

**Claude plugin:** this repository is also a Claude plugin. First install the
videoFn app (step 1 above). Then, in Claude Code, install the plugin with one
command:

```
/plugin install videofn --marketplace stevejhiggs/videofn-mcp
```

The plugin cannot make videos without the videoFn app. Until the app is
installed, it only tells Claude where to download it.

**Claude Desktop only:** you can also install the connector first. Download
`videoFn.mcpb` from the
[latest release](https://github.com/stevejhiggs/videofn-mcp/releases/latest)
and open it. The connector needs the videoFn app. Until the app is installed,
it tells Claude where to download it.

## How the connector works

The connector and the plugin contain small launchers and no editor code. They
make no network requests. Each launcher starts the MCP broker
inside the installed videoFn app, so the connector always matches the app
version you have. The broker starts the app when your assistant first needs
it.

- `videoFn.mcpb` runs `server/index.cjs` with the Node.js inside Claude
  Desktop. The launcher uses only Node.js built-in modules.
- The plugin runs `server/launch.sh` with `/bin/sh`, so it needs no Node.js.
  The script finds the broker from the location file that videoFn writes in
  `~/Library/Application Support/videoFn`, or in `/Applications` or
  `~/Applications`, and replaces itself with the broker. When videoFn is not
  installed, it runs `server/index.cjs` if Node.js is present. Otherwise it
  answers Claude itself with the download steps.

## Security

videoFn's tools can read and write files, import media from URLs, record the
screen and control a browser. So only your assistant, running as your macOS
user, can reach them:

- **Your assistant starts the connection.** The assistant starts the launcher
  as a child process and talks to it through standard input and output. The
  launcher then becomes the MCP broker. Only the process that started it can
  send it messages.
- **The broker reaches the app through a private socket.** The app listens on
  a Unix domain socket at
  `~/Library/Application Support/videoFn/mcp.sock`. The folder has mode
  `0700` and the socket has mode `0600`, so only your macOS user can open it.
  The app sets these permissions before it makes the socket available.
- **No network port.** The app opens no TCP port for MCP, so other computers,
  other users on your Mac and web pages in your browser cannot connect to it,
  and no other program can take its place on a port.
- **The app checks each request.** It accepts only localhost `Host` and
  `Origin` headers, and it accepts only a broker that matches the installed
  app.
- **The launchers make no network requests.** They only find the broker and
  start it, or tell your assistant how to install videoFn.

Your projects, media and exports stay on your Mac. Your assistant receives
the tool results that it asks for, such as transcripts, measurements and
preview frames. Read [videofn.com/privacy](https://videofn.com/privacy).

## Links

- Website: [videofn.com](https://videofn.com)
- How it works: [videofn.com/how-it-works](https://videofn.com/how-it-works)
- Guides: [videofn.com/guides](https://videofn.com/guides)
- Download: [videofn.com/download](https://videofn.com/download)
- Pricing: [videofn.com/pricing](https://videofn.com/pricing)
- Privacy: [videofn.com/privacy](https://videofn.com/privacy)
- Support: [support@videofn.com](mailto:support@videofn.com)

## Licence

The files in this repository, including the launcher in `videoFn.mcpb` and the plugin, are
under the MIT licence. The videoFn app is proprietary software.
