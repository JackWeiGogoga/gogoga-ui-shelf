# 更新日志

gogoga UI Shelf 每个版本的主要变化都记在这里。格式参照 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循[语义化版本](https://semver.org/lang/zh-CN/)。English: [CHANGELOG.md](CHANGELOG.md).

## [Unreleased]

第一个版本，尚未发布。

### 新增
- 收藏 UI 组件库：内置 shadcn registry、`/r` 索引（AICSS 那种）和 transitions.dev；其他站点可以用来源文件（`<目录>/sources/<id>.source.json`）描述——复用内置类型、映射 JSON 接口或 sitemap，或手写组件清单。
- 每个组件一篇笔记：介绍、免费 / 付费、标签、安装命令和接入说明（样式方案、npm 依赖、前置条件、导出名、必填 props、用法示例）；免费组件的代码缓存在本地——电脑端放在 vault 外面（`~/.gogoga/ui-shelf/<vault 名>/`），几千个小文件不会同步到手机、拖慢手机打开 vault；早先版本写在插件目录里的缓存会自动搬出去。
- 笔记里的实时预览：React / Tailwind / CSS Modules / HTML 组件在沙箱里真实运行，可切换明暗、重放、看代码（左侧可折叠的目录树，也显示 package.json、配置文件等项目文件，这些只供查看、不参与编译也不算依赖；语法高亮、行号、复制；桌面端可以在 VS Code 打开或在 Finder 中显示项目目录或本地副本）、全屏打开按原尺寸查看（整页应用可以铺满窗口：`<html>` 上带 `ui-shelf-fullscreen` 类）；组件库有官方 demo 时用 demo。同步改动了组件时，已经打开的预览会自动刷新。付费组件显示官方页面，从不抓取代码。
- 层级标签（`ui/type`、`ui/scene`、`ui/motion`、`ui/style`）和带中文同义词的词表；规则只在新组件入库时打一次，不覆盖你的修改。
- 组件画廊：实时预览的缩略卡片网格（预览按桌面宽度排版再缩小，卡片里照样能点、能输入）；点卡片标题或底栏，右侧滑出详情抽屉，显示原尺寸预览和操作按钮，↑ / ↓ 切换上一个、下一个。也可以一键切回单列大图。支持搜索（中文类型名也能搜）、按库 / 类型 / 只看免费筛选、整页切换明暗，预览下方可切换变体；预览滚到附近才分批加载。画廊是一个 `.uishelf` 文件，会记住筛选、明暗和视图，可以加快捷方式或复制多份。
- 网站收藏：把喜欢的网站设计存下来，在画廊新增的「网站」页里浏览。可以粘贴网址，也可以用设置里的 Web Clipper 模板在浏览器里收藏。电脑端会自动补上缺的截图（首屏、长图、手机版）并存进库里，也可以自己粘贴或选择图片。每个网站是一篇普通笔记，记着网址、喜欢哪里和标签；`ui/style`、`ui/motion` 和组件通用，另加一组 `ui/page` 表示是什么网站。
- Bases 卡片墙和封面：用官方缩略图，没有的可以按需截图生成（同步后自动截图默认关闭，画廊用不上）。
- 来源文件可以按名字过滤 registry 条目（`use.match`）、从每个组件的 Markdown 文档里取演示（`use.docsIndex`）、按组件指定页面地址（`pages`）、到仓库里补取 registry 没给的文件（`use.repo`）、使用仓库里每个组件的 demo 文件（`use.demoUrl`）。站点断开连接或限流时，网络请求会自动重试。
- 演示代码用站内路径加载的图片等文件（`/avatars/a.jpg`）改为到组件库官网去取，预览里不再显示裂图；来源文件可以用 `assetBase` 指定别的地址。
- shadcn 系组件的预览自带 shadcn 默认主题色，registry 没给时 `bg-background`、`text-muted-foreground` 等也能正常显示。
- 给 agent：`catalog.json`、组件库档案（许可证、价格、安装方式）、附带的 agent skill（可在设置里一键装到 Claude Code）、带进度和修法提示的同步报告，以及只同步 / 检查最近改过的来源文件、检查全部预览、取消运行的命令。
- 英文和简体中文界面；在 Obsidian 1.13+ 的设置搜索里能搜到本插件的设置项。
