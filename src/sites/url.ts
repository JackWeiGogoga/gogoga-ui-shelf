/** 网址整理和去重。不依赖 obsidian，能脱离 Obsidian 测。 */

const TRACKING = /^(utm_.+|fbclid|gclid|dclid|msclkid|mc_cid|mc_eid|igshid|spm)$/i;

/** 用户粘贴的文字 → 能打开的网址；不是 http(s) 网址返回 null。去掉账号密码和跟踪参数，保留 # 后面（单页应用靠它定位） */
export function cleanUrl(raw: string): string | null {
  const text = raw.trim();
  if (!text || /\s/.test(text)) return null;
  // 「localhost:3000」「example.com:8080」里的冒号是端口，不是协议
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) && !/^[^/:]+:\d+(?:[/?#]|$)/.test(text);
  let u: URL;
  try {
    u = new URL(hasScheme ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (!hasScheme && !u.hostname.includes(".") && u.hostname !== "localhost") return null;
  u.username = "";
  u.password = "";
  for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
  return u.href;
}

/** 判断「是不是同一个页面」用的键：忽略协议、www、结尾斜杠、参数顺序和普通锚点 */
export function urlKey(url: string): string {
  const clean = cleanUrl(url);
  if (!clean) return "";
  const u = new URL(clean);
  u.searchParams.sort();
  const route = /^#!?\//.test(u.hash) ? u.hash : "";
  return `${u.host.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}${u.search}${route}`;
}

/** 显示用的域名 */
export function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** 新笔记的文件名：域名 + 路径，如 linear.app、stripe.com-payments */
export function nameFor(url: string): string {
  const u = new URL(url);
  let path = u.pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    /* 网址里有不完整的 %xx：用原样的路径 */
  }
  const tail = path.split("/").filter(Boolean).join("-");
  return [hostOf(url), tail].filter(Boolean).join("-").slice(0, 80);
}
