import { Menu, Notice, TFile, type App } from "obsidian";
import { VOCABULARY, tagOf } from "../core/tags";
import { locale, t } from "../i18n";
import { icon } from "../icon";
import type UiShelfPlugin from "../main";
import { AddSiteModal } from "../sites/add-modal";
import { addImage, listSites, type Site } from "../sites/notes";

const DEFS = new Map(VOCABULARY.map((d) => [tagOf(d), d]));
const IMAGE_EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif" };

const tagLabel = (tag: string): string => {
  const d = DEFS.get(tag);
  return d ? (locale() === "zh" ? d.zh : d.en) : tag.replace(/^ui\/[^/]+\//, "");
};

/** 画廊视图借给网站页用的东西：筛选状态、侧栏的筛选列表、右侧抽屉的框架 */
export interface SitesHost {
  app: App;
  plugin: UiShelfPlugin;
  query(): string;
  tag(): string;
  setTag(tag: string): void;
  facet(parent: HTMLElement, heading: string, rows: { id: string; label: string; n: number }[], active: string, total: number, pick: (id: string) => void): void;
  /** 打开（或换内容）右侧抽屉，返回放内容的容器 */
  drawer(index: number, total: number, note: string): HTMLElement;
  open(path: string): void;
  /** 清掉筛选再打开（刚收藏的网站） */
  reveal(path: string): void;
}

/** 画廊的「网站」页：封面是存下来的截图，网站改版或下线了也还能看 */
export class SitesPane {
  private all: Site[] = [];
  filtered: Site[] = [];

  constructor(private host: SitesHost) {}

  searchHint(): string {
    return t("sites.search");
  }

  dispose(): void {
    /* 网站卡片是静态图片，没有要清理的 */
  }

  load(): void {
    this.all = listSites(this.host.app, this.host.plugin.data.sitesFolder, this.all);
    this.filtered = this.all.filter((s) => this.matches(s, true));
  }

  private matches(s: Site, withTag: boolean): boolean {
    const tag = this.host.tag();
    if (withTag && tag && !s.tags.includes(tag)) return false;
    const words = this.host.query().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    const hay = [s.title, s.url, s.like, ...s.tags, ...s.tags.map((x) => { const d = DEFS.get(x); return d ? [d.en, d.zh, ...(d.zhSynonyms ?? [])].join(" ") : ""; })].join(" ").toLowerCase();
    return words.every((w) => hay.includes(w));
  }

  renderSide(el: HTMLElement): void {
    const pool = this.all.filter((s) => this.matches(s, false));
    const group = (heading: string, test: (tag: string) => boolean) => {
      const tags = [...new Set(this.all.flatMap((s) => s.tags))].filter(test);
      if (!tags.length) return;
      const rows = tags.map((id) => ({ id, label: tagLabel(id), n: pool.filter((s) => s.tags.includes(id)).length })).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
      this.host.facet(el, heading, rows, this.host.tag(), pool.length, (id) => this.host.setTag(id));
    };
    group(t("sites.pages"), (x) => x.startsWith("ui/page/"));
    group(t("sites.styles"), (x) => x.startsWith("ui/style/"));
    group(t("sites.motion"), (x) => x.startsWith("ui/motion/"));
    group(t("sites.tags"), (x) => !/^ui\/(page|style|motion)\//.test(x));
  }

  add(): void {
    new AddSiteModal(this.host.app, this.host.plugin, (file) => {
      this.host.plugin.shots.scan();
      this.host.reveal(file.path);
    }).open();
  }

  renderList(listEl: HTMLElement, peek: string): void {
    const head = listEl.createDiv({ cls: "usg-list-head" });
    head.createDiv({ cls: "usg-count", text: t("sites.count", { n: this.filtered.length }) });
    const chips = head.createDiv({ cls: "usg-chips" });
    const tag = this.host.tag();
    if (tag) {
      const c = chips.createEl("button", { cls: "usg-chip" });
      c.createSpan({ text: tagLabel(tag) });
      icon(c.createSpan({ cls: "usg-chip-x" }), "x");
      c.addEventListener("click", () => this.host.setTag(""));
    }
    const add = head.createEl("button", { cls: "usg-add" });
    icon(add.createSpan(), "plus");
    add.createSpan({ text: t("sites.add") });
    add.addEventListener("click", () => this.add());

    if (!this.filtered.length) {
      listEl.createDiv({ cls: "usg-empty", text: this.all.length ? t("sites.noMatch") : t("sites.empty") });
      return;
    }
    const grid = listEl.createDiv({ cls: "usg-grid" });
    this.filtered.forEach((s) => {
      const tile = grid.createEl("article", { cls: "usg-tile usg-site", attr: { "data-key": s.path } });
      tile.toggleClass("is-peek", s.path === peek);
      const well = tile.createDiv({ cls: "usg-well usg-shot" });
      this.cover(well, s);
      const body = tile.createDiv({ cls: "usg-site-body" });
      const line = body.createDiv({ cls: "usg-tile-line" });
      line.createSpan({ cls: "usg-tile-title", text: s.title });
      line.createSpan({ cls: "usg-num", text: s.host });
      if (s.like) body.createDiv({ cls: "usg-desc", text: s.like });
      const tags = s.tags.filter((x) => DEFS.has(x)).slice(0, 3);
      if (tags.length) body.createDiv({ cls: "usg-tile-types", text: tags.map(tagLabel).join(" · ") });
      tile.addEventListener("click", () => this.host.open(s.path));
    });
  }

  private file(s: Site): TFile | null {
    const f = this.host.app.vault.getAbstractFileByPath(s.path);
    return f instanceof TFile ? f : null;
  }

  /** 封面；没有图时显示现在的截图状态 */
  private cover(parent: HTMLElement, s: Site): void {
    const img = s.cover ?? s.shots[0];
    const src = img ? this.host.app.vault.getResourcePath(img) : s.coverUrl;
    if (src) {
      parent.createEl("img", { attr: { src, alt: s.title, loading: "lazy", referrerpolicy: "no-referrer" } });
      return;
    }
    this.statusBox(parent, s);
  }

  private statusBox(parent: HTMLElement, s: Site): void {
    const file = this.file(s);
    if (!file) return;
    const st = this.host.plugin.shots.status(file);
    const box = parent.createDiv({ cls: "usg-shot-status" });
    const text =
      st?.state === "running" ? t("sites.running")
      : st?.state === "failed" ? t("sites.failed", { error: st.error })
      : st?.state === "unsupported" ? t("sites.onDesktop")
      : st?.state === "off" ? t("sites.noShot")
      : t("sites.queued");
    if (st?.state === "running") icon(box.createSpan({ cls: "usg-spin" }), "loader");
    box.createDiv({ text });
    if (st?.state === "failed" || st?.state === "off") {
      const b = box.createEl("button", { cls: "usg-ghost", text: st.state === "failed" ? t("sites.retry") : t("sites.capture") });
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        this.host.plugin.shots.request(file);
      });
    }
  }

  /** 抽屉里正显示的内容的指纹 */
  private shown = "";

  private print(path: string): string {
    const i = this.filtered.findIndex((x) => x.path === path);
    const s = this.filtered[i];
    const file = s && this.file(s);
    if (!s || !file) return "";
    return JSON.stringify([i, this.filtered.length, s.path, s.title, s.url, s.like, s.tags, s.coverUrl, s.cover?.path, s.shots.map((x) => x.path), this.host.plugin.shots.status(file)]);
  }

  peekChanged(path: string): boolean {
    return this.print(path) !== this.shown;
  }

  renderPeek(path: string): void {
    const i = this.filtered.findIndex((x) => x.path === path);
    const s = this.filtered[i];
    if (!s) return;
    this.shown = this.print(path);
    const body = this.host.drawer(i, this.filtered.length, s.path);
    const head = body.createDiv({ cls: "usg-drawer-head" });
    head.createDiv({ cls: "usg-drawer-title", text: s.title });
    head.createEl("a", { cls: "usg-site-url", text: s.url, href: s.url, attr: { target: "_blank", rel: "noopener" } });
    if (s.like) head.createDiv({ cls: "usg-site-like", text: s.like });
    if (s.tags.length) {
      const meta = head.createDiv({ cls: "usg-head-meta" });
      for (const x of s.tags) meta.createSpan({ cls: "usg-pill", text: tagLabel(x) });
    }

    const imgs = [...new Set([s.cover, ...s.shots].filter((x): x is TFile => !!x))];
    const bar = body.createDiv({ cls: "usg-shot-bar" });
    const stage = body.createDiv({ cls: "usg-shot-stage" });
    const show = (f: TFile, btn?: HTMLElement) => {
      bar.querySelectorAll(".usg-layout-btn").forEach((x) => x.toggleClass("is-active", x === btn));
      stage.empty();
      stage.toggleClass("is-mobile", kindOf(f) === "mobile");
      stage.createEl("img", { attr: { src: this.host.app.vault.getResourcePath(f), alt: s.title } });
    };
    if (imgs.length > 1) {
      const seg = bar.createDiv({ cls: "usg-layout" });
      imgs.forEach((f, n) => {
        const b = seg.createEl("button", { cls: "usg-layout-btn", text: kindLabel(f, n) });
        b.addEventListener("click", () => show(f, b));
        if (n === 0) show(f, b);
      });
    } else if (imgs.length) show(imgs[0]);
    else if (s.coverUrl) this.cover(stage, s);
    else this.statusBox(stage, s);

    const more = bar.createEl("button", { cls: "usg-ghost usg-add-img" });
    icon(more.createSpan(), "image-plus");
    more.createSpan({ text: t("sites.addImage") });
    more.addEventListener("click", (e) => {
      const menu = new Menu();
      menu.addItem((m) => m.setTitle(t("sites.fromClipboard")).setIcon("lucide-clipboard").onClick(() => void this.fromClipboard(s.path)));
      menu.addItem((m) => m.setTitle(t("sites.fromFile")).setIcon("lucide-folder-open").onClick(() => this.fromFile(s.path)));
      menu.showAtMouseEvent(e);
    });
  }

  private async fromClipboard(path: string): Promise<void> {
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((x) => IMAGE_EXT[x]);
        if (type) {
          await this.save(path, await item.getType(type));
          return;
        }
      }
      new Notice(t("sites.noImage"));
    } catch (e) {
      new Notice(`${t("sites.noImage")} (${(e as Error).message})`);
    }
  }

  private fromFile(path: string): void {
    const input = createEl("input", { type: "file", attr: { accept: Object.keys(IMAGE_EXT).join(",") } });
    input.addEventListener("change", () => {
      const f = input.files?.[0];
      if (f) void this.save(path, f);
    });
    input.click();
  }

  /** 抽屉开着时直接 ⌘V。有图就处理并返回 true */
  paste(e: ClipboardEvent, path: string): boolean {
    const img = Array.from(e.clipboardData?.files ?? []).find((f) => IMAGE_EXT[f.type]);
    if (!img) return false;
    void this.save(path, img);
    return true;
  }

  private async save(path: string, blob: Blob): Promise<void> {
    const file = this.host.app.vault.getAbstractFileByPath(path);
    const ext = IMAGE_EXT[blob.type];
    if (!(file instanceof TFile) || !ext) {
      new Notice(t("sites.noImage"));
      return;
    }
    try {
      await addImage(this.host.app, this.host.plugin.data.sitesFolder, file, ext, await blob.arrayBuffer());
      new Notice(t("sites.imageAdded"));
    } catch (e) {
      new Notice((e as Error).message);
    }
    // 笔记的缓存要过一会儿才更新，更新后 ShotQueue.scan 会通知画廊重画
  }
}

type Kind = "desktop" | "full" | "mobile" | "own" | "";
const kindOf = (f: TFile): Kind => (/-(desktop|full|mobile|own)(?:-\d+)?$/.exec(f.basename)?.[1] ?? "") as Kind;
function kindLabel(f: TFile, n: number): string {
  const k = kindOf(f);
  if (k === "desktop") return t("sites.kindDesktop");
  if (k === "full") return t("sites.kindFull");
  if (k === "mobile") return t("sites.kindMobile");
  return t("sites.kindImage", { n: n + 1 });
}
