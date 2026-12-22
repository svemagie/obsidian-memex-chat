import { App, TFile, requestUrl } from "obsidian";
import type { SearchResult } from "./VaultSearch";

const DAEMON = "http://127.0.0.1:47811";
const REQUEST_TIMEOUT_MS = 20_000;
const READY_WAIT_MS = 120_000;

type NoteHit = { filePath: string; score: number };

/**
 * Semantic search through the MemexRagIndexer daemon (one vector index for
 * the whole vault, built outside Obsidian at low priority). This plugin no
 * longer embeds anything itself:
 *   POST /notes   { query, topK }    → notes ranked by their best chunk (cosine)
 *   POST /similar { filePath, topK } → notes similar to one note, from stored vectors only
 * When the daemon is unreachable, searches return [] and the plugin falls back
 * to TF-IDF (HybridSearch is only created once buildIndex() succeeded).
 */
export class EmbedSearch {
  private app: App;
  excludeFolders: string[] = []; // vault folder prefixes to skip
  contextProperties: string[] = []; // frontmatter keys whose links get a score boost
  private indexed = false;
  private building: Promise<void> | null = null;
  /** Called after a background reconnect, so views waiting for the index can refresh. */
  onReady?: () => void;
  /** Kept for the callers; the daemon reports no per-note progress. */
  onProgress?: (done: number, total: number, speed: number) => void;
  onModelStatus?: (status: string) => void;

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  constructor(app: App, _modelId?: string) {
    this.app = app;
  }

  isIndexed(): boolean { return this.indexed; }

  /** Folder prefixes, NFC like the daemon paths, without trailing slash. */
  private get excludes(): string[] {
    return this.excludeFolders.filter(Boolean).map((ex) => ex.normalize("NFC").replace(/\/+$/, ""));
  }

