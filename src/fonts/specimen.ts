/**
 * 样张图：字体名 + 一两行样例，画成 webp 存进库里当封面（约 20–40KB）。
 * 手机没网、或者在线版本没了，画廊里也还能看出这个字体长什么样。
 */
import { isCjk } from "./sources";

export const DEFAULT_SAMPLE_ZH = "风起时，花落无声。月下独行，山水相映。";
export const DEFAULT_SAMPLE_EN = "The quick brown fox jumps over the lazy dog.";

/** 默认样例：中文字体用中文；等宽字体主要写代码，一律用英文，好横向比较 */
export const sampleFor = (scripts: string[], category = ""): string => (category !== "mono" && isCjk(scripts) ? DEFAULT_SAMPLE_ZH : DEFAULT_SAMPLE_EN);

const W = 960;
const H = 600;

/** 字号缩到一行放得下 */
function fit(ctx: CanvasRenderingContext2D, text: string, family: string, weight: number, max: number, width: number): number {
  let size = max;
  for (; size > 16; size -= 4) {
    ctx.font = `${weight} ${size}px "${family}"`;
    if (ctx.measureText(text).width <= width) break;
  }
  return size;
}

/** 按宽度折行（中文逐字、英文按词） */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, lines: number): string[] {
  const units = /[\u3000-\u9fff\uff00-\uffef]/.test(text) ? Array.from(text) : text.split(/(\s+)/).filter(Boolean);
  const out: string[] = [];
  let cur = "";
  for (const u of units) {
    if (ctx.measureText(cur + u).width > width && cur) {
      out.push(cur.trimEnd());
      cur = u.trimStart();
      if (out.length === lines) return out;
    } else cur += u;
  }
  if (cur && out.length < lines) out.push(cur.trimEnd());
  return out;
}

export async function drawSpecimen(doc: Document, alias: string, title: string, scripts: string[], category = ""): Promise<ArrayBuffer | null> {
  const sample = sampleFor(scripts, category);
  const latin = isCjk(scripts) ? "Aa Bb Cc 0123456789" : "Aa Bb Cc Dd Ee 0123456789";
  await doc.fonts.load(`400 96px "${alias}"`, title + sample + latin).catch(() => []);
  // 不挂进页面的画布；用的字体是在 doc 里注册的，主窗口和弹出窗口里画都一样
  const canvas = createEl("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#f7f6f3";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#151515";
  ctx.textBaseline = "alphabetic";
  const pad = 64;
  const size = fit(ctx, title, alias, 400, 120, W - pad * 2);
  ctx.font = `400 ${size}px "${alias}"`;
  ctx.fillText(title, pad, pad + size * 0.9 + 40);
  ctx.font = `400 40px "${alias}"`;
  ctx.fillStyle = "#333";
  wrap(ctx, sample, W - pad * 2, 2).forEach((line, i) => ctx.fillText(line, pad, 360 + i * 58));
  ctx.font = `400 28px "${alias}"`;
  ctx.fillStyle = "#777";
  ctx.fillText(latin, pad, H - pad + 6);
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/webp", 0.85));
  return blob ? blob.arrayBuffer() : null;
}
