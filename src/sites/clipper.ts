import { sitesRoot } from "./notes";

/**
 * Obsidian Web Clipper 的模板：建出来的笔记和「收藏网站」建的字段一样。
 * 用户在 Web Clipper 设置里导入（粘贴这段 JSON）。like 留空，剪藏时在弹窗里写；
 * cover / screenshots 留空，电脑上的 Obsidian 会补截图。正文写网址、不能留空，原因同 notes.ts 的 addSite。
 */
export function clipperTemplate(folder: string): string {
  const prop = (name: string, value: string, type: string) => ({ name, value, type });
  return JSON.stringify(
    {
      schemaVersion: "0.1.0",
      name: "UI Shelf website",
      behavior: "create",
      noteContentFormat: "{{url}}",
      properties: [
        prop("type", "site", "text"),
        prop("title", "{{title}}", "text"),
        prop("url", "{{url}}", "text"),
        prop("created", '{{date|date:"YYYY-MM-DD"}}', "date"),
        prop("like", "", "text"),
        prop("tags", "", "multitext"),
        prop("cover", "", "text"),
        prop("screenshots", "", "multitext"),
      ],
      triggers: [],
      noteNameFormat: "{{title}}",
      path: sitesRoot(folder),
    },
    null,
    2,
  );
}
