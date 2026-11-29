/**
 * 给网站截图（只在电脑上）：在看不见的 <webview> 里打开网页，用 DevTools 协议截首屏、长图和手机版。
 *
 * - 独立的临时会话，不带用户的登录状态，截完就清空
 * - 静音；拒绝权限请求、对话框、下载和新窗口
 * - 遇到错误页、人机验证页就算失败，不存也不绕过
 * webview 要放在视口里（几乎透明、垫在界面下面）：Chromium 不画看不见的网页，截图会一直等新的一帧。
 * 透明度 0 也算看不见（styles.css 里是 0.01）；另外开着低画质的 screencast，静止的网页也会出帧。
 */
import { Platform } from "obsidian";
import type { ShotKind } from "./notes";

const PARTITION = "ui-shelf-sites"; // 不带 persist: 前缀 = 只在内存里
const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };
/** 长图最高截到这里：webp 一边最长 16383，再长体积也太大 */
const MAX_FULL = 12000;
const QUALITY = 80;

interface Debugger {
  attach(version: string): void;
  detach(): void;
  isAttached(): boolean;
  sendCommand(method: string, params?: Record<string, unknown>): Promise<unknown>;
  on(event: "message", fn: (e: unknown, method: string, params: { sessionId?: number }) => void): void;
}
interface GuestContents {
  debugger: Debugger;
  setAudioMuted(muted: boolean): void;
}
interface GuestSession {
  setPermissionRequestHandler(fn: (wc: unknown, permission: string, done: (ok: boolean) => void) => void): void;
  removeAllListeners(event: string): void;
  on(event: "will-download", fn: (e: unknown, item: { cancel(): void }) => void): void;
  clearStorageData(): Promise<void>;
  clearCache(): Promise<void>;
}
interface Remote {
  webContents: { fromId(id: number): GuestContents | undefined };
  session: { fromPartition(name: string): GuestSession };
}
type Webview = HTMLElement & { getWebContentsId(): number };

function remote(): Remote | null {
  if (!Platform.isDesktopApp) return null;
  try {
    const req = (window as unknown as { require?: (id: string) => unknown }).require;
    return (req?.("electron") as { remote?: Remote } | undefined)?.remote ?? null;
  } catch {
    return null;
  }
}

export const canCapture = (): boolean => !!remote();

export interface SiteShots {
  title: string;
  shots: { kind: ShotKind; data: ArrayBuffer }[];
}

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

function toBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

/** 一路滚到底再回到顶部：触发懒加载的图片和「滚到才出现」的动画 */
const SCROLL_THROUGH = `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const root = document.documentElement;
  for (let y = 0, n = 0; y < Math.min(root.scrollHeight, ${MAX_FULL}) && n < 24; y += 600, n++) { window.scrollTo({ top: y, behavior: "instant" }); await wait(150); }
  window.scrollTo({ top: 0, behavior: "instant" });
  await wait(700);
  return root.scrollHeight;
})()`;

/**
 * 滚到 y，等位置真的不动了，返回停在哪。
 * 很多网站开着平滑滚动（还可能写了 !important），不指定 instant 的话截图时页面还在动，拼出来就错位。
 */
const scrollTo = (y: number) => `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  window.scrollTo({ top: ${y}, left: 0, behavior: "instant" });
  await wait(300);
  for (let last = NaN, n = 0; n < 20 && last !== scrollY; n++) { last = scrollY; await wait(100); }
  return Math.round(scrollY);
})()`;

/**
 * 在首屏记下固定 / 粘性定位的元素和它们的位置。之后滚动了它还停在原处，就是跟着屏幕走的
 * （导航栏、侧栏、横幅、悬浮按钮），从第二屏起藏掉，不然长图每屏都有一份、还盖住正文。
 * 用单独的样式表加 !important：有的网站用脚本或过渡动画把元素又显示出来，直接改行内样式会被盖掉。
 */
const MARK_FIXED = `(() => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync("[data-ui-shelf-hide], [data-ui-shelf-hide] * { visibility: hidden !important; opacity: 0 !important; transition: none !important; animation: none !important; }");
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  window.__uiShelfTops = new Map();
  for (const el of document.body.querySelectorAll("*")) {
    const pos = getComputedStyle(el).position;
    if (pos === "fixed" || pos === "sticky") window.__uiShelfTops.set(el, el.getBoundingClientRect().top);
  }
})()`;

