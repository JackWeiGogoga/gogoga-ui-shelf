import { Menu, Notice, Platform, TFile } from "obsidian";
import { t } from "../i18n";
import { icon } from "../icon";
import { AddFontModal } from "../fonts/add-modal";
import { FontLoader } from "../fonts/loader";
import { addUse, listFonts, removeUse, saveSiteShots, setCover, type Font, type FontUse } from "../fonts/notes";
import { AddUseModal } from "../fonts/use-modal";
import { readSite, sitesRoot } from "../sites/notes";
import { hostOf } from "../sites/url";
import { canCapture, captureSite } from "../sites/capture";
import { installedOnly, snippet, type Category } from "../fonts/sources";
import { drawSpecimen, sampleFor } from "../fonts/specimen";
import { codeText, renderCodeSample } from "./code-sample";
import type { SitesHost } from "./sites";

const IMAGE_EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif" };

export interface FontsHost extends SitesHost {
  /** 全局样例文字（空 = 每个字体用默认样例）和字号 */
  sample(): { text: string; size: number };
  setSample(patch: { text?: string; size?: number }): void;
}

const CATEGORY_KEY: Record<Exclude<Category, "">, string> = { sans: "fonts.catSans", serif: "fonts.catSerif", mono: "fonts.catMono", display: "fonts.catDisplay", handwriting: "fonts.catHand" };
const SCRIPT_KEY: Record<string, string> = { zh: "fonts.scriptZh", "zh-Hant": "fonts.scriptZhHant", en: "fonts.scriptEn", ja: "fonts.scriptJa", ko: "fonts.scriptKo" };
const catLabel = (c: Category): string => (c ? t(CATEGORY_KEY[c] as "fonts.catSans") : "");
const scriptLabel = (s: string): string => (SCRIPT_KEY[s] ? t(SCRIPT_KEY[s] as "fonts.scriptZh") : s);
/** 只显示常用的几种文字（俄文、越南文等不列出来，免得一串代码） */
const shownScripts = (f: Font): string[] => f.scripts.filter((s) => SCRIPT_KEY[s]);
const licKey = (f: Font): string => (f.commercial === "yes" ? "yes" : f.commercial === "no" ? "no" : "unknown");
const licLabel = (k: string): string => (k === "yes" ? t("fonts.commercial") : k === "no" ? t("fonts.personalOnly") : t("fonts.licenseUnknown"));

const GLYPHS_LATIN = "ABCDEFGHIJKLMNOPQRSTUVWXYZ\nabcdefghijklmnopqrstuvwxyz\n0123456789 !?&@#%*()[]";
const GLYPHS_CJK = "，。、；：？！「」『』（）《》—…\n永和九年，岁在癸丑，暮春之初";
const SIZES = [72, 48, 32, 20, 14];

/** 正在生成样张的笔记（几个画廊同时开着也只生成一次） */
const drawing = new Set<string>();
/** 正在截取官网的笔记 */
const capturing = new Set<string>();

type ImgKind = "site-desktop" | "site-full" | "specimen" | "own" | "";
const imgKind = (f: TFile): ImgKind => (/-(site-desktop|site-full|specimen|own)(?:-\d+)?$/.exec(f.basename)?.[1] ?? "") as ImgKind;
const IMG_LABEL: Record<ImgKind, string> = { "site-desktop": "fonts.siteDesktop", "site-full": "fonts.siteFull", specimen: "fonts.specimen", own: "fonts.ownImage", "": "fonts.ownImage" };

/** 画廊的「字体」页：卡片直接用字体本身显示样例文字；样张图是离线 / 手机上的后备 */
export class FontsPane {
  private all: Font[] = [];
  filtered: Font[] = [];
  private observer: IntersectionObserver | null = null;
  private listEl: HTMLElement | null = null;
  private loader: FontLoader;

  constructor(private host: FontsHost) {
    this.loader = host.plugin.fonts;
  }

  searchHint(): string {
    return t("fonts.search");
  }

