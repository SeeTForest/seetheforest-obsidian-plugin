# See the Forest Atlas for Obsidian

Explore your notes as an interactive knowledge constellation, directly inside
Obsidian. See the Forest Atlas uses your Vault's real links to help you discover
connections, inspect a note, and return to its original content without losing
your place in the graph.

Try the [author’s graph](https://www.pystone.net) to see how the same Atlas
engine connects published writing. Your own graph runs locally in Obsidian.

**Perrin Yong** · [Blog](https://www.pystone.net) · [GitHub](https://github.com/PerrinYong) · [perrinyong@163.com](mailto:perrinyong@163.com)

[中文使用与工程说明](https://github.com/SeeTForest/seetheforest-obsidian-plugin/blob/main/README.zh-CN.md)

## Features

- Open the global Atlas from the left ribbon's network icon, or use the command
  palette. Keyboard shortcuts are optional.
- Explore a local graph around a note, with depth and link-direction controls.
- Search and filter notes; manage exclusions and color groups in plugin settings.
- Select a node to inspect its details. Use the reading action to open the note
  in Obsidian; selecting a node does not immediately switch tabs.
- Use independent graph panels and a keyboard-accessible note list.
- Toggle graph titles and region names per panel to see the network without text
  labels; hover previews, the reading card and the note list remain available.
- Try **Black Hole** (黑洞吸星) or **Bubble Pop** (戳泡泡) in the top left.
  Move the pointer across stars, then choose your first discovery to inspect it.
  Pop stars in three different groups to complete a chord. Sound is opt-in.
  Restore stars with 恢复星星, or press Esc to return to exploration.
  Games affect only the current panel. Your files and links stay intact.
- Reopen an unchanged graph faster with two in-memory layouts. Search reads
  bodies only when needed. Use the clear-cache command (清除星图内存缓存)
  to release reusable data or 重新读取 to rebuild from Obsidian.
- Keep your data local: no telemetry, note uploads, account, subscription,
  runtime downloads, or remote rendering service.

## Requirements and installation

This release targets **desktop Obsidian 1.11.7 or later**. Mobile is not yet
supported. Some controls currently use Chinese labels. The plugin complements
the native Graph view; it does not implement every advanced native Graph option.

Plugin **0.2.1** bundles signed **Atlas 1.2.0 / Network API v2**.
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
The plugin stores settings and stable note identifiers; it does not upload notes.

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