const HIDE_FIXED = `(async () => {
  for (const el of document.body.querySelectorAll("*")) {
    if (el.hasAttribute("data-ui-shelf-hide")) continue;
    const pos = getComputedStyle(el).position;
    if (pos !== "fixed" && pos !== "sticky") continue;
    const box = el.getBoundingClientRect();
    if (!box.width || !box.height) continue;
    const wide = box.width >= innerWidth * 0.8;
    if (pos === "fixed") {
      // 铺满屏幕又没有文字的是背景，留着
      if (wide && box.height >= innerHeight * 0.8 && !el.textContent.trim()) continue;
    } else {
      // 粘性的大画面（边滚边讲的那种）是内容，留着；在首屏就有、滚了还在原处的，或者贴着顶的矮条才藏
      if (wide && box.height >= innerHeight * 0.6) continue;
      const top = window.__uiShelfTops?.get(el);
      const follows = top !== undefined && top < innerHeight && Math.abs(top - box.top) < 2;
      const bar = wide && box.height < 160 && Math.abs(box.top) < 2;
      if (!follows && !bar) continue;
    }
    el.setAttribute("data-ui-shelf-hide", "");
  }
  await new Promise((r) => setTimeout(r, 120));
  return Math.round(scrollY);
})()`;

/**
 * 长图：一屏一屏滚下去截，再拼起来。
 * webview 里不能用 captureBeyondViewport——视口以外不会画，截出来是开头那一段反复拼到底（实测）。
 */
async function stitch(
  height: number,
  page: { go(y: number): Promise<number>; mark(): Promise<unknown>; hide(): Promise<number>; at(): Promise<number>; shot(): Promise<ArrayBuffer> },
): Promise<ArrayBuffer> {
  const canvas = createEl("canvas");
  canvas.width = DESKTOP.width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No canvas");
  let covered = 0;
  while (covered < height) {
    let at = await page.go(covered);
    if (covered === 0) await page.mark();
    // 藏掉固定元素可能让页面挪一点：以藏完后的位置为准
    else at = await page.hide();
    // 滚不动了（页面自己接管了滚动），或者跳过了一截：到此为止，不拼出错位的图
    if (covered > 0 && (at > covered || at + DESKTOP.height <= covered)) break;
    // 截完再看一眼：截的时候页面又动了，这张和记下的位置对不上，重截
    let data = await page.shot();
    for (let tries = 0, now = await page.at(); now !== at; now = await page.at()) {
      if (++tries > 3) throw new Error("The page keeps scrolling by itself");
      at = now;
      data = await page.shot();
    }
    if (covered > 0 && (at > covered || at + DESKTOP.height <= covered)) break;
    const bitmap = await createImageBitmap(new Blob([data], { type: "image/png" }));
    ctx.drawImage(bitmap, 0, at);
    bitmap.close();
    covered = at + DESKTOP.height;
  }
  let out = canvas;
  if (covered < height) {
    out = createEl("canvas");
    out.width = DESKTOP.width;
    out.height = covered;
    out.getContext("2d")?.drawImage(canvas, 0, 0);
  }
  const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, "image/webp", QUALITY / 100));
  if (!blob) throw new Error("Could not save the full page");
  return blob.arrayBuffer();
}

