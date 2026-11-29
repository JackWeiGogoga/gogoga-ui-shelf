/**
 * 收藏的网站：每个网站一篇笔记（frontmatter 里 type: site + url），截图放在 <目录>/covers/。
 * 笔记归用户：插件只补空着的字段，不改用户写的内容。Web Clipper 建的和插件建的是同一种笔记。
 */
import { normalizePath, TFile, type App } from "obsidian";
import { safeName } from "../core/notes";
import { cleanUrl, hostOf, nameFor, urlKey } from "./url";

export interface Site {
  path: string;
  title: string;
  url: string;
  host: string;
  created: string;
  like: string;
  tags: string[];
  /** 截图文件（按 frontmatter 里的顺序，只含库里找得到的） */
  shots: TFile[];
  cover: TFile | null;
  /** 封面是网址（用户或剪藏工具自己填的） */
  coverUrl: string;
}

export type ShotKind = "desktop" | "full" | "mobile";

const str = (v: unknown): string => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(str) : typeof v === "string" ? v.split(/[,\s]+/) : []).map((s) => s.replace(/^#/, "")).filter(Boolean);

export const sitesRoot = (folder: string): string => normalizePath(folder.trim() || "Sites");

function linked(app: App, raw: unknown, from: string): TFile | null {
  const v = str(raw);
  if (!v || /^https?:/i.test(v)) return null;
  return app.metadataCache.getFirstLinkpathDest(v.replace(/^!?\[\[|\]\]$/g, "").split("|")[0], from);
}

/** 一篇笔记是不是网站收藏；缓存还没建好、缺网址的都返回 null */
export function readSite(app: App, file: TFile): Site | null {
  const fm = app.metadataCache.getFileCache(file)?.frontmatter;
  if (!fm || fm.type !== "site") return null;
  const url = cleanUrl(str(fm.url));
  if (!url) return null;
  const shots = (Array.isArray(fm.screenshots) ? fm.screenshots : [fm.screenshots]).map((x) => linked(app, x, file.path)).filter((x): x is TFile => !!x);
  const coverRaw = str(fm.cover);
  return {
    path: file.path,
    title: str(fm.title) || file.basename,
    url,
    host: hostOf(url),
    created: str(fm.created),
    like: str(fm.like),
    tags: list(fm.tags),
    shots,
    cover: linked(app, coverRaw, file.path),
    coverUrl: /^https?:\/\//i.test(coverRaw) ? coverRaw : "",
  };
}

/**
 * 收藏目录里的全部网站，新的在前。
 * 笔记刚写完的一瞬间 Obsidian 还没重新解析，读不到属性：这时沿用上次的结果（prev），
 * 不然画廊会以为它被删了，把正开着的抽屉关掉。
 */
export function listSites(app: App, folder: string, prev: Site[] = []): Site[] {
  const root = `${sitesRoot(folder)}/`;
  const last = new Map(prev.map((s) => [s.path, s]));
  const out: Site[] = [];
  for (const f of app.vault.getMarkdownFiles()) {
    if (!f.path.startsWith(root)) continue;
    const s = app.metadataCache.getFileCache(f) ? readSite(app, f) : last.get(f.path);
    if (s) out.push(s);
  }
  return out.sort((a, b) => b.created.localeCompare(a.created) || a.title.localeCompare(b.title));
}

/** 要不要自动截图：封面和截图两个字段都空着才截，用户自己放的图不碰 */
export function needsShots(app: App, file: TFile): boolean {
  const fm = app.metadataCache.getFileCache(file)?.frontmatter;
  return !!fm && !!readSite(app, file) && blank(fm);
}

const blank = (fm: Record<string, unknown>): boolean => !str(fm.cover) && !(Array.isArray(fm.screenshots) ? fm.screenshots.some((x) => str(x)) : str(fm.screenshots));

async function ensureFolder(app: App, path: string): Promise<void> {
  let cur = "";
  for (const part of path.split("/")) {
    cur = cur ? `${cur}/${part}` : part;
    if (!app.vault.getAbstractFileByPath(cur)) await app.vault.createFolder(cur).catch(() => undefined);
  }
}

/** 还没被占用的路径：重名时加 -2、-3… */
function freePath(app: App, base: string, ext: string): string {
  let path = normalizePath(`${base}.${ext}`);
  for (let i = 2; app.vault.getAbstractFileByPath(path); i++) path = normalizePath(`${base}-${i}.${ext}`);
  return path;
}

/** 收藏一个网址。已经收藏过就返回原来那篇，不重复建 */
export async function addSite(app: App, folder: string, url: string, like: string, today: string): Promise<{ file: TFile; existed: boolean }> {
  const key = urlKey(url);
  const dup = listSites(app, folder).find((s) => urlKey(s.url) === key);
  const old = dup && app.vault.getAbstractFileByPath(dup.path);
  if (old instanceof TFile) return { file: old, existed: true };
  const root = sitesRoot(folder);
  await ensureFolder(app, root);
  // 正文不能空着：Templater 会给正文为空的新笔记套文件夹模板，把 type: site 改成模板里的类型。写上网址，也方便点开
  const q = (s: string) => JSON.stringify(s); // JSON 字符串也是合法的 YAML 字符串
  const text = ["---", "type: site", `title: ${q(hostOf(url))}`, `url: ${q(url)}`, `created: ${today}`, "cover:", "screenshots: []", "tags: []", `like: ${q(like.trim())}`, "---", url, ""].join("\n");
  return { file: await app.vault.create(freePath(app, `${root}/${safeName(nameFor(url))}`, "md"), text), existed: false };
}

async function saveImage(app: App, folder: string, name: string, ext: string, data: ArrayBuffer): Promise<TFile> {
  const dir = `${sitesRoot(folder)}/covers`;
  await ensureFolder(app, dir);
  return app.vault.createBinary(freePath(app, `${dir}/${safeName(name)}`, ext), data);
}

/**
 * 自动截图存进库里并写回笔记。截图要花十几秒，写之前再看一次：
 * 这段时间里用户（或另一台电脑）已经放了图，就把刚存的删掉、不覆盖。
 */
export async function saveShots(app: App, folder: string, file: TFile, shots: { kind: ShotKind; data: ArrayBuffer }[], pageTitle: string, today: string): Promise<boolean> {
  if (!shots.length) return false;
  const saved: { kind: ShotKind; file: TFile }[] = [];
  let used = false;
  try {
    for (const s of shots) saved.push({ kind: s.kind, file: await saveImage(app, folder, `${file.basename}-${s.kind}`, "webp", s.data) });
    const cover = (saved.find((s) => s.kind === "desktop") ?? saved[0]).file;
    await app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
      if (!blank(fm)) return;
      fm.cover = `[[${cover.path}]]`;
      fm.screenshots = saved.filter((s) => s.file !== cover).map((s) => `[[${s.file.path}]]`);
      fm.captured = today;
      // 粘贴网址时还不知道标题，先用域名占位；用户改过的标题不动
      const title = str(fm.title);
      const url = cleanUrl(str(fm.url));
      if (pageTitle && (!title || (url && title === hostOf(url)))) fm.title = pageTitle;
      used = true;
    });
  } finally {
    if (!used) for (const s of saved) await app.fileManager.trashFile(s.file).catch(() => undefined);
  }
  return used;
}

/** 用户自己粘贴 / 选的图：存下来当封面，原来的封面挪进截图列表，不删 */
export async function addImage(app: App, folder: string, file: TFile, ext: string, data: ArrayBuffer): Promise<TFile> {
  const img = await saveImage(app, folder, `${file.basename}-own`, ext, data);
  await app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
    const rest = (Array.isArray(fm.screenshots) ? fm.screenshots : [fm.screenshots]).map(str).filter(Boolean);
    const old = str(fm.cover);
    fm.cover = `[[${img.path}]]`;
    fm.screenshots = old && !rest.includes(old) ? [old, ...rest] : rest;
  });
  return img;
}
