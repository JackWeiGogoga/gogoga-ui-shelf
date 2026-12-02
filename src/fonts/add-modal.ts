import { Modal, Notice, Setting, type App, type TFile } from "obsidian";
import { t } from "../i18n";
import type UiShelfPlugin from "../main";
import { addFont } from "./notes";
import { fetchInfo, parseInput } from "./sources";

/** 收藏字体：粘贴字体页链接（或输入名字），读出信息后建笔记 */
export class AddFontModal extends Modal {
  private input = "";
  private name = "";
  private like = "";
  private personal = false;

  constructor(
    app: App,
    private plugin: UiShelfPlugin,
    private onDone?: (file: TFile) => void,
  ) {
    super(app);
  }

  onOpen(): void {
    this.setTitle(t("fonts.add"));
    const { contentEl } = this;
    contentEl.createDiv({ cls: "setting-item-description ui-shelf-font-hint", text: t("fonts.addHint") });
    let status: HTMLElement | null = null;
    let busy = false;
    const submit = async () => {
      if (busy) return;
      const p = parseInput(this.input);
      if (!p) {
        status?.setText(t("fonts.badInput"));
        return;
      }
      busy = true;
      status?.setText(t("fonts.reading"));
      try {
        const info = await fetchInfo(p, this.name.trim());
        if (this.personal) info.commercial = "no";
        const { file, existed } = await addFont(this.app, this.plugin.data.fontsFolder, info, this.like, window.moment().format("YYYY-MM-DD"));
        new Notice(existed ? t("fonts.exists") : t("fonts.added", { name: info.title }));
        this.close();
        this.onDone?.(file);
      } catch (e) {
        const msg = (e as Error).message;
        status?.setText(
          msg.startsWith("not-found:") ? t("fonts.notFound", { name: this.input.trim() })
          : msg === "no-font-face" ? t("fonts.noFontFace")
          : msg === "zeoseven-parse" ? t("fonts.parseFailed")
          : t("fonts.readFailed", { error: msg }),
        );
      } finally {
        busy = false;
      }
    };
    const enter = (el: HTMLInputElement) =>
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.isComposing) {
          e.preventDefault();
          void submit();
        }
      });
    new Setting(contentEl).setName(t("fonts.source")).addText((x) => {
      x.setPlaceholder(t("fonts.sourceHint")).onChange((v) => (this.input = v));
      x.inputEl.addClass("ui-shelf-site-input");
      enter(x.inputEl);
      window.setTimeout(() => x.inputEl.focus(), 0);
    });
    new Setting(contentEl).setName(t("fonts.name")).setDesc(t("fonts.nameDesc")).addText((x) => {
      x.onChange((v) => (this.name = v));
      x.inputEl.addClass("ui-shelf-site-input");
      enter(x.inputEl);
    });
    new Setting(contentEl).setName(t("sites.like")).addText((x) => {
      x.setPlaceholder(t("fonts.likeHint")).onChange((v) => (this.like = v));
      x.inputEl.addClass("ui-shelf-site-input");
      enter(x.inputEl);
    });
    new Setting(contentEl).setName(t("fonts.personal")).setDesc(t("fonts.personalDesc")).addToggle((x) => x.onChange((v) => (this.personal = v)));
    status = contentEl.createDiv({ cls: "setting-item-description" });
    new Setting(contentEl).addButton((b) => b.setButtonText(t("sites.save")).setCta().onClick(() => void submit()));
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
