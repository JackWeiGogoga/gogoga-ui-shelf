/**
 * 等宽字体详情页里的「代码」区块：用这个字体渲染一段带高亮、行号的代码，
 * 可以换语言、明暗、开关连字；下面一行是挑代码字体时最常看的易混字符。
 * 高亮用 Obsidian 自带的 Prism（和代码查看器同一套），颜色由本插件自己定，不跟主题走。
 */
import { loadPrism } from "obsidian";
import { t } from "../i18n";

type PrismToken = string | { type: string; alias?: string | string[]; content: PrismToken | PrismToken[] };
interface PrismLike {
  languages: Record<string, unknown>;
  tokenize(code: string, grammar: unknown): PrismToken[];
}

const SAMPLES: { id: string; label: string; grammar: string; code: string }[] = [
  {
    id: "ts",
    label: "TypeScript",
    grammar: "typescript",
    code: `// Fetch a user and cache the result for 5 minutes
interface User { id: number; name: string; email?: string }

const cache = new Map<number, { at: number; user: User }>();

export async function getUser(id: number): Promise<User | null> {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at <= 5 * 60_000) return hit.user;
  const res = await fetch(\`/api/users/\${id}\`);
  if (res.status !== 200) return null;
  const user = (await res.json()) as User;
  cache.set(id, { at: Date.now(), user });
  return user;
}

const names = [1, 2, 3].map((n) => n * 2).filter((n) => n >= 4 && n != 0);`,
  },
  {
    id: "py",
    label: "Python",
    grammar: "python",
    code: `from dataclasses import dataclass
from typing import Iterable

@dataclass
class Order:
    id: int
    total: float
    paid: bool = False

def unpaid(orders: Iterable[Order], over: float = 0.0) -> list[Order]:
    """Orders that still need paying, biggest first."""
    out = [o for o in orders if not o.paid and o.total >= over]
    return sorted(out, key=lambda o: -o.total)

print(unpaid([Order(1, 9.5), Order(2, 120.0, True)]))  # -> [Order(id=1, ...)]`,
  },
  {
    id: "rs",
    label: "Rust",
    grammar: "rust",
    code: `use std::collections::HashMap;

/// Count words, ignoring case.
fn word_count(text: &str) -> HashMap<String, usize> {
    let mut counts = HashMap::new();
    for word in text.split_whitespace() {
        *counts.entry(word.to_lowercase()).or_insert(0) += 1;
    }
    counts
}

fn main() {
    let counts = word_count("The quick brown fox jumps over the lazy dog");
    match counts.get("the") {
        Some(&n) if n >= 2 => println!("'the' x{n}"),
        _ => println!("rare"),
    }
}`,
  },
];

/** 挑代码字体时最常对比的字符 */
export const CONFUSABLES = "0O oO 1lI| rnm {}[]() == != === !== => -> <= >= && || :: /* */ ~ _ ` ' \"";

let prism: Promise<PrismLike | null> | null = null;
const getPrism = (): Promise<PrismLike | null> => (prism ??= loadPrism().then((p: PrismLike) => p).catch(() => null));

function paint(el: HTMLElement, code: string, p: PrismLike | null, grammar: string): void {
  el.empty();
  const g = p?.languages[grammar];
  if (!p || !g) {
    el.setText(code);
    return;
  }
  const put = (parent: HTMLElement, tok: PrismToken | PrismToken[]) => {
    if (Array.isArray(tok)) {
      tok.forEach((x) => put(parent, x));
      return;
    }
    if (typeof tok === "string") {
      parent.appendText(tok);
      return;
    }
    const alias = Array.isArray(tok.alias) ? tok.alias.join(" ") : (tok.alias ?? "");
    put(parent.createSpan({ cls: `token ${tok.type} ${alias}`.trim() }), tok.content);
  };
  put(el, p.tokenize(code, g));
}

/** 所有示例代码拼在一起（加载字体时把用到的字一起要来） */
export const codeText = (): string => SAMPLES.map((s) => s.code).join("\n") + CONFUSABLES;

/** 画出代码区块；返回根元素（字体加载好后给它设 font-family，里面都继承） */
export function renderCodeSample(parent: HTMLElement, dark: boolean): HTMLElement {
  const root = parent.createDiv({ cls: "usg-font-code" });
  root.toggleClass("is-dark", dark);
  const bar = root.createDiv({ cls: "usg-font-code-bar" });
  const seg = bar.createDiv({ cls: "usg-layout" });
  const view = root.createDiv({ cls: "usg-font-code-view" });
  const gutter = view.createEl("pre", { cls: "usg-font-code-gutter" });
  const code = view.createEl("pre", { cls: "usg-font-code-pre" }).createEl("code");
  const show = (i: number) => {
    const s = SAMPLES[i];
    seg.querySelectorAll("button").forEach((b, k) => b.toggleClass("is-active", k === i));
    gutter.setText(s.code.split("\n").map((_, k) => String(k + 1)).join("\n"));
    code.setText(s.code);
    void getPrism().then((p) => paint(code, s.code, p, s.grammar));
  };
  SAMPLES.forEach((s, i) => seg.createEl("button", { cls: "usg-layout-btn", text: s.label }).addEventListener("click", () => show(i)));
  bar.createDiv({ cls: "usg-grow" });
  const toggle = (label: string, on: boolean, run: (on: boolean) => void) => {
    const b = bar.createEl("button", { cls: "usg-ghost usg-font-code-toggle", text: label });
    b.toggleClass("is-on", on);
    b.setAttr("aria-pressed", String(on));
    b.addEventListener("click", () => {
      const next = !b.hasClass("is-on");
      b.toggleClass("is-on", next);
      b.setAttr("aria-pressed", String(next));
      run(next);
    });
  };
  toggle(t("fonts.ligatures"), true, (on) => root.toggleClass("no-liga", !on));
  toggle(t("fonts.darkCode"), dark, (on) => root.toggleClass("is-dark", on));
  root.createDiv({ cls: "usg-font-code-confuse", text: CONFUSABLES });
  show(0);
  return root;
}
