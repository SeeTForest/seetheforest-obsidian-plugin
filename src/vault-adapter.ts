import { t } from "./i18n";
import { getAllTags, type App } from "obsidian";
import type { Snapshot, VaultEntry } from "./graph";

export type EntryCache = Map<
  string,
  {
    mtime: number;
    size: number;
    entry: VaultEntry;
  }
>;

/** MetadataCache owns link resolution. Never persist snapshot/body data. */
export async function readSnapshot(
  app: App,
  includeText: boolean,
  cancelled: () => boolean,
  previous: EntryCache = new Map(),
): Promise<Snapshot> {
  if (cancelled()) throw new Error("snapshot-cancelled");
  const files = app.vault.getFiles();
  const entries: VaultEntry[] = [];
  const next: EntryCache = new Map();
  let slice = performance.now();
  for (let offset = 0; offset < files.length; offset += 32) {
    if (cancelled()) throw new Error("snapshot-cancelled");
    const batch = await Promise.all(
      files.slice(offset, offset + 32).map(async (file) => {
        const { path, stat } = file;
        const old = previous.get(path);
        const markdown = file.extension.toLowerCase() === "md";
        let entry: VaultEntry;
        if (old && stat && old.mtime === stat.mtime && old.size === stat.size) {
          entry = old.entry;
        } else {
          const cache = app.metadataCache.getFileCache(file);
          if (markdown && !cache)
            throw new Error(
              t("Waiting for Obsidian to index your notes. Atlas will retry automatically."),
            );
          entry = {
            path,
            title: file.basename,
            markdown,
            tags: cache ? (getAllTags(cache) ?? []) : [],
            properties: cache?.frontmatter ?? {},
          };
        }
        if (markdown && includeText && entry.text === undefined)
          entry = { ...entry, text: await app.vault.cachedRead(file) };
        if (!includeText && entry.text !== undefined) {
          entry = { ...entry };
          delete entry.text;
        }
        if (stat) next.set(path, { mtime: stat.mtime, size: stat.size, entry });
        return entry;
      }),
    );
    entries.push(...batch);
    if (performance.now() - slice >= 8) {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      slice = performance.now();
    }
  }
  if (cancelled()) throw new Error("snapshot-cancelled");
  const snapshot = {
    files: entries,
    resolved: structuredClone(app.metadataCache.resolvedLinks),
    unresolved: structuredClone(app.metadataCache.unresolvedLinks),
  };
  // Publish atomically, dropping deleted paths and unneeded text.
  previous.clear();
  for (const [key, value] of next) previous.set(key, value);
  return snapshot;
}
