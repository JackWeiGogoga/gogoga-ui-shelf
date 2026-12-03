/**
 * 收藏的字体：每个字体一篇笔记（frontmatter 里 type: font），样张图放在 <目录>/covers/。
 * 字体文件不进库，笔记里只记来源（见 sources.ts）。笔记归用户：插件只补空着的封面。
 */
import { normalizePath, TFile, type App } from "obsidian";
import { safeName } from "../core/notes";
import { categoryOf, guessScripts, type Commercial, type FontInfo, type FontSource } from "./sources";

/**
 * 字体系列：同一家 / 同一个家族的几款归在一起（思源黑体 + 思源宋体、方正四款…）。
 * 笔记里写了 series 就用它；没写按名字认。认不出的不算系列。
 */
const SERIES: [RegExp, string][] = [
  [/^(思源|Noto\b)/i, "思源 / Noto"],
  [/^方正/, "方正"],
  [/^站酷|^ZCOOL/i, "站酷"],
  [/^霞鹜|^LXGW/i, "霞鹜"],
  [/^獅尾|^狮尾|^Swei\b/i, "獅尾"],
  [/^IBM Plex\b/i, "IBM Plex"],
  [/^Source (Sans|Serif|Code)\b/i, "Adobe Source"],
  [/^(Cascadia|Caskaydia)\b/i, "Cascadia"],
  [/^Operator\b/i, "Operator"],
  [/^Fira\b/i, "Fira"],
  [/^Geist\b/i, "Geist"],
  [/^JetBrains\b/i, "JetBrains"],
  [/^Input\b/i, "Input"],
  [/（(SimSun|SimHei|KaiTi)）|^中易/i, "中易（Windows）"],
];
export const seriesOf = (...names: string[]): string => {
  for (const n of names) {
    const hit = SERIES.find(([re]) => re.test(n.trim()));
    if (hit) return hit[1];
  }
  return "";
};

export interface Font extends FontInfo {
  /** 系列（见 SERIES），空 = 不属于哪个系列 */
  series: string;
  path: string;
  created: string;
  like: string;
  tags: string[];
  cover: TFile | null;
  coverUrl: string;
  /** 其他图片（截下来的官网长图等） */
  shots: TFile[];
  /** 用在哪些网站、作品（frontmatter used_in，原样保留用户写的） */
  uses: FontUse[];
}

/**
 * 「用在哪」的一条。used_in 里每一项可以写：
 * - 网址：https://vercel.com
 * - 文字 + 网址：Vercel 官网 https://vercel.com（或 Markdown 链接 [Vercel 官网](https://vercel.com)）
 * - 库里笔记的链接：[[Sites/vercel.com]]（网站收藏的话显示它的截图，点开去那个网址）
 * - 一句话：《流浪地球 2》片名
 */
export interface FontUse {
  /** used_in 里的原文（移除时按它找） */
  raw: string;
  label: string;
  url: string;
  note: TFile | null;
}

export function parseUse(app: App, raw: string, from: string): FontUse {
  const text = raw.trim();
  const wiki = /^!?\[\[([^\]|]+)(?:\|([^\]]*))?\]\]$/.exec(text);
  if (wiki) {
    const note = app.metadataCache.getFirstLinkpathDest(wiki[1].trim(), from);
    const fm = note ? app.metadataCache.getFileCache(note)?.frontmatter : undefined;
    const url = typeof fm?.url === "string" ? fm.url.trim() : "";
    const title = typeof fm?.title === "string" ? fm.title.trim() : "";
    return { raw, label: wiki[2]?.trim() || title || note?.basename || wiki[1].trim(), url, note };
  }
  const md = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(text);
  if (md) return { raw, label: md[1].trim(), url: md[2], note: null };
  const m = /(https?:\/\/\S+)$/.exec(text);
  if (m) {
    const label = text.slice(0, m.index).replace(/[\s|｜:：\-—]+$/, "").trim();
    let host = m[1];
    try {
      host = new URL(m[1]).host.replace(/^www\./, "");
    } catch {
      /* 写错的网址按原样显示 */
    }
    return { raw, label: label || host, url: m[1], note: null };
  }
  return { raw, label: text, url: "", note: null };
}

/** 手写的 - [[笔记]] 不加引号时 YAML 读成嵌套数组，这里还原成 [[笔记]] */
const useText = (v: unknown): string => (Array.isArray(v) && Array.isArray(v[0]) && v.length === 1 && v[0].length === 1 ? `[[${str(v[0][0])}]]` : str(v));
const usesOf = (v: unknown): string[] => (Array.isArray(v) ? v : [v]).map(useText).filter(Boolean);