  load(): void {
    this.all = listFonts(this.host.app, this.host.plugin.data.fontsFolder, this.all);
    this.filtered = this.all.filter((f) => this.matches(f, true));
  }

  private matches(f: Font, withFilter: boolean): boolean {
    const filter = this.host.tag();
    if (withFilter && filter) {
      const [kind, value] = filter.includes(":") ? [filter.slice(0, filter.indexOf(":")), filter.slice(filter.indexOf(":") + 1)] : ["tag", filter];
      if (kind === "cat" && f.category !== value) return false;
      if (kind === "script" && !f.scripts.includes(value)) return false;
      if (kind === "lic" && licKey(f) !== value) return false;
      if (kind === "tag" && !f.tags.includes(value)) return false;
      if (kind === "series" && f.series !== value) return false;
    }
    const words = this.host.query().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    const hay = [f.title, f.family, f.series, f.designer, f.license, f.like, catLabel(f.category), ...f.scripts.map(scriptLabel), ...f.tags, ...f.uses.map((u) => `${u.label} ${u.url}`)].join(" ").toLowerCase();
    return words.every((w) => hay.includes(w));
  }

  renderSide(el: HTMLElement): void {
    const pool = this.all.filter((f) => this.matches(f, false));
    const group = (heading: string, ids: string[], label: (id: string) => string, has: (f: Font, id: string) => boolean) => {
      if (!ids.length) return;
      const rows = ids.map((id) => ({ id, label: label(id), n: pool.filter((f) => has(f, id)).length })).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
      this.host.facet(el, heading, rows, this.host.tag(), pool.length, (id) => this.host.setTag(id));
    };
    const cats = [...new Set(this.all.map((f) => f.category).filter(Boolean))];
    // 系列：至少两款才列出来
    const counts = new Map<string, number>();
    for (const f of this.all) if (f.series) counts.set(f.series, (counts.get(f.series) ?? 0) + 1);
    const series = [...counts].filter(([, n]) => n >= 2).map(([s]) => `series:${s}`);
    group(t("fonts.series"), series, (id) => id.slice(7), (f, id) => `series:${f.series}` === id);
    group(t("fonts.category"), cats.map((c) => `cat:${c}`), (id) => catLabel(id.slice(4) as Category), (f, id) => `cat:${f.category}` === id);
    const scripts = [...new Set(this.all.flatMap((f) => f.scripts))].filter((s) => SCRIPT_KEY[s]);
    group(t("fonts.script"), scripts.map((s) => `script:${s}`), (id) => scriptLabel(id.slice(7)), (f, id) => f.scripts.includes(id.slice(7)));
    const lics = [...new Set(this.all.map(licKey))];
    group(t("fonts.license"), lics.map((k) => `lic:${k}`), (id) => licLabel(id.slice(4)), (f, id) => `lic:${licKey(f)}` === id);
    group(t("sites.tags"), [...new Set(this.all.flatMap((f) => f.tags))], (id) => id.replace(/^ui\/[^/]+\//, ""), (f, id) => f.tags.includes(id));
  }

  private filterLabel(filter: string): string {
    if (filter.startsWith("cat:")) return catLabel(filter.slice(4) as Category);
    if (filter.startsWith("script:")) return scriptLabel(filter.slice(7));
    if (filter.startsWith("lic:")) return licLabel(filter.slice(4));
    if (filter.startsWith("series:")) return filter.slice(7);
    return filter.replace(/^ui\/[^/]+\//, "");
  }

  add(): void {
    new AddFontModal(this.host.app, this.host.plugin, (file) => this.host.reveal(file.path)).open();
  }

  private text(f: Font): string {
    return this.host.sample().text || sampleFor(f.scripts, f.category);
  }

  dispose(): void {
    this.observer?.disconnect();
    this.observer = null;
  }

  renderList(listEl: HTMLElement, peek: string): void {
    this.dispose();
    this.listEl = listEl;
    const head = listEl.createDiv({ cls: "usg-list-head usg-font-head" });
    head.createDiv({ cls: "usg-count", text: t("fonts.count", { n: this.filtered.length }) });
    const chips = head.createDiv({ cls: "usg-chips" });
    const filter = this.host.tag();
    if (filter) {
      const c = chips.createEl("button", { cls: "usg-chip" });
      c.createSpan({ text: this.filterLabel(filter) });
      icon(c.createSpan({ cls: "usg-chip-x" }), "x");
      c.addEventListener("click", () => this.host.setTag(""));
    }
    const add = head.createEl("button", { cls: "usg-add" });
    icon(add.createSpan(), "plus");
    add.createSpan({ text: t("fonts.add") });
    add.addEventListener("click", () => this.add());

    // 样例文字和字号：改了直接换卡片里的字，不重画
    const tools = listEl.createDiv({ cls: "usg-font-tools" });
    const input = tools.createEl("input", { type: "text", cls: "usg-font-input", attr: { placeholder: t("fonts.samplePlaceholder"), spellcheck: "false" } });
    input.value = this.host.sample().text;
    const range = tools.createEl("input", { type: "range", cls: "usg-font-size", attr: { min: "16", max: "120", step: "2", "aria-label": t("fonts.size") } });
    range.value = String(this.host.sample().size);
    const sizeOut = tools.createSpan({ cls: "usg-num", text: `${this.host.sample().size}px` });
    input.addEventListener("input", () => {
      this.host.setSample({ text: input.value });
      this.refreshSamples();
    });
    range.addEventListener("input", () => {
      const size = Number(range.value);
      this.host.setSample({ size });
      sizeOut.setText(`${size}px`);
      listEl.style.setProperty("--usg-font-size", `${size}px`);
    });
    listEl.style.setProperty("--usg-font-size", `${this.host.sample().size}px`);

    if (!this.filtered.length) {
      listEl.createDiv({ cls: "usg-empty", text: this.all.length ? t("fonts.noMatch") : t("fonts.empty") });
      return;
    }
    this.observer = new IntersectionObserver((records) => {
      for (const r of records) {
        if (!r.isIntersecting) continue;
        this.observer?.unobserve(r.target);
        void this.goLive(r.target as HTMLElement);
      }
    }, { rootMargin: "300px 0px" });
    const grid = listEl.createDiv({ cls: "usg-grid usg-font-grid" });
    for (const f of this.filtered) {
      const tile = grid.createEl("article", { cls: "usg-tile usg-site usg-font", attr: { "data-key": f.path } });
      tile.toggleClass("is-peek", f.path === peek);
      const well = tile.createDiv({ cls: "usg-well usg-font-well" });
      const img = f.cover ? this.host.app.vault.getResourcePath(f.cover) : f.coverUrl;
      if (img) well.createEl("img", { cls: "usg-font-cover", attr: { src: img, alt: f.title, loading: "lazy", referrerpolicy: "no-referrer" } });
      well.createDiv({ cls: "usg-font-sample", text: this.text(f), attr: { "data-path": f.path } });
      const body = tile.createDiv({ cls: "usg-site-body" });
      const line = body.createDiv({ cls: "usg-tile-line" });
      line.createSpan({ cls: "usg-tile-title", text: f.title });
      line.createSpan({ cls: `usg-lic is-${licKey(f)}`, text: licLabel(licKey(f)) });
      const meta = [f.designer, catLabel(f.category), shownScripts(f).map(scriptLabel).join(" / ")].filter(Boolean).join(" · ");
      if (meta) body.createDiv({ cls: "usg-tile-types", text: meta });
      if (f.like) body.createDiv({ cls: "usg-desc", text: f.like });
      tile.addEventListener("click", () => this.host.open(f.path));
      // 手机上有封面就只显示封面，不联网加载字体（不拖慢打开速度、不费流量）；点开抽屉才加载
      if (FontLoader.loadable(f) && !(Platform.isMobile && img)) this.observer.observe(tile);
    }
  }

  /** 样例文字变了：卡片里的字跟着换（不重画卡片，已加载的字体不用再等） */
  private refreshSamples(): void {
    const el = this.listEl;
    if (!el) return;
    const input = el.querySelector<HTMLInputElement>(".usg-font-input");
    if (input && input.value !== this.host.sample().text) input.value = this.host.sample().text;
    el.querySelectorAll<HTMLElement>(".usg-font-sample").forEach((x) => {
      const f = this.all.find((y) => y.path === x.dataset.path);
      if (f) x.setText(this.text(f));
    });
  }

  /** 卡片进入视口：加载字体，换成实时渲染；没有封面的顺便生成样张 */
  private async goLive(tile: HTMLElement): Promise<void> {
    const f = this.all.find((x) => x.path === tile.dataset.key);
    const sample = tile.querySelector<HTMLElement>(".usg-font-sample");
    if (!f || !sample) return;
    tile.addClass("is-loading");
    const alias = await this.loader.ensure(tile.doc, f, `${this.text(f)}${f.title}`);
    tile.removeClass("is-loading");
    if (!alias) {
      if (!f.cover && !f.coverUrl) tile.querySelector(".usg-font-well")?.createDiv({ cls: "usg-font-state", text: installedOnly(f) ? t("fonts.notInstalled") : t("fonts.loadFailed") });
      return;
    }
    sample.style.fontFamily = `"${alias}"`;
    tile.addClass("is-live");
    // 样张只在电脑上画：手机上写进库还要同步回去，交给电脑做
    if (!f.cover && !f.coverUrl && this.host.plugin.data.autoSpecimen && !Platform.isMobile) void this.specimen(f, alias, tile.doc);
  }

  private async specimen(f: Font, alias: string, doc: Document): Promise<void> {
    const file = this.file(f);
    if (!file || drawing.has(f.path)) return;
    drawing.add(f.path);
    try {
      const data = await drawSpecimen(doc, alias, f.title, f.scripts, f.category);
      if (data) await setCover(this.host.app, this.host.plugin.data.fontsFolder, file, "webp", data, true);
    } catch (e) {
      console.warn("[ui-shelf] specimen", f.path, e);
    } finally {
      drawing.delete(f.path);
    }
  }

  private file(f: Font): TFile | null {
    const x = this.host.app.vault.getAbstractFileByPath(f.path);
    return x instanceof TFile ? x : null;
  }

  private shown = "";

  private print(path: string): string {
    const i = this.filtered.findIndex((x) => x.path === path);
    const f = this.filtered[i];
    if (!f) return "";
    const { cover, shots, uses, ...rest } = f;
    return JSON.stringify([i, this.filtered.length, rest, cover?.path, shots.map((x) => x.path), uses.map((u) => [u.raw, u.label, u.url, u.note?.path]), capturing.has(path)]);
  }

  peekChanged(path: string): boolean {
    return this.print(path) !== this.shown;
  }

  renderPeek(path: string): void {
    const i = this.filtered.findIndex((x) => x.path === path);
    const f = this.filtered[i];
    if (!f) return;
    this.shown = this.print(path);
    this.peekPath = path;
    const body = this.host.drawer(i, this.filtered.length, f.path);
    body.addClass("usg-font-drawer");
    const head = body.createDiv({ cls: "usg-drawer-head" });
    head.createDiv({ cls: "usg-drawer-title", text: f.title });
    const sub = head.createDiv({ cls: "usg-font-sub" });
    sub.createEl("code", { text: f.family });
    if (f.designer) sub.createSpan({ text: t("fonts.by", { name: f.designer }) });
    if (f.like) head.createDiv({ cls: "usg-site-like", text: f.like });
    const meta = head.createDiv({ cls: "usg-head-meta" });
    meta.createSpan({ cls: `usg-pill usg-lic is-${licKey(f)}`, text: licLabel(licKey(f)) });
    if (f.series) meta.createSpan({ cls: "usg-pill", text: t("fonts.seriesPill", { name: f.series }) });
    if (f.license) meta.createSpan({ cls: "usg-pill", text: f.license });
    if (f.category) meta.createSpan({ cls: "usg-pill", text: catLabel(f.category) });
    for (const s of shownScripts(f)) meta.createSpan({ cls: "usg-pill", text: scriptLabel(s) });
    for (const x of f.tags) meta.createSpan({ cls: "usg-pill", text: x.replace(/^ui\/[^/]+\//, "") });

    const bar = body.createDiv({ cls: "usg-shot-bar" });
    const ghost = (ic: string, label: string, run: (e: MouseEvent) => void) => {
      const b = bar.createEl("button", { cls: "usg-ghost" });
      icon(b.createSpan(), ic);
      b.createSpan({ text: label });
      b.addEventListener("click", run);
    };
    if (FontLoader.loadable(f))
      ghost("copy", t("fonts.copyCss"), () => {
        void navigator.clipboard.writeText(snippet(f)).then(() => new Notice(t("notice.copied")));
      });
    if (f.homepage) ghost("external-link", t("fonts.homepage"), () => window.open(f.homepage));
    if (f.licenseUrl) ghost("scale", t("fonts.licenseLink"), () => window.open(f.licenseUrl));
    // 没装、也不能在线加载的：截一张官网的图看效果，不用下载安装
    if (installedOnly(f) && f.homepage && canCapture()) {
      const busy = capturing.has(f.path);
      ghost(busy ? "loader" : "camera", busy ? t("fonts.capturing") : f.shots.some((x) => imgKind(x) === "site-full") ? t("fonts.recapture") : t("fonts.capture"), () => {
        if (!capturing.has(f.path)) void this.captureHomepage(f.path);
      });
    }
    ghost("image-plus", t("sites.addImage"), (e) => {
      const menu = new Menu();
      menu.addItem((m) => m.setTitle(t("sites.fromClipboard")).setIcon("lucide-clipboard").onClick(() => void this.fromClipboard(f.path)));
      menu.addItem((m) => m.setTitle(t("sites.fromFile")).setIcon("lucide-folder-open").onClick(() => this.fromFile(f.path)));
      menu.showAtMouseEvent(e);
    });

    this.renderUses(body, f);

    const live = body.createDiv({ cls: "usg-font-live" });
    if (!FontLoader.loadable(f)) {
      live.createDiv({ cls: "usg-font-note", text: t("fonts.linkOnlyLong") });
    } else {
      // 字体加载好之前不显示样例：否则看到的是系统字体顶替的字，容易误以为就是这个字体
      const state = live.createDiv({ cls: "usg-font-note", text: t("fonts.loading") });
      const box = live.createDiv({ cls: "usg-font-box is-pending" });
      const editor = box.createEl("textarea", { cls: "usg-font-editor", attr: { rows: "2", spellcheck: "false", placeholder: t("fonts.samplePlaceholder") } });
      editor.value = this.text(f);
      // 等宽字体主要写代码：先看它在高亮代码里的样子
      let code: HTMLElement | null = null;
      if (f.category === "mono") {
        box.createDiv({ cls: "usg-facet-title", text: t("fonts.code") });
        code = renderCodeSample(box, !!body.closest(".ui-shelf-gallery")?.hasClass("is-dark"));
        box.createDiv({ cls: "usg-facet-title", text: t("fonts.sizes") });
      }
      const ladder = box.createDiv({ cls: "usg-font-ladder" });
      const rows: HTMLElement[] = [];
      for (const size of SIZES) {
        const row = ladder.createDiv({ cls: "usg-font-row" });
        row.createSpan({ cls: "usg-num", text: `${size}` });
        rows.push(row.createDiv({ cls: "usg-font-line", text: editor.value, attr: { style: `font-size:${size}px` } }));
      }
      const weights = f.weights.length > 1 ? f.weights : [];
      const wrows: HTMLElement[] = [];
      if (weights.length) {
        box.createDiv({ cls: "usg-facet-title", text: t("fonts.weights") });
        const wl = box.createDiv({ cls: "usg-font-ladder" });
        for (const w of weights) {
          const row = wl.createDiv({ cls: "usg-font-row" });
          row.createSpan({ cls: "usg-num", text: String(w) });
          const line = row.createDiv({ cls: "usg-font-line", text: editor.value, attr: { style: `font-size:28px;font-weight:${w}` } });
          line.dataset.weight = String(w);
          wrows.push(line);
        }
      }
      box.createDiv({ cls: "usg-facet-title", text: t("fonts.glyphs") });
      const glyphs = box.createDiv({ cls: "usg-font-glyphs", text: GLYPHS_LATIN + (f.scripts.some((s) => /^(zh|ja|ko)/.test(s)) ? `\n${GLYPHS_CJK}` : "") });
      const doc = body.doc;
      const apply = async () => {
        const text = editor.value + glyphs.getText() + f.title + (code ? codeText() : "");
        const alias = await this.loader.ensure(doc, f, text);
        if (!alias) {
          box.remove();
          state.setText(installedOnly(f) ? t(f.source === "link" ? "fonts.linkOnlyLong" : "fonts.notInstalledLong") : t("fonts.loadFailed"));
          return;
        }
        state.remove();
        box.removeClass("is-pending");
        for (const el of [editor, ...rows, glyphs, ...(code ? [code] : [])]) el.style.fontFamily = `"${alias}"`;
        for (const el of wrows) {
          el.style.fontFamily = `"${alias}"`;
          void this.loader.ensure(doc, f, editor.value, Number(el.dataset.weight));
        }
      };
      void apply();
      editor.addEventListener("input", () => {
        for (const el of [...rows, ...wrows]) el.setText(editor.value);
        this.host.setSample({ text: editor.value });
        this.refreshSamples();
      });
    }

    // 图片：封面 + 截下来的官网长图等，多张时可以切换
    const imgs = [...new Set([f.cover, ...f.shots].filter((x): x is TFile => !!x))];
    if (imgs.length || f.coverUrl) {
      live.createDiv({ cls: "usg-facet-title", text: t("fonts.images") });
      const bar = live.createDiv({ cls: "usg-shot-bar" });
      const stage = live.createDiv({ cls: "usg-shot-stage" });
      const show = (src: string, btn?: HTMLElement) => {
        bar.querySelectorAll(".usg-layout-btn").forEach((x) => x.toggleClass("is-active", x === btn));
        stage.empty();
        stage.createEl("img", { attr: { src, alt: f.title, referrerpolicy: "no-referrer" } });
      };
      if (imgs.length > 1) {
        const seg = bar.createDiv({ cls: "usg-layout" });
        imgs.forEach((x, n) => {
          const b = seg.createEl("button", { cls: "usg-layout-btn", text: t(IMG_LABEL[imgKind(x)] as "fonts.specimen") });
          b.addEventListener("click", () => show(this.host.app.vault.getResourcePath(x), b));
          if (n === 0) show(this.host.app.vault.getResourcePath(x), b);
        });
      } else show(imgs[0] ? this.host.app.vault.getResourcePath(imgs[0]) : f.coverUrl);
    }
  }

  /**
   * 「用在哪」：笔记 used_in 里记的，加上网站收藏里链接到这个字体的网站。
   * 网站收藏的显示截图，点开去网址；只有网址的点开去网址；一句话的只显示。
   */
  private renderUses(body: HTMLElement, f: Font): void {
    const { app } = this.host;
    const uses: (FontUse & { linked?: boolean })[] = [...f.uses];
    // 网站收藏里提到这个字体的（笔记里写了 [[字体]]）
    const root = `${sitesRoot(this.host.plugin.data.sitesFolder)}/`;
    for (const [from, links] of Object.entries(app.metadataCache.resolvedLinks)) {
      if (!from.startsWith(root) || !links[f.path] || uses.some((u) => u.note?.path === from)) continue;
      const note = app.vault.getAbstractFileByPath(from);
      const site = note instanceof TFile ? readSite(app, note) : null;
      if (site && note instanceof TFile) uses.push({ raw: "", label: site.title, url: site.url, note, linked: true });
    }
    const sec = body.createDiv({ cls: "usg-font-uses" });
    const head = sec.createDiv({ cls: "usg-font-uses-head" });
    head.createDiv({ cls: "usg-facet-title", text: t("fonts.usedIn") });
    const add = head.createEl("button", { cls: "usg-ghost usg-font-uses-add" });
    icon(add.createSpan(), "plus");
    add.createSpan({ text: t("fonts.usedInAdd") });
    add.addEventListener("click", () => {
      const file = this.file(f);
      if (file) new AddUseModal(app, this.host.plugin.data.sitesFolder, (raw) => void addUse(app, file, raw)).open();
    });
    if (!uses.length) {
      sec.createDiv({ cls: "usg-font-note", text: t("fonts.usedInEmpty") });
      return;
    }
    const list = sec.createDiv({ cls: "usg-font-uses-list" });
    for (const u of uses) {
      const site = u.note ? readSite(app, u.note) : null;
      const row: HTMLElement = list.createEl(u.url || u.note ? "button" : "div", { cls: "usg-font-use" });
      const thumb = site?.cover ? app.vault.getResourcePath(site.cover) : site?.coverUrl;
      if (thumb) row.createEl("img", { cls: "usg-font-use-thumb", attr: { src: thumb, alt: "", loading: "lazy", referrerpolicy: "no-referrer" } });
      else icon(row.createSpan({ cls: "usg-font-use-icon" }), u.url ? "globe" : u.note ? "file-text" : "sparkles");
      const text = row.createDiv({ cls: "usg-font-use-text" });
      text.createDiv({ cls: "usg-font-use-label", text: u.label });
      if (u.url && hostOf(u.url) !== u.label) text.createDiv({ cls: "usg-font-use-host", text: hostOf(u.url) });
      if (u.url) row.addEventListener("click", () => window.open(u.url));
      else if (u.note) row.addEventListener("click", () => void app.workspace.getLeaf("tab").openFile(u.note as TFile));
      row.addEventListener("contextmenu", (e: MouseEvent) => {
        e.preventDefault();
        const menu = new Menu();
        if (u.note) menu.addItem((m) => m.setTitle(t("fonts.openNote")).setIcon("lucide-file-text").onClick(() => void app.workspace.getLeaf("tab").openFile(u.note as TFile)));
        if (u.raw) {
          const file = this.file(f);
          menu.addItem((m) => m.setTitle(t("fonts.usedInRemove")).setIcon("lucide-trash-2").onClick(() => file && void removeUse(app, file, u.raw)));
        }
        menu.showAtMouseEvent(e);
      });
    }
  }

  /** 打开字体官网截首屏和长图（只在电脑上）。批量时也可以直接调用 */
  async captureHomepage(path: string): Promise<boolean> {
    const f = this.all.find((x) => x.path === path);
    const file = f && this.file(f);
    if (!f || !file || !f.homepage || capturing.has(path)) return false;
    capturing.add(path);
    if (this.shownPath() === path) this.renderPeek(path);
    try {
      const r = await captureSite(f.homepage, new AbortController().signal);
      await saveSiteShots(this.host.app, this.host.plugin.data.fontsFolder, file, r.shots.filter((s) => s.kind !== "mobile"));
      return true;
    } catch (e) {
      new Notice(t("fonts.captureFailed", { error: (e as Error).message }));
      return false;
    } finally {
      capturing.delete(path);
      if (this.shownPath() === path) this.renderPeek(path);
    }
  }

  /** 抽屉里正在看的字体 */
  private peekPath = "";
  private shownPath(): string {
    return this.peekPath;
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
      await setCover(this.host.app, this.host.plugin.data.fontsFolder, file, ext, await blob.arrayBuffer(), false);
      new Notice(t("sites.imageAdded"));
    } catch (e) {
      new Notice((e as Error).message);
    }
  }
}