export async function captureSite(url: string, signal: AbortSignal): Promise<SiteShots> {
  const r = remote();
  if (!r) throw new Error("Screenshots need the desktop app");

  let onAbort = () => {};
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(new Error("cancelled"));
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  });
  aborted.catch(() => undefined);
  /** 等一步，超时或被中断就报错，错误里写明是哪一步 */
  const step = <T>(p: Promise<T>, ms: number, what: string): Promise<T> => {
    let timer = 0;
    const late = new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => reject(new Error(`${what}: timed out after ${Math.round(ms / 1000)}s`)), ms);
    });
    return Promise.race([p, late, aborted]).finally(() => window.clearTimeout(timer));
  };

  const ses = r.session.fromPartition(PARTITION);
  ses.setPermissionRequestHandler((_wc, _permission, done) => done(false));
  ses.removeAllListeners("will-download");
  ses.on("will-download", (_e, item) => item.cancel());

  const stage = document.body.createDiv({ cls: "ui-shelf-site-stage" });
  const view = document.createElement("webview") as Webview;
  view.setAttribute("partition", PARTITION);
  view.setAttribute("webpreferences", "disableDialogs=yes,backgroundThrottling=no");
  view.setAttribute("src", "about:blank");
  let dbg: Debugger | null = null;
  try {
    const ready = new Promise<void>((resolve) => view.addEventListener("dom-ready", () => resolve(), { once: true }));
    stage.appendChild(view);
    await step(ready, 20000, "Opening a page");
    const guest = r.webContents.fromId(view.getWebContentsId());
    if (!guest) throw new Error("Could not open a page");
    guest.setAudioMuted(true);
    const d = guest.debugger;
    dbg = d;
    d.attach("1.3");
    const send = <T = unknown>(method: string, params: Record<string, unknown> = {}, ms = 30000): Promise<T> => step(d.sendCommand(method, params) as Promise<T>, ms, method);
    d.on("message", (_e, method, params) => {
      if (method === "Page.screencastFrame") void d.sendCommand("Page.screencastFrameAck", { sessionId: params.sessionId }).catch(() => undefined);
      if (method === "Page.javascriptDialogOpening") void d.sendCommand("Page.handleJavaScriptDialog", { accept: false }).catch(() => undefined);
    });
    const run = async <T>(expression: string, ms = 15000): Promise<T> =>
      (await send<{ result: { value: T } }>("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, ms)).result.value;
    const size = (s: { width: number; height: number }, mobile: boolean) =>
      send("Emulation.setDeviceMetricsOverride", { ...s, deviceScaleFactor: mobile ? 2 : 1, mobile });
    const shot = async (params: Record<string, unknown> = {}): Promise<ArrayBuffer> =>
      toBuffer((await send<{ data: string }>("Page.captureScreenshot", { format: "webp", quality: QUALITY, ...params }, 20000)).data);

    await send("Page.enable");
    await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.open = () => null;" });
    await send("Emulation.setScrollbarsHidden", { hidden: true });
    await size(DESKTOP, false);
    const nav = await send<{ errorText?: string }>("Page.navigate", { url });
    if (nav.errorText) throw new Error(nav.errorText);
    // 有的页面一直不触发 load（长连接、卡住的资源）：等够时间就按现在的样子截
    for (const end = Date.now() + 15000; Date.now() < end; await step(sleep(300), 5000, "Loading")) {
      if ((await run<string>("document.readyState")) === "complete") break;
    }
    await step(sleep(2500), 10000, "Loading");
    const page = await run<{ title: string; status: number; href: string }>(
      `({ title: document.title.trim(), href: location.href, status: performance.getEntriesByType("navigation")[0]?.responseStatus ?? 0 })`,
    );
    if (page.status >= 400) throw new Error(`HTTP ${page.status}`);
    if (!/^https?:/.test(page.href)) throw new Error("The page did not open");
    if (/^(just a moment|attention required|请稍候|安全验证|人机验证)/i.test(page.title)) throw new Error("The site asks for a human check");

    await send("Page.startScreencast", { format: "jpeg", quality: 10, maxWidth: 320, maxHeight: 320, everyNthFrame: 1 });
    const shots: SiteShots["shots"] = [{ kind: "desktop", data: await shot() }];
    // 长图和手机版截不出来也没关系，有首屏就算成功；被中断除外
    const extra = async (kind: ShotKind, take: () => Promise<ArrayBuffer>) => {
      try {
        shots.push({ kind, data: await take() });
      } catch (e) {
        if (signal.aborted) throw e;
        console.warn("[ui-shelf]", kind, "screenshot of", url, (e as Error).message);
      }
    };
    // 先截手机版：长图会藏掉固定的导航栏
    await extra("mobile", async () => {
      await size(MOBILE, true);
      await run(`window.scrollTo({ top: 0, behavior: "instant" })`);
      await step(sleep(1500), 10000, "Mobile layout");
      return shot();
    });
    await extra("full", async () => {
      await size(DESKTOP, false);
      await step(sleep(800), 10000, "Desktop layout");
      const height = Math.min(MAX_FULL, Math.max(DESKTOP.height, await run<number>(SCROLL_THROUGH, 20000)));
      return stitch(height, {
        go: (y) => run<number>(scrollTo(y)),
        mark: () => run(MARK_FIXED),
        hide: () => run<number>(HIDE_FIXED),
        at: () => run<number>("Math.round(scrollY)"),
        shot: () => shot({ format: "png" }),
      });
    });
    const order: ShotKind[] = ["desktop", "full", "mobile"];
    shots.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
    return { title: page.title, shots };
  } finally {
    signal.removeEventListener("abort", onAbort);
    try {
      if (dbg?.isAttached()) dbg.detach();
    } catch {
      /* 网页已经没了 */
    }
    stage.remove();
    void ses.clearStorageData().catch(() => undefined);
    void ses.clearCache().catch(() => undefined);
  }
}
