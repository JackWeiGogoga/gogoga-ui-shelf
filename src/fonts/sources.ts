/**
 * 字体从哪来、怎么加载。字体文件一律不进库：笔记里只记来源，看的时候从网上加载。
 *
 * - fontsource：Google Fonts 全部 + 一些别的，英文字体为主，也有思源、站酷等中文字体（已切块）
 * - zeoseven：ZeoSeven Fonts（fonts.zeoseven.com），中文免费字体最全，提供切好块的 CSS
 * - css：任意一个 @font-face 样式表的地址
 * - file：一个字体文件的地址（GitHub 上的会换成 jsDelivr，才能跨域加载）
 * - link：只有官网 / 下载页（不许再分发、或者找不到在线版本的），看样张图
 * - local：系统自带 / 自己装的字体（苹方、微软雅黑…），装了就直接用，没装看样张图
 */
import { requestUrl } from "obsidian";

export type FontSource = "fontsource" | "zeoseven" | "css" | "file" | "link" | "local";
export type Category = "sans" | "serif" | "mono" | "display" | "handwriting" | "";
/** 能不能商用：yes 可以、no 不行（只收藏欣赏）、空 = 没确认，自己看授权 */
export type Commercial = "yes" | "no" | "";

export interface FontInfo {
  title: string;
  /** 字体本身的名字（CSS 里的 font-family） */
  family: string;
  source: FontSource;
  /** fontsource / zeoseven 里的 id */
  fontId: string;
  /** css / file 的地址 */
  fontUrl: string;
  homepage: string;
  license: string;
  licenseUrl: string;
  designer: string;
  category: Category;
  /** zh / en / ja / ko / … */
  scripts: string[];
  weights: number[];
  commercial: Commercial;
}

export type Parsed =
  | { source: "fontsource"; id: string }
  | { source: "zeoseven"; id: string }
  | { source: "css" | "file"; url: string; page: string }
  | { source: "link"; url: string }
  | { source: "local"; name: string }
  | { source: "name"; name: string };

const FONT_EXT = /\.(woff2?|ttf|otf)$/i;

