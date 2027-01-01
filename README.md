# See the Forest Atlas for Obsidian

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/SeeTForest/seetheforest-obsidian-plugin/main/docs/brand/lockup.png">
  <img src="https://raw.githubusercontent.com/SeeTForest/seetheforest-obsidian-plugin/main/docs/brand/on-light/lockup.svg" width="300" alt="Atlas · See the Forest">
</picture>

Explore your notes as an interactive knowledge constellation, directly inside
Obsidian. See the Forest Atlas uses your Vault's real links to help you discover
connections, inspect a note, and return to its original content without losing
your place in the graph.

Try the [author’s graph](https://perrinyong.com) to see how the same Atlas
engine connects published writing. Your own graph runs locally in Obsidian.

**Perrin Yong** · [Blog](https://perrinyong.com) · [GitHub](https://github.com/PerrinYong) · [perrinyong@163.com](mailto:perrinyong@163.com)

[Simplified Chinese guide](https://github.com/SeeTForest/seetheforest-obsidian-plugin/blob/main/README.zh-CN.md)

## Make a personal knowledge card

![A portrait of Perrin Yong alongside five topics from his public notes](./docs/images/social-card-en.png)

1. In exploration mode, select **Share graph → Profile card**.
2. Select **Add photo** and choose a local PNG, JPEG or WebP file up to 10 MB.
   Drag to reposition the photo and use the slider to zoom.
3. Fill in **Display name**, **Interests** (up to three, separated by commas)
   and optionally **Contact**. Choose **Landscape** or **Portrait**.
4. Open **Review titles** to edit or hide up to five prominent note titles.
   Clear **Show key note titles** to hide them all. Links start hidden on cards.
5. **Show Atlas credit** adds the logo, plugin name and where to find it in
   Obsidian. Clear it for a card with just your own details and graph.
6. Check the preview, then select **Copy image** or **Save PNG**.

![Profile card editor with photo controls, editable titles and a preview of the author's public graph](./docs/images/profile-editor-en.png)

The example uses the author's public vault with shortened English labels.
Edits affect the image only. The plugin keeps the photo and card fields in memory
until you close the dialog and never uploads them.

## Play with your notes

![Black Hole draws in stars on the left, while the spiky ball pops them on the right](./docs/images/atlas-play-en.gif)

*Two separate games recorded in the [web demo](https://perrinyong.com).
In Obsidian, choose a game in the upper left and play with your own notes.*

## Features

- The graph opens in exploration mode with a clear field of stars. Hover or
  select a star to reveal its links. Choose **None**, **Backbone** or **All** under **Links**.
  Open **Filters & notes** to filter the graph, toggle **Show titles** or browse the **Note list**.
- Switch **Graph theme** directly from the top toolbar or in plugin settings without recalculating the layout.
  Choose **Follow light/dark** (uses **Obsidian** in dark mode and **Mist paper** in light mode),
  **Match Obsidian theme** to blend with your active community theme colors and accent,
  five dark constellations (**Obsidian**, **Deep sky**, **Pine ink**, **Warm ember**, **Pitch night**),
  or four light papers (**Mist paper**, **Xuan paper**, **Titanium light**, **Parchment**).
  Exported graph snapshots, profile cards and game clips automatically match the active theme.
- Use the network icon in the left ribbon or run **Open global graph** from the command palette.
- Run **Open local graph** to explore a note. Adjust **Link depth** and **Link direction** in the sidebar.
- Search and filter notes. Manage exclusions and color groups in plugin settings.
- Select a star to preview its note without switching tabs. Choose **Open note** to read it in Obsidian.
- Use independent graph panels and a keyboard-accessible note list.
- Toggle graph titles and region names per panel to see the network without text
  labels. Hover previews, the reading card and the note list remain available.
- Start **Black Hole** in the top left. Hover near small stars
  to absorb them. As the hole gains mass it can draw in larger stars.
  Recent titles appear at the bottom of the graph.
- Switch to **Urchin** and sweep across stars. Each hit uses energy.
  Your capacity grows with successful hits. When the spikes retract, pause
  for a half charge. Pop stars from three different groups to complete a chord.
- Games try to start sound automatically. If prompted, select **Enable sound** to retry
  or **Play muted** to play silently. Muting lasts for the current panel.
  Choose one of the three sound styles.
  Select your first star or a note from **Round notes** to preview it before reading.
  Select **Restore stars** to play again, or **Explore** to return to your graph. You can also press Esc.
  Each round belongs to one panel. Your files and links stay intact.
- Reopen a large, unchanged global graph after restarting. The first layout
  can take tens of seconds. The loading panel explains the current step.
  Run **Clear graph cache** from the command palette or select **Reload** in the graph toolbar.
- Your graph runs on your device without telemetry, note uploads, runtime
  downloads or a remote rendering service. No account or subscription is required.

## Save a constellation or a game clip

In exploration mode, choose **Share graph** at the bottom right to preview,
copy or save a PNG of the current graph. Toggle **Show links** to include or
hide links in the image without changing your graph. Optionally add a title, signature,
date and counts. The date marks the snapshot. Counts reflect the current filters.

In either game, choose **Record 8s** and play for eight seconds with the window
visible. Leave sound on to include game audio. Preview the
clip and select **Save clip**. The format is MP4 or WebM, depending on the desktop runtime.

Plain graph images and game clips omit note labels, paths and panels.
Social cards can include note titles and your photo. Check the preview for
graph structure, colors and any personal information before sharing.
The plugin does not record your desktop or microphone. **Copy demo link**
copies a link to the author's public demo. Your graph stays local.

## Requirements and installation

This release targets **desktop Obsidian 1.11.7 or later**. Mobile is not yet
supported. The plugin opens in English by default. To switch to Simplified Chinese,
open **Settings → See the Forest Atlas → Plugin language**, select the language,
then disable and re-enable the plugin. Your note titles and folder names stay in their original language.

Plugin **2.3.0** bundles signed **Atlas 1.4.0 / Network API v2**.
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
**Reuse global layout after restart** in settings to clear it and keep layouts in memory only.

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
