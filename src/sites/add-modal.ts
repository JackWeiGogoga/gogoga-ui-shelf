import { Modal, Notice, Setting, type App, type TFile } from "obsidian";
import { t } from "../i18n";
import type UiShelfPlugin from "../main";
import { addSite } from "./notes";
import { cleanUrl } from "./url";

/** 粘贴网址收藏：网址 + 一句喜欢哪里 */
export class AddSiteModal extends Modal {
  private url = "";
  private like = "";

  constructor(
    app: App,
    private plugin: UiShelfPlugin,
    private onDone?: (file: TFile) => void,
  ) {
    super(app);
  }

  onOpen(): void {
    this.setTitle(t("sites.add"));
    const { contentEl } = this;
    let status: HTMLElement | null = null;
    let busy = false;
    const submit = async () => {
      if (busy) return;
      const url = cleanUrl(this.url);
      if (!url) {
        status?.setText(t("sites.badUrl"));
        return;
      }
      busy = true;
      try {
        const { file, existed } = await addSite(this.app, this.plugin.data.sitesFolder, url, this.like, window.moment().format("YYYY-MM-DD"));
        new Notice(existed ? t("sites.exists") : t("sites.added"));
        this.close();
        this.onDone?.(file);
      } catch (e) {
        status?.setText((e as Error).message);
      } finally {
        busy = false;
      }
    };
    const enter = (el: HTMLInputElement) =>
      el.addEventListener("keydown", (e) => {
        // 输入法选字时的回车不算提交
        if (e.key === "Enter" && !e.isComposing) {
          e.preventDefault();
          void submit();
        }
      });
    new Setting(contentEl).setName(t("sites.url")).addText((x) => {
      x.setPlaceholder("https://…").onChange((v) => (this.url = v));
      x.inputEl.addClass("ui-shelf-site-input");
      enter(x.inputEl);
      window.setTimeout(() => x.inputEl.focus(), 0);
    });
    new Setting(contentEl).setName(t("sites.like")).addText((x) => {
      x.setPlaceholder(t("sites.likeHint")).onChange((v) => (this.like = v));
      x.inputEl.addClass("ui-shelf-site-input");
      enter(x.inputEl);
    });
    status = contentEl.createDiv({ cls: "setting-item-description" });
    new Setting(contentEl).addButton((b) => b.setButtonText(t("sites.save")).setCta().onClick(() => void submit()));
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