export const slug = (name: string): string =>
  name
    .trim()
    .toLowerCase()
    .replace(/[\s_+]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

/** GitHub 上的文件地址换成 jsDelivr：GitHub 的原始文件不允许别的网页跨域加载字体 */
export function githubToCdn(u: URL): string | null {
  const blob = u.hostname === "github.com" ? /^\/([^/]+)\/([^/]+)\/(?:blob|raw)\/([^/]+)\/(.+)$/.exec(u.pathname) : null;
  const raw = u.hostname === "raw.githubusercontent.com" ? /^\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/.exec(u.pathname) : null;
  const m = blob ?? raw;
  return m ? `https://cdn.jsdelivr.net/gh/${m[1]}/${m[2]}@${m[3]}/${m[4]}` : null;
}

/** GitHub 仓库首页（文件地址也能认出是哪个仓库） */
export function githubRepo(raw: string): string {
  try {
    const u = new URL(raw);
    const m =
      u.hostname === "github.com" ? /^\/([^/]+)\/([^/]+)/.exec(u.pathname)
      : u.hostname === "raw.githubusercontent.com" ? /^\/([^/]+)\/([^/]+)/.exec(u.pathname)
      : u.hostname === "cdn.jsdelivr.net" ? /^\/gh\/([^/]+)\/([^/@]+)/.exec(u.pathname)
      : null;
    return m ? `https://github.com/${m[1]}/${m[2].replace(/\.git$/, "")}` : "";
  } catch {
    return "";
  }
}

/** 用户粘贴的东西是哪种来源 */
export function parseInput(input: string): Parsed | null {
  const s = input.trim();
  if (!s) return null;
  const looksUrl = /^https?:\/\//i.test(s) || /^[\w-]+(\.[\w-]+)+\//.test(s);
  const local = /^local:\s*(.+)$/i.exec(s);
  if (local) return { source: "local", name: local[1].trim() };
  if (!looksUrl) return { source: "name", name: s };
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\./, "");
  const path = decodeURIComponent(u.pathname);
  let m: RegExpExecArray | null;
  if (host === "fonts.google.com" && (m = /^\/specimen\/([^/]+)/.exec(path))) return { source: "fontsource", id: slug(m[1].replace(/\+/g, " ")) };
  if (host === "fontsource.org" && (m = /^\/fonts\/([^/]+)/.exec(path))) return { source: "fontsource", id: slug(m[1]) };
  if (host === "cdn.jsdelivr.net" && (m = /^\/fontsource\/(?:fonts|css)\/(?:@fontsource\/)?([^@/]+)/.exec(path))) return { source: "fontsource", id: m[1] };
  if (host === "fonts.zeoseven.com" && (m = /^\/items\/([\w-]+)/.exec(path))) return { source: "zeoseven", id: m[1] };
  if (host === "fontsapi.zeoseven.com" && (m = /^\/([\w-]+)\//.exec(path))) return { source: "zeoseven", id: m[1] };
  const cdn = githubToCdn(u);
  const url = cdn ?? u.href;
  if (/\.css$/i.test(u.pathname)) return { source: "css", url, page: cdn ? githubRepo(u.href) : "" };
  if (FONT_EXT.test(u.pathname)) return { source: "file", url, page: cdn ? githubRepo(u.href) : "" };
  return { source: "link", url: u.href };
}

const LICENSE_URL: [RegExp, string][] = [
  [/^OFL/i, "https://openfontlicense.org"],
  [/^Apache/i, "https://www.apache.org/licenses/LICENSE-2.0"],
  [/^MIT/i, "https://opensource.org/license/mit"],
  [/^Ubuntu/i, "https://ubuntu.com/legal/font-licence"],
];
export const licenseUrl = (license: string): string => LICENSE_URL.find(([re]) => re.test(license))?.[1] ?? "";

/** 开源授权都允许商用；别的（厂商自己的授权、作者声明）要自己看，不替用户下结论 */
export const commercialOf = (license: string): Commercial =>
  /^(OFL|SIL|Apache|MIT|CC0|CC-BY(?!-NC)(?!.*NC)|BSD|UFL|Ubuntu|IPA|Unlicense|GPL|LGPL|MPL|Arphic)/i.test(license.trim()) ? "yes" : "";

const CATEGORY: [RegExp, Category][] = [
  [/mono|等宽/i, "mono"],
  [/hand|script|手写|书法|毛笔|楷/i, "handwriting"],
  [/sans|黑体|无衬线|round|圆/i, "sans"],
  [/serif|宋|明|衬线/i, "serif"],
  [/display|creative|pixel|创意|展示|像素|标题/i, "display"],
];
export const categoryOf = (raw: string): Category => CATEGORY.find(([re]) => re.test(raw))?.[1] ?? "";

const SCRIPT: [RegExp, string][] = [
  [/chinese-simplified|简体/i, "zh"],
  [/chinese-traditional|chinese-hongkong|繁体|繁體/i, "zh-Hant"],
  [/japanese|日文/i, "ja"],
  [/korean|韩文|韓文/i, "ko"],
  [/^latin$|拉丁/i, "en"],
  [/^cyrillic$|西里尔/i, "ru"],
  [/^greek$|希腊/i, "el"],
  [/^vietnamese$/i, "vi"],
];
const scriptsOf = (items: string[]): string[] => [...new Set(items.flatMap((x) => SCRIPT.filter(([re]) => re.test(x.trim())).map(([, v]) => v)))];
export const isCjk = (scripts: string[]): boolean => scripts.some((x) => /^(zh|ja|ko)/.test(x));

/** 读不到支持哪些文字时，按名字猜：名字里有汉字、或文件名带 CJK / SC / TC 的当中文字体 */
export const guessScripts = (...names: string[]): string[] =>
  names.some((n) => /[\u3400-\u9fff]|CJK|[-_ ](SC|TC|HK|JP)\b/i.test(decodeURIComponent(n))) ? ["zh", "en"] : [];

const WEIGHT_NAMES: Record<string, number> = { thin: 100, hairline: 100, "extra-light": 200, extralight: 200, "ultra-light": 200, light: 300, demilight: 350, regular: 400, normal: 400, text: 400, book: 400, medium: 500, "semi-bold": 600, semibold: 600, "demi-bold": 600, bold: 700, "extra-bold": 800, extrabold: 800, heavy: 900, black: 900 };
const weightOf = (name: string): number | null => (/^\d{3}$/.test(name) ? Number(name) : WEIGHT_NAMES[name.toLowerCase()] ?? null);

async function getText(url: string): Promise<string> {
  const r = await requestUrl({ url, throw: false });
  if (r.status >= 400) throw new Error(`HTTP ${r.status}`);
  return r.text;
}

interface FontsourceMeta {
  id: string;
  family: string;
  subsets: string[];
  weights: number[];
  styles: string[];
  category: string;
  license: string | { type?: string };
  unicodeRange: Record<string, string>;
  variants: Record<string, Record<string, Record<string, { url: Record<string, string> }>>>;
}

const fontsourceMeta = async (id: string): Promise<FontsourceMeta> => {
  const r = await requestUrl({ url: `https://api.fontsource.org/v1/fonts/${encodeURIComponent(id)}`, throw: false });
  if (r.status === 404) throw new Error(`not-found:${id}`);
  if (r.status >= 400) throw new Error(`HTTP ${r.status}`);
  return r.json as FontsourceMeta;
};

const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

/** ZeoSeven 字体页：名称、设计师、类别、授权在 description 里，CSS 用的名字在 __NEXT_DATA__ 里 */
export function parseZeoseven(id: string, html: string): FontInfo {
  const meta = (name: string) => decode(new RegExp(`<meta name="${name}" content="([^"]*)"`).exec(html)?.[1] ?? "");
  const desc = meta("description");
  const name = /收录并提供 (.+?) 字体的/.exec(desc)?.[1] ?? decode(/<title[^>]*>([^<|]+)/.exec(html)?.[1] ?? "").trim();
  const title = name.replace(/\s*\(别名[:：].*?\)\s*/, "").trim();
  // 有的页面没有 description，只有 keywords（"…,由 X 设计,Creative / 创意字体,免费商用字体"）
  const kw = meta("keywords");
  const designer = /由 (.+?) 设计的/.exec(desc)?.[1] ?? /由 ([^,]+?) 设计(?:,|$)/.exec(kw)?.[1] ?? "";
  const kind = /设计的 (.+?) 字体/.exec(desc)?.[1] ?? /设计,([^,]+?)字体/.exec(kw)?.[1] ?? "";
  // 授权：描述里的「通过 X 公开授权」，没有就看正文的「正式法律许可 X」
  const license =
    /通过 (.+?) 公开授权/.exec(desc)?.[1] ??
    /正式法律许可(?:\s|<[^>]+>)*([A-Za-z][\w.+-]*)/.exec(html)?.[1] ??
    /授权[^。]*?(OFL-1\.1|Apache-2\.0|MIT|CC0)/.exec(desc)?.[1] ??
    "";
  let family = title;
  let weights: number[] = [];
  const homepage = `https://fonts.zeoseven.com/items/${id}/`;
  const data = /<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s.exec(html)?.[1];
  if (data) {
    try {
      const s = (JSON.parse(data) as { props?: { pageProps?: { sData?: Record<string, unknown> } } }).props?.pageProps?.sData ?? {};
      if (typeof s.cssfontname === "string" && s.cssfontname) family = s.cssfontname;
      if (typeof s.fonturl === "string") weights = [...new Set(s.fonturl.split(",").map((x) => weightOf(x.trim())).filter((x): x is number => x !== null))].sort((a, b) => a - b);
    } catch {
      /* 页面改版了：只少几个字段 */
    }
  }
  if (!title) throw new Error("zeoseven-parse");
  const plainAll = html.replace(/<[^>]+>/g, "|");
  // 页面上逐项写了「商业使用：允许 / 禁止」，比只看授权名准（「作者声明」这种也能判断）
  const at = plainAll.indexOf("商业使用");
  const verdict = at >= 0 ? /(允许|禁止)/.exec(plainAll.slice(at, at + 400))?.[1] : undefined;
  // 语种在「N 种字重」后面那一行（简体中文 / 拉丁字母 …）；只看这一段，页面下方「随机推荐」里别的字体不算
  const head = plainAll.indexOf("种字重");
  const seg = head >= 0 ? plainAll.slice(head, head + 400).split("载入")[0] : "";
  const scripts = scriptsOf(["简体中文", "繁体中文", "日文", "韩文", "拉丁字母", "西里尔字母", "希腊"].filter((x) => seg.includes(x)));
  return {
    title,
    family,
    source: "zeoseven",
    fontId: id,
    fontUrl: "",
    homepage,
    license,
    licenseUrl: licenseUrl(license),
    designer,
    category: categoryOf(kind),
    scripts: scripts.length ? scripts : guessScripts(title),
    weights,
    commercial: verdict === "允许" ? "yes" : verdict === "禁止" ? "no" : commercialOf(license),
  };
}

/** 这台电脑上装没装这个字体：和几种后备字体比宽度，有一种不同就是装了 */
export function hasLocalFont(family: string): boolean {
  const ctx = createEl("canvas").getContext("2d");
  if (!ctx) return false;
  const text = "mmmmmmmmmmlliWwQq永和九年，暮春之初";
  return ["monospace", "serif", "sans-serif"].some((base) => {
    ctx.font = `72px ${base}`;
    const w = ctx.measureText(text).width;
    ctx.font = `72px "${family}", ${base}`;
    return ctx.measureText(text).width !== w;
  });
}

const localInfo = (name: string): FontInfo => ({ title: name, family: name, source: "local", fontId: "", fontUrl: "", homepage: "", license: "", licenseUrl: "", designer: "", category: "", scripts: guessScripts(name), weights: [], commercial: "" });

/** 网页标题（link 来源取个名字用） */
const pageTitle = (html: string): string => decode(/<title[^>]*>([^<]*)</i.exec(html)?.[1] ?? "").replace(/\s+/g, " ").trim();

async function githubLicense(repo: string): Promise<string> {
  const m = /github\.com\/([^/]+)\/([^/]+)/.exec(repo);
  if (!m) return "";
  const api = `https://api.github.com/repos/${m[1]}/${m[2]}`;
  try {
    const r = await requestUrl({ url: `${api}/license`, throw: false });
    const id = r.status < 400 ? (r.json as { license?: { spdx_id?: string } }).license?.spdx_id ?? "" : "";
    if (id && id !== "NOASSERTION" && id !== "OTHER") return id;
    // GitHub 认不出的（比如授权文件叫 SIL_Open_Font_License_1.1.txt）：看根目录的文件名
    const c = await requestUrl({ url: `${api}/contents`, throw: false });
    const names = c.status < 400 ? (c.json as { name?: string }[]).map((x) => x.name ?? "") : [];
    if (names.some((n) => /OFL|open.?font.?licen[cs]e/i.test(n))) return "OFL-1.1";
    return "";
  } catch {
    return "";
  }
}

/** 第一个 @font-face 里的 font-family */
export const familyIn = (css: string): string => /font-family\s*:\s*(['"]?)([^;'"}]+)\1/i.exec(css)?.[2]?.trim() ?? "";

/** 读出字体信息（收藏时用）。name 是用户自己填的名字，可以空 */
export async function fetchInfo(p: Parsed, name = ""): Promise<FontInfo> {
  const blank = (source: FontSource): FontInfo => ({ title: name, family: name, source, fontId: "", fontUrl: "", homepage: "", license: "", licenseUrl: "", designer: "", category: "", scripts: [], weights: [], commercial: "" });
  if (p.source === "local") return { ...localInfo(p.name), title: name || p.name };
  if (p.source === "name") {
    try {
      return await fetchInfo({ source: "fontsource", id: slug(p.name) }, name);
    } catch (e) {
      // Fontsource 上没有，但这台电脑装了：当本机字体收藏
      if ((e as Error).message.startsWith("not-found:") && hasLocalFont(p.name)) return { ...localInfo(p.name), title: name || p.name };
      throw e;
    }
  }
  if (p.source === "fontsource") {
    const d = await fontsourceMeta(p.id);
    const license = typeof d.license === "string" ? d.license : d.license?.type ?? "";
    return {
      ...blank("fontsource"),
      title: name || d.family,
      family: d.family,
      fontId: d.id,
      homepage: `https://fontsource.org/fonts/${d.id}`,
      license,
      licenseUrl: licenseUrl(license),
      // Fontsource 有时把编程字体归成 sans-serif（如 Cascadia Code）：名字带 Mono / Code 的算等宽
      category: /\b(mono|code)\b/i.test(d.family) ? "mono" : categoryOf(d.category),
      scripts: scriptsOf(d.subsets),
      weights: d.weights,
      commercial: commercialOf(license),
    };
  }
  if (p.source === "zeoseven") {
    const info = parseZeoseven(p.id, await getText(`https://fonts.zeoseven.com/items/${p.id}/`));
    return name ? { ...info, title: name } : info;
  }
  if (p.source === "css") {
    const family = familyIn(await getText(p.url));
    if (!family) throw new Error("no-font-face");
    const license = p.page ? await githubLicense(p.page) : "";
    return { ...blank("css"), title: name || family, family, fontUrl: p.url, scripts: guessScripts(name, family, p.url), homepage: p.page || p.url, license, licenseUrl: licenseUrl(license), commercial: commercialOf(license) };
  }
  if (p.source === "file") {
    const file = decodeURIComponent(p.url.split("/").pop() ?? "").replace(FONT_EXT, "");
    const family = name || file.replace(/[-_](Thin|ExtraLight|Light|DemiLight|Regular|Medium|SemiBold|Bold|ExtraBold|Black|Heavy)$/i, "");
    const weight = weightOf(/[-_](\w+)$/.exec(file)?.[1] ?? "") ?? 400;
    const license = p.page ? await githubLicense(p.page) : "";
    return { ...blank("file"), title: family, family, fontUrl: p.url, scripts: guessScripts(family, p.url), homepage: p.page || p.url, license, licenseUrl: licenseUrl(license), weights: [weight], commercial: commercialOf(license) };
  }
  // 只有链接：取网页标题当名字；GitHub 仓库顺便读授权
  let title = name;
  if (!title) {
    try {
      title = pageTitle(await getText(p.url));
    } catch {
      /* 打不开也能收藏 */
    }
  }
  const repo = githubRepo(p.url);
  const license = repo ? await githubLicense(repo) : "";
  return { ...blank("link"), title: title || new URL(p.url).hostname, family: name, scripts: guessScripts(name || title), homepage: p.url, license, licenseUrl: licenseUrl(license), commercial: commercialOf(license) };
}

/** 把相对地址换成绝对地址（CSS 里的 url(./x.woff2) 相对的是 CSS 文件） */
export function absolutize(css: string, base: string): string {
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (all, _q: string, ref: string) => {
    if (/^(data:|https?:)/i.test(ref)) return all;
    try {
      return `url("${new URL(ref, base).href}")`;
    } catch {
      return all;
    }
  });
}

/** 每个 @font-face 的 font-family 换成别名，免得和主题、系统里同名的字体打架 */
export const aliasCss = (css: string, alias: string): string =>
  css.replace(/@font-face\s*\{[^}]*\}/gi, (block) => block.replace(/font-family\s*:\s*[^;}]+/i, `font-family:"${alias}"`));

export interface FontRef {
  source: FontSource;
  fontId: string;
  fontUrl: string;
  family: string;
  /** 笔记标题：只有链接的字体也拿它去找本机装的同名字体 */
  title?: string;
}

/** 只能用本机装的字体显示（本机字体、只有链接的） */
export const installedOnly = (f: FontRef): boolean => f.source === "local" || f.source === "link";

const formatOf = (url: string): string => ({ woff2: "woff2", woff: "woff", ttf: "truetype", otf: "opentype" })[(/\.(\w+)(?:[?#]|$)/.exec(url)?.[1] ?? "").toLowerCase()] ?? "woff2";

/** 加载用的 CSS（地址都是绝对的，family 还是原名）。只有链接的返回 null */
export async function fetchCss(f: FontRef): Promise<string | null> {
  if (f.source === "fontsource") {
    const d = await fontsourceMeta(f.fontId);
    const faces: string[] = [];
    for (const w of d.weights) {
      const style = d.variants[String(w)]?.normal ?? d.variants[String(w)]?.italic;
      if (!style) continue;
      for (const [subset, v] of Object.entries(style)) {
        const src = v.url.woff2 ?? v.url.woff;
        if (!src) continue;
        const range = d.unicodeRange[subset] ?? d.unicodeRange[`[${subset}]`];
        faces.push(`@font-face{font-family:"${d.family}";font-style:normal;font-display:swap;font-weight:${w};src:url("${src}") format("${formatOf(src)}");${range ? `unicode-range:${range};` : ""}}`);
      }
    }
    return faces.join("\n");
  }
  if (f.source === "zeoseven") {
    const url = `https://fontsapi.zeoseven.com/${f.fontId}/main/result.css`;
    try {
      const css = await getText(url);
      if (!/@font-face/i.test(css)) throw new Error("no-font-face");
      return absolutize(css, url);
    } catch (e) {
      // 有些字体 ZeoSeven 页面上写了地址、实际没有（如 /items/a/ 的 Poppins）：按名字到 Fontsource 再找一次
      if (f.family) {
        const alt = await fetchCss({ ...f, source: "fontsource", fontId: slug(f.family) }).catch(() => null);
        if (alt) return alt;
      }
      throw e;
    }
  }
  if (f.source === "css" && f.fontUrl) return absolutize(await getText(f.fontUrl), f.fontUrl);
  if (f.source === "file" && f.fontUrl) return `@font-face{font-family:"${f.family || "font"}";font-display:swap;src:url("${f.fontUrl}") format("${formatOf(f.fontUrl)}");}`;
  return null;
}

/** 自己项目里用这个字体要写的 CSS（复制按钮） */
export function snippet(f: FontRef): string {
  const fam = `font-family: "${f.family}";`;
  if (f.source === "fontsource") return `@import url("https://cdn.jsdelivr.net/fontsource/css/${f.fontId}@latest/index.css");\n/* 其他字重：把 index.css 换成 700.css 等 */\n${fam}`;
  if (installedOnly(f)) return `font-family: "${f.family || f.title || ""}", sans-serif;\n/* 系统自带 / 本机安装的字体，不用引入；不能打包进项目分发 */`;
  if (f.source === "zeoseven") return `@import url("https://fontsapi.zeoseven.com/${f.fontId}/main/result.css");\n${fam}`;
  if (f.source === "css") return `@import url("${f.fontUrl}");\n${fam}`;
  if (f.source === "file") return `@font-face {\n  font-family: "${f.family}";\n  src: url("${f.fontUrl}") format("${formatOf(f.fontUrl)}");\n  font-display: swap;\n}\n${fam}`;
  return fam;
}