  /** requestUrl cannot be aborted; the race only stops waiting, and the timer is always cleared. */
  private async request(url: string, init: { method?: string; body?: object }, ms: number) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("MemexRagIndexer antwortet nicht")), ms);
    });
    try {
      return await Promise.race([
        requestUrl({
          url,
          method: init.method ?? "GET",
          contentType: init.body ? "application/json" : undefined,
          body: init.body ? JSON.stringify(init.body) : undefined,
          throw: false,
        }),
        timeout,
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async post<T>(path: string, body: object): Promise<{ status: number; json: T | null }> {
    let res;
    try {
      res = await this.request(DAEMON + path, { method: "POST", body }, REQUEST_TIMEOUT_MS);
    } catch (e) {
      this.lost(); // unreachable or hanging
      throw e;
    }
    if (res.status === 503) this.lost(); // the daemon restarted and is loading its index
    let json: T | null = null;
    try { json = res.json as T; } catch { json = null; }
    return { status: res.status, json };
  }

  /** The daemon went away: report not-indexed (callers show "Index wird aufgebaut") and reconnect in the background. */
  private lost(): void {
    if (!this.indexed) return;
    this.indexed = false;
    this.buildIndex()
      .then(() => this.onReady?.())
      .catch((e) => console.warn("[Memex] MemexRagIndexer weiter nicht bereit:", e));
  }

  private async health(): Promise<{ ready: boolean; files: number } | null> {
    try {
      const res = await this.request(DAEMON + "/health", {}, 5000);
      if (res.status !== 200) return null;
      return res.json as { ready: boolean; files: number };
    } catch {
      return null;
    }
  }

  /** Waits until the daemon is reachable and its index is loaded. Throws if it never is. */
  buildIndex(): Promise<void> {
    // one wait at a time; every caller gets the same outcome
    if (!this.building) this.building = this.waitReady().finally(() => { this.building = null; });
    return this.building;
  }

  private async waitReady(): Promise<void> {
    {
      const start = Date.now();
      for (;;) {
        const h = await this.health();
        if (h?.ready) {
          this.indexed = true;
          this.onModelStatus?.(`MemexRagIndexer bereit (${h.files} Notizen)`);
          this.onProgress?.(h.files, h.files, 0);
          return;
        }
        if (Date.now() - start > READY_WAIT_MS) {
          throw new Error(h ? "MemexRagIndexer lädt noch seinen Index" : "MemexRagIndexer nicht erreichbar");
        }
        this.onModelStatus?.(h ? "Warte auf MemexRagIndexer (Index lädt)…" : "Warte auf MemexRagIndexer…");
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  }

  /** The daemon watches the vault itself; nothing to do here. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  reembedFile(_file: TFile): void {}

  /** Daemon paths are NFC; the vault may hold the same name in NFD. */
  private toFile(path: string): TFile | null {
    for (const p of [path, path.normalize("NFD")]) {
      const f = this.app.vault.getAbstractFileByPath(p);
      if (f instanceof TFile) return f;
    }
    return null;
  }

  /** Find notes similar to a given file, from the daemon's stored vectors (no embedding). */
  async searchSimilarToFile(file: TFile, topK = 10): Promise<SearchResult[]> {
    if (!this.indexed) return [];
    let hits: NoteHit[];
    try {
      const { status, json } = await this.post<{ results: NoteHit[] }>("/similar", {
        filePath: file.path.normalize("NFC"), topK: topK * 4, exclude: this.excludes,
      });
      if (status !== 200 || !json) return []; // 404: not indexed yet, the daemon picks it up shortly
      hits = json.results;
    } catch (e) {
      console.warn("[Memex] Ähnliche Notizen nicht verfügbar:", e);
      return [];
    }

    // Collect paths explicitly linked via contextProperty frontmatter fields
    const linkedPaths = new Set<string>();
    if (this.contextProperties.length > 0) {
      const meta = this.app.metadataCache.getFileCache(file);
      const links = meta?.frontmatterLinks ?? [];
      for (const link of links) {
        if (this.contextProperties.includes(link.key.split(".")[0])) {
          const resolved = this.app.metadataCache.getFirstLinkpathDest(link.link, file.path);
          if (resolved) linkedPaths.add(resolved.path);
        }
      }
    }

    // Collect tags of the current file
    const fileMeta = this.app.metadataCache.getFileCache(file);
    const fileTags = new Set<string>((fileMeta?.tags ?? []).map((t) => t.tag.toLowerCase()));

    const scored: Array<{ file: TFile; score: number }> = [];
    for (const h of hits) {
      const f = this.toFile(h.filePath);
      if (!f || f.path === file.path) continue;
      let s = h.score;
      if (s < 0.15) continue; // broader pre-filter to allow boosted notes through

      if (linkedPaths.has(f.path)) s = Math.min(1.0, s + 0.15);

      if (fileTags.size > 0) {
        const otherTags = (this.app.metadataCache.getFileCache(f)?.tags ?? []).map((t) => t.tag.toLowerCase());
        let sharedTags = 0;
        for (const tag of otherTags) {
          if (fileTags.has(tag)) sharedTags++;
          if (sharedTags >= 3) break;
        }
        if (sharedTags > 0) s = Math.min(1.0, s + sharedTags * 0.05);
      }
      scored.push({ file: f, score: s });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, topK).map(({ file: f, score }) => ({
      file: f, score, excerpt: "", title: f.basename, linked: linkedPaths.has(f.path),
    }));
  }

  async search(query: string, topK = 8): Promise<SearchResult[]> {
    if (!this.indexed) return [];
    try {
      const { status, json } = await this.post<{ results: NoteHit[] }>("/notes", { query, topK: topK * 2, exclude: this.excludes });
      if (status !== 200 || !json) return [];
      const out: SearchResult[] = [];
      for (const h of json.results) {
        if (h.score <= 0.2) continue;
        const f = this.toFile(h.filePath);
        if (f) out.push({ file: f, score: h.score, excerpt: "", title: f.basename });
        if (out.length >= topK) break;
      }
      return out;
    } catch (e) {
      console.warn("[Memex] Semantische Suche nicht verfügbar:", e);
      return [];
    }
  }
}