const SOURCES: FontSource[] = ["fontsource", "zeoseven", "css", "file", "link", "local"];

const str = (v: unknown): string => (typeof v === "string" || typeof v === "number" ? String(v).trim() : typeof v === "boolean" ? (v ? "yes" : "no") : "");
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(str) : typeof v === "string" ? v.split(/[,\s]+/) : []).map((s) => s.replace(/^#/, "")).filter(Boolean);

export const fontsRoot = (folder: string): string => normalizePath(folder.trim() || "Fonts");

function linked(app: App, raw: unknown, from: string): TFile | null {
  const v = str(raw);
  if (!v || /^https?:/i.test(v)) return null;
  return app.metadataCache.getFirstLinkpathDest(v.replace(/^!?\[\[|\]\]$/g, "").split("|")[0], from);
}

const commercial = (v: unknown): Commercial => {
  const s = str(v).toLowerCase();
  return s === "yes" || s === "true" || s === "是" ? "yes" : s === "no" || s === "false" || s === "否" ? "no" : "";
};

export function readFont(app: App, file: TFile): Font | null {
  const fm = app.metadataCache.getFileCache(file)?.frontmatter;
  if (!fm || fm.type !== "font") return null;
  const source = (SOURCES as string[]).includes(str(fm.source)) ? (str(fm.source) as FontSource) : "link";
  const coverRaw = str(fm.cover);
  const title = str(fm.title) || file.basename;
  return {
    path: file.path,
    title,
    family: str(fm.family) || title,
    source,
    fontId: str(fm.font_id),
    fontUrl: str(fm.font_url),
    homepage: str(fm.homepage),
    license: str(fm.license),
    licenseUrl: str(fm.license_url),
    designer: str(fm.designer),
    category: categoryOf(str(fm.category)),
    scripts: list(fm.scripts).length ? list(fm.scripts) : guessScripts(title, str(fm.family), str(fm.font_url)),
    weights: list(fm.weights).map(Number).filter((n) => n > 0 && n < 1000),
    commercial: commercial(fm.commercial),
    created: str(fm.created),
    like: str(fm.like),
    series: str(fm.series) || seriesOf(title, str(fm.family)),
    tags: list(fm.tags),
    cover: linked(app, coverRaw, file.path),
    shots: (Array.isArray(fm.screenshots) ? fm.screenshots : [fm.screenshots]).map((x) => linked(app, x, file.path)).filter((x): x is TFile => !!x),
    coverUrl: /^https?:\/\//i.test(coverRaw) ? coverRaw : "",
    uses: usesOf(fm.used_in).map((x) => parseUse(app, x, file.path)),
  };
}

/** 往 used_in 里加一条（已经有同样的就不加） */
export async function addUse(app: App, file: TFile, raw: string): Promise<void> {
  const v = raw.trim();
  if (!v) return;
  await app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
    const cur = usesOf(fm.used_in);
    if (!cur.includes(v)) fm.used_in = [...cur, v];
  });
}

/** 从 used_in 里去掉一条 */
export async function removeUse(app: App, file: TFile, raw: string): Promise<void> {
  await app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
    const next = usesOf(fm.used_in).filter((x) => x !== raw);
    if (next.length) fm.used_in = next;
    else delete fm.used_in;
  });
}

/** 同一个字体的判断依据：来源 + id / 地址 */
export const fontKey = (f: { source: FontSource; fontId: string; fontUrl: string; homepage: string; family: string }): string =>
  `${f.source}:${(f.source === "fontsource" || f.source === "zeoseven" ? f.fontId : f.source === "link" ? f.homepage : f.source === "local" ? f.family : f.fontUrl).toLowerCase().replace(/\/+$/, "")}`;

/** 收藏目录里的全部字体，新的在前。缓存还没建好时沿用上次的（同 sites/notes.ts listSites） */
export function listFonts(app: App, folder: string, prev: Font[] = []): Font[] {
  const root = `${fontsRoot(folder)}/`;
  const last = new Map(prev.map((s) => [s.path, s]));
  const out: Font[] = [];
  for (const f of app.vault.getMarkdownFiles()) {
    if (!f.path.startsWith(root)) continue;
    const s = app.metadataCache.getFileCache(f) ? readFont(app, f) : last.get(f.path);
    if (s) out.push(s);
  }
  return out.sort((a, b) => b.created.localeCompare(a.created) || a.title.localeCompare(b.title));
}

async function ensureFolder(app: App, path: string): Promise<void> {
  let cur = "";
  for (const part of path.split("/")) {
    cur = cur ? `${cur}/${part}` : part;
    if (!app.vault.getAbstractFileByPath(cur)) await app.vault.createFolder(cur).catch(() => undefined);
  }
}

