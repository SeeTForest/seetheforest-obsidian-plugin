# See the Forest Atlas for Obsidian

Explore your notes as an interactive knowledge constellation, directly inside
Obsidian. See the Forest Atlas uses your Vault's real links to help you discover
connections, inspect a note, and return to its original content without losing
your place in the graph.

Try the [author’s graph](https://perrinyong.com) to see how the same Atlas
engine connects published writing. Your own graph runs locally in Obsidian.

**Perrin Yong** · [Blog](https://perrinyong.com) · [GitHub](https://github.com/PerrinYong) · [perrinyong@163.com](mailto:perrinyong@163.com)

[中文使用与工程说明](https://github.com/SeeTForest/seetheforest-obsidian-plugin/blob/main/README.zh-CN.md)

## Make a personal knowledge card

![A portrait of Perrin Yong alongside five topics from his public notes](./docs/images/social-card-en.png)

Open **分享星图 → 社交名片** in exploration mode. Choose a local PNG, JPEG or
WebP (up to 10 MB), zoom and drag to frame it, then add a name, up to three
comma-separated interests and an optional contact line. Use landscape for a post
or portrait for a phone screen. Links start hidden on cards.

**Check the titles before sharing.** Cards show up to five prominent note titles
by default. Open **检查与修改标题** to edit or clear individual labels, or uncheck
**显示大节点标题** to hide them all. Edits affect the image only. The avatar and
card fields stay in memory for this dialog and are never uploaded by the plugin.
The example uses the author's public vault with shortened English labels.

![Black Hole draws in stars on the left, while the spiky ball pops them on the right](./docs/images/atlas-play-en.gif)

*Two separate games recorded in the [web demo](https://perrinyong.com).
In Obsidian, choose a game in the upper left and play with your own notes.*

## Features

- The graph opens in exploration mode with a clear field of stars. Hover or
  select a star to reveal its links. Use the top-right controls for backbone
  or all links. Open 筛选与笔记 for filters, titles and a list of notes.
- Open the global Atlas from the left ribbon's network icon, or use the command
  palette. Keyboard shortcuts are optional.
- Explore a local graph around a note, with depth and link-direction controls.
- Search and filter notes; manage exclusions and color groups in plugin settings.
- Select a node to inspect its details. Use the reading action to open the note
  in Obsidian; selecting a node does not immediately switch tabs.
- Use independent graph panels and a keyboard-accessible note list.
- Toggle graph titles and region names per panel to see the network without text
  labels; hover previews, the reading card and the note list remain available.
- Start **Black Hole** (黑洞吸星) in the top left. Hover near small stars
  to absorb them. As the hole gains mass it can draw in larger stars.
  Recent titles appear at the bottom of the graph.
- Switch to **Urchin** (刺刺球) and sweep across stars. Each hit uses energy.
  Your capacity grows with successful hits. When the spikes retract, pause
  for a half charge. Pop stars from three different groups to complete a chord.
- Starting a game turns on sound. If prompted, select 开启音效 to retry
  or 静音游玩 to play silently. Muting lasts for the current panel.
  Choose one of the three sound styles.
  Select your first star or a note from 本轮笔记 to preview it before reading.
  Restore stars with 恢复星星, or press Esc to return to exploration.
  Each round belongs to one panel. Your files and links stay intact.
- Reopen a large, unchanged global graph after restarting. The first layout
  can take tens of seconds. The loading panel explains the current step.
  Use 清除星图缓存 to clear caches or 重新读取 to rebuild from Obsidian.
- Keep your data local: no telemetry, note uploads, account, subscription,
  runtime downloads, or remote rendering service.

## Save a constellation or a game clip

In exploration mode, choose **分享星图** at the bottom right to preview,
copy or save a PNG of the current graph. Toggle **显示连线** to include or
hide links in the image without changing your graph. Optionally add a title, signature,
date and counts. The date marks the snapshot. Counts reflect the current filters.

In either game, choose **录制 8 秒** and play for eight seconds with the window
visible. Leave sound on to include game audio. Preview the
clip before saving it as MP4 or WebM, depending on the desktop runtime.

Plain graph images and game clips omit note labels, paths and panels.
Social cards can include note titles and your photo. Check the preview for
graph structure, colors and any personal information before sharing.
The plugin does not record your desktop or microphone. **复制体验链接**
copies a link to the author's public demo. Your graph stays local.

## Requirements and installation

This release targets **desktop Obsidian 1.11.7 or later**. Mobile is not yet
supported. Some controls currently use Chinese labels. The plugin complements
the native Graph view; it does not implement every advanced native Graph option.

Plugin **2.2.0** bundles signed **Atlas 1.4.0 / Network API v2**.
Find [See the Forest Atlas in the community directory](https://community.obsidian.md/plugins/seetheforest-atlas).
Check the version shown there when updating.

If the plugin is not available in your client's community search, download `main.js`, `manifest.json` and
`styles.css` from the [published release](https://github.com/SeeTForest/seetheforest-obsidian-plugin/releases/latest).
Place all three in `.obsidian/plugins/seetheforest-atlas/` inside your Vault, then
enable **See the Forest Atlas** in Community plugins. Close the Vault or disable
the plugin before upgrading, and preserve `data.json`. GitHub's source-code ZIP
is not an installation package. This README does not assert community approval.

## License and privacy

The original Obsidian integration is [MIT-licensed](LICENSE). **Atlas is a
proprietary, closed-source dependency**, not covered by the integration's MIT
license. The combined `main.js` is not wholly MIT. Read the
[license scope](LICENSE-SCOPE.txt) and [Atlas permission](ATLAS-RUNTIME-PERMISSION.txt).
Atlas, Worker, Wasm, styles and license notices are bundled for offline operation.
While a graph is open, the plugin lists files in the current vault, including
attachments, and uses Obsidian's metadata and link index. A search, exclusion
or color rule that matches note content can read Markdown bodies into memory.
Filters control what appears on the graph. They do not restrict indexing.
The plugin stores settings and a local path-to-ID mapping. It never uploads notes.
The two copy buttons write the preview PNG or the public demo URL only when
clicked. The plugin does not read the clipboard. Saving a file needs no clipboard access.

By default, one large global layout can be reused across restarts. The local
vault-specific cache holds numeric layout data, flags and checksums (up to
512 KiB of ASCII payload), without titles, paths, note IDs or bodies. Turn off
重启后复用全局星图布局 in settings to clear it and keep layouts in memory only.

## Building and reviewing

Use Node.js 24 and system `tar`. The repository includes only the fixed signed
Atlas **compiled package**, its signature and public key, plus public API types
inside the package; it does not include Atlas implementation source or source
maps. These inputs may be used to build and review this plugin under the limited
permission above. No GitHub token or private repository access is needed for
dependency installation. Build-time npm access is separate from offline runtime.

```sh
npm run verify:review-inputs
npm ci --ignore-scripts
npm run typecheck
npm test
npm run build
npm run verify:package
```

For isolated validation use `node scripts/ci.mjs full` (or `source` for the
public-dependencies-only checks). See [local CI instructions](docs/ci.md).
Signature verification remains mandatory. Do not treat a successful build as
visual acceptance or official community approval. Report reproducible problems
through [GitHub Issues](https://github.com/SeeTForest/seetheforest-obsidian-plugin/issues)
without attaching private notes, credentials or session cookies.
