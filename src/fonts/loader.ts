/**
 * 把收藏的字体加载进页面，给画廊的卡片和抽屉用。
 *
 * - 每个字体用别名（uis-xxxx）注册，不和主题、系统里同名的字体打架
 * - 加载用的 CSS 在电脑上存到 vault 外面的缓存目录（~/.gogoga/ui-shelf/<库>/fonts/），
 *   下次不用再请求；字体文件本身走浏览器缓存。手机上不存（store 在库里，会跟着同步）
 * - 中文字体是切成小块的（unicode-range），只下载页面上用到的字
 */
import type { Store } from "../core/store";
import { aliasCss, fetchCss, hasLocalFont, installedOnly, type FontRef } from "./sources";

const hash = (s: string): string => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
};

export const refKey = (f: FontRef): string => `${f.source}:${f.fontId || f.fontUrl}`;
export const aliasOf = (f: FontRef): string => `uis-${hash(refKey(f))}`;

const descriptor = (block: string, name: string): string => new RegExp(`(?:^|[;{\\s])${name}\\s*:\\s*([^;}]+)`, "i").exec(block)?.[1]?.trim() ?? "";

/** doc.fonts 是 FontFace 的集合（这版 TypeScript 的类型里没写 add / delete） */
const faceSet = (doc: Document) => doc.fonts as unknown as Set<FontFace>;

/**
 * CSS 里的 @font-face 逐个变成 FontFace 加进 doc.fonts（family 已经是别名）。
 * 带 unicode-range 的分块要等页面上真用到那些字才下载。
 */
function register(doc: Document, css: string): FontFace[] {
  const out: FontFace[] = [];
  for (const block of css.match(/@font-face\s*\{[^}]*\}/gi) ?? []) {
    const family = descriptor(block, "font-family").replace(/^['"]|['"]$/g, "");
    const src = descriptor(block, "src");
    if (!family || !src) continue;
    const opt: FontFaceDescriptors = { display: "swap" };
    const weight = descriptor(block, "font-weight");
    const style = descriptor(block, "font-style");
    const range = descriptor(block, "unicode-range");
    if (weight) opt.weight = weight;
    if (style) opt.style = style;
    if (range) opt.unicodeRange = range;
    try {
      const face = new FontFace(family, src, opt);
      faceSet(doc).add(face);
      out.push(face);
    } catch {
      /* 写法不认识的一条跳过 */
    }
  }
  return out;
}

export class FontLoader {
  private css = new Map<string, Promise<string | null>>();
  /** 每个窗口里注册过的字体（别名 → FontFace） */
  private faces = new Map<Document, Map<string, FontFace[]>>();

  constructor(private store: () => Store | null) {}

  private cachePath(f: FontRef): string | null {
    const s = this.store();
    return s?.external ? s.join(s.base, "fonts", `${hash(refKey(f))}.css`) : null;
  }

  /** 加了别名的 CSS；拿不到（只有链接、网络不通）返回 null，下次再试 */
  private load(f: FontRef): Promise<string | null> {
    const key = refKey(f);
    let p = this.css.get(key);
    if (!p) {
      p = (async () => {
        const store = this.store();
        const path = this.cachePath(f);
        if (store && path && (await store.exists(path))) return store.read(path);
        const raw = await fetchCss(f);
        if (!raw) return null;
        const css = aliasCss(raw, aliasOf(f));
        if (store && path) await store.write(path, css).catch(() => undefined);
        return css;
      })();
      p.catch(() => this.css.delete(key));
      this.css.set(key, p);
    }
    return p;
  }

  /** 能不能显示出来：在线的看地址；本机 / 只有链接的要有名字（电脑上装了才显示得出来） */
  static loadable(f: FontRef): boolean {
    if (installedOnly(f)) return !!(f.family || f.title);
    return f.source === "fontsource" || f.source === "zeoseven" ? !!f.fontId : !!f.fontUrl;
  }

  /**
   * 把字体注册进 doc 并等 text 用到的字加载好。成功返回别名（CSS 里直接用），失败返回 null。
   * weight 不传 = 400。
   */
  async ensure(doc: Document, f: FontRef, text: string, weight = 400, timeout = 60000): Promise<string | null> {
    if (!FontLoader.loadable(f)) return null;
    // 本机字体、只有链接的：电脑上装了就直接用（按字体名、再按标题找），没装返回 null
    if (installedOnly(f)) return [f.family, f.title].find((x): x is string => !!x && hasLocalFont(x)) ?? null;
    let css: string | null;
    try {
      css = await this.load(f);
    } catch {
      return null;
    }
    if (!css) return null;
    const alias = aliasOf(f);
    let set = this.faces.get(doc);
    if (!set) this.faces.set(doc, (set = new Map<string, FontFace[]>()));
    if (!set.has(alias)) set.set(alias, register(doc, css));
    const spec = `${weight} 32px "${alias}"`;
    try {
      const faces = await Promise.race([doc.fonts.load(spec, text || "A"), new Promise<FontFace[]>((_, no) => window.setTimeout(() => no(new Error("timeout")), timeout))]);
      return faces.length ? alias : null;
    } catch {
      return null;
    }
  }

  /** 插件卸载：移除注册过的字体 */
  dispose(): void {
    for (const [doc, set] of this.faces) for (const list of set.values()) for (const face of list) faceSet(doc).delete(face);
    this.faces.clear();
  }
}