function freePath(app: App, base: string, ext: string): string {
  let path = normalizePath(`${base}.${ext}`);
  for (let i = 2; app.vault.getAbstractFileByPath(path); i++) path = normalizePath(`${base}-${i}.${ext}`);
  return path;
}

/** 收藏一个字体。已经收藏过就返回原来那篇 */
export async function addFont(app: App, folder: string, info: FontInfo, like: string, today: string): Promise<{ file: TFile; existed: boolean }> {
  const key = fontKey(info);
  const dup = listFonts(app, folder).find((f) => fontKey(f) === key);
  const old = dup && app.vault.getAbstractFileByPath(dup.path);
  if (old instanceof TFile) return { file: old, existed: true };
  const root = fontsRoot(folder);
  await ensureFolder(app, root);
  const q = (s: string) => JSON.stringify(s);
  const text = [
    "---",
    "type: font",
    `title: ${q(info.title)}`,
    `family: ${q(info.family)}`,
    `source: ${info.source}`,
    `font_id: ${q(info.fontId)}`,
    `font_url: ${q(info.fontUrl)}`,
    `homepage: ${q(info.homepage)}`,
    `license: ${q(info.license)}`,
    `license_url: ${q(info.licenseUrl)}`,
    `commercial: ${q(info.commercial)}`,
    `designer: ${q(info.designer)}`,
    `category: ${q(info.category)}`,
    `scripts: ${JSON.stringify(info.scripts)}`,
    `weights: ${JSON.stringify(info.weights)}`,
    `created: ${today}`,
    "cover:",
    "tags: []",
    `like: ${q(like.trim())}`,
    "---",
    // 正文不能空着：Templater 会给正文为空的新笔记套文件夹模板，改掉 type
    info.homepage || info.title,
    "",
  ].join("\n");
  return { file: await app.vault.create(freePath(app, `${root}/${safeName(info.title)}`, "md"), text), existed: false };
}

/**
 * 存一张封面并写进笔记。auto = 自动生成的样张：写之前再看一次，用户已经放了图就不覆盖、把刚存的删掉。
 * 用户自己贴的图（auto = false）直接替换封面，旧图留在库里不删。
 */
export async function setCover(app: App, folder: string, file: TFile, ext: string, data: ArrayBuffer, auto: boolean): Promise<boolean> {
  const dir = `${fontsRoot(folder)}/covers`;
  await ensureFolder(app, dir);
  const img = await app.vault.createBinary(freePath(app, `${dir}/${safeName(file.basename)}-${auto ? "specimen" : "own"}`, ext), data);
  let used = false;
  try {
    await app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
      if (auto && str(fm.cover)) return;
      fm.cover = `[[${img.path}]]`;
      used = true;
    });
  } finally {
    if (!used) await app.fileManager.trashFile(img).catch(() => undefined);
  }
  return used;
}

/**
 * 截下来的官网图存进库里：首屏当封面（已有封面就不换，放进图片列表），长图放进图片列表。
 * 重新截取时，上一次截的官网图换掉（移进回收站），用户自己的图不动。
 */
export async function saveSiteShots(app: App, folder: string, file: TFile, shots: { kind: string; data: ArrayBuffer }[]): Promise<void> {
  const dir = `${fontsRoot(folder)}/covers`;
  await ensureFolder(app, dir);
  const saved: { kind: string; file: TFile }[] = [];
  for (const s of shots) saved.push({ kind: s.kind, file: await app.vault.createBinary(freePath(app, `${dir}/${safeName(file.basename)}-site-${s.kind}`, "webp"), s.data) });
  const old: string[] = [];
  const isSite = (v: string) => /-site-(desktop|full)(-\d+)?\.webp/.test(v);
  await app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
    const link = (f: TFile) => `[[${f.path}]]`;
    const list = (Array.isArray(fm.screenshots) ? fm.screenshots : [fm.screenshots]).map(str).filter(Boolean);
    old.push(...list.filter(isSite));
    const rest = list.filter((x) => !isSite(x));
    const desktop = saved.find((s) => s.kind === "desktop")?.file;
    const full = saved.find((s) => s.kind === "full")?.file;
    const cover = str(fm.cover);
    if (!cover || isSite(cover)) {
      if (cover) old.push(cover);
      if (desktop) fm.cover = link(desktop);
      fm.screenshots = [...(full ? [link(full)] : []), ...rest];
    } else {
      fm.screenshots = [...(desktop ? [link(desktop)] : []), ...(full ? [link(full)] : []), ...rest];
    }
  });
  for (const v of old) {
    const f = linked(app, v, file.path);
    if (f) await app.fileManager.trashFile(f).catch(() => undefined);
  }
}
