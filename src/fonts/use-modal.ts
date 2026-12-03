import { Modal, Setting, type App } from "obsidian";
import { t } from "../i18n";
import { listSites } from "../sites/notes";
import { cleanUrl, urlKey } from "../sites/url";

/**
 * 记一条「这个字体用在哪」：网址、文字或「文字 网址」。
 * 网址正好是网站收藏里的某个网站时，存成那篇笔记的链接（详情页里能显示它的截图）。
 */
export class AddUseModal extends Modal {
  private value = "";

  constructor(
    app: App,
    private sitesFolder: string,
    private onDone: (raw: string) => void,
  ) {
    super(app);
  }

  onOpen(): void {
    this.setTitle(t("fonts.usedInAdd"));
    const { contentEl } = this;
    contentEl.createDiv({ cls: "setting-item-description ui-shelf-font-hint", text: t("fonts.usedInHint") });
    const submit = () => {
      const v = this.value.trim();
      if (!v) return;
      const url = cleanUrl(v);
      const key = url ? urlKey(url) : "";
      const site = key ? listSites(this.app, this.sitesFolder).find((s) => urlKey(s.url) === key) : undefined;
      this.close();
      this.onDone(site ? `[[${site.path.replace(/\.md$/, "")}]]` : v);
    };
    new Setting(contentEl).addText((x) => {
      x.setPlaceholder(t("fonts.usedInPlaceholder")).onChange((v) => (this.value = v));
      x.inputEl.addClass("ui-shelf-site-input");
      x.inputEl.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.isComposing) {
          e.preventDefault();
          submit();
        }
      });
      window.setTimeout(() => x.inputEl.focus(), 0);
    });
    new Setting(contentEl).addButton((b) => b.setButtonText(t("sites.save")).setCta().onClick(submit));
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
