import { debounce, Platform, TFile, type Events } from "obsidian";
import type UiShelfPlugin from "../main";
import { canCapture, captureSite } from "./capture";
import { needsShots, readSite, saveShots, sitesRoot } from "./notes";

/** workspace 事件：网站收藏或截图状态变了，画廊据此刷新 */
export const SITES_CHANGED = "ui-shelf:sites-changed";

/** 截图失败的记录（存在 data.json，不写进笔记） */
export interface ShotFailure {
  url: string;
  error: string;
  at: number;
  tries: number;
}

export type ShotStatus = { state: "running" | "queued" | "unsupported" | "off" } | { state: "failed"; error: string } | null;

const RETRY_AFTER = 24 * 3600 * 1000;
const MAX_TRIES = 3;

/**
 * 给缺截图的网站笔记补图：一次只开一个网页，失败的隔一天自动再试，最多 3 次，
 * 也可以在画廊里手动重试。只在电脑上跑，手机上收藏的等电脑打开时补。
 */
export class ShotQueue {
  private current = "";
  private pending: string[] = [];
  private stopped = false;
  /** 当前截图用：插件停用时中断，马上关掉隐藏的网页 */
  private abort: AbortController | null = null;
  private readonly notify: () => void;
  private readonly collectSoon: () => void;

  constructor(private plugin: UiShelfPlugin) {
    this.notify = debounce(() => this.changed(), 250, true);
    // Web Clipper 写笔记、iCloud 同步都会连着触发好几次：停下来几秒再开始截图
    this.collectSoon = debounce(() => this.collect(), 3000, true);
  }

  /** 网站笔记变了：画廊马上刷新，稍后看有没有要补的截图 */
  scan(): void {
    this.notify();
    this.collectSoon();
  }

  stop(): void {
    this.stopped = true;
    this.pending = [];
    this.abort?.abort();
  }

  status(file: TFile): ShotStatus {
    if (file.path === this.current) return { state: "running" };
    if (this.pending.includes(file.path)) return { state: "queued" };
    if (!needsShots(this.plugin.app, file)) return null;
    if (!canCapture()) return { state: "unsupported" };
    const f = this.failure(file);
    if (f) return { state: "failed", error: f.error };
    return this.plugin.data.autoShots ? null : { state: "off" };
  }

  /** 窗口重新露出来：接着截 */
  resume(): void {
    if (!document.hidden && this.pending.length) void this.run();
    this.scan();
  }

  /** 手动截图 / 重试 */
  request(file: TFile): void {
    if (this.stopped || !canCapture() || file.path === this.current || this.pending.includes(file.path) || !needsShots(this.plugin.app, file)) return;
    this.pending.push(file.path);
    this.changed();
    void this.run();
  }

  private failure(file: TFile): ShotFailure | null {
    const f = this.plugin.data.siteFailures[file.path];
    return f && f.url === readSite(this.plugin.app, file)?.url ? f : null;
  }

  private changed(): void {
    (this.plugin.app.workspace as Events).trigger(SITES_CHANGED);
  }

  private collect(): void {
    if (this.stopped) return;
    if (!this.plugin.data.autoShots || !canCapture()) return;
    const root = `${sitesRoot(this.plugin.data.sitesFolder)}/`;
    for (const file of this.plugin.app.vault.getMarkdownFiles()) {
      if (!file.path.startsWith(root) || file.path === this.current || this.pending.includes(file.path) || !needsShots(this.plugin.app, file)) continue;
      const f = this.failure(file);
      if (f && (f.tries >= MAX_TRIES || Date.now() - f.at < RETRY_AFTER)) continue;
      this.pending.push(file.path);
    }
    if (this.pending.length) {
      this.changed();
      void this.run();
    }
  }

  private async run(): Promise<void> {
    if (this.current || !Platform.isDesktopApp) return;
    // 窗口最小化或被完全挡住时网页不画、截不了：留在队列里，窗口露出来时 main 会再叫一次
    while (!this.stopped && !document.hidden) {
      const path = this.pending.shift();
      if (!path) break;
      const file = this.plugin.app.vault.getAbstractFileByPath(path);
      const site = file instanceof TFile && needsShots(this.plugin.app, file) ? readSite(this.plugin.app, file) : null;
      // 断网时不算失败，留到下次扫描
      if (!(file instanceof TFile) || !site || !navigator.onLine) continue;
      this.current = path;
      this.abort = new AbortController();
      this.changed();
      const { data, app } = this.plugin;
      try {
        const r = await captureSite(site.url, this.abort.signal);
        if (this.stopped) return;
        await saveShots(app, data.sitesFolder, file, r.shots, r.title, window.moment().format("YYYY-MM-DD"));
        delete data.siteFailures[path];
        delete data.siteFailures[file.path];
      } catch (e) {
        if (this.stopped) return;
        // 截到一半窗口被挡住了：不算失败，放回队列
        if (document.hidden) {
          this.pending.unshift(path);
          continue;
        }
        console.error("[ui-shelf] screenshot", site.url, e);
        const tries = (this.failure(file)?.tries ?? 0) + 1;
        data.siteFailures[file.path] = { url: site.url, error: (e as Error).message || String(e), at: Date.now(), tries };
      } finally {
        this.current = "";
        this.abort = null;
      }
      await this.plugin.save();
      this.changed();
    }
  }
}
