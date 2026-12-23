# Komari Plugin Market

Komari Plugin Market 是 Komari 内置插件市场使用的默认插件目录。插件包仍由插件作者托管，市场目录保存插件元数据、下载地址和 SHA-256 校验值。

Komari Plugin Market is the default catalog used by Komari's built-in plugin market. Plugin packages remain hosted by their authors; this repository stores plugin metadata, download URLs and SHA-256 checksums.

## 目录 / Catalog

生产目录为 [`v1.json`](./v1.json)。每个可安装插件包含以下字段：

The production catalog is [`v1.json`](./v1.json). Each installable plugin contains these fields:

```json
{
  "name": {
    "zh-CN": "Komari 测试插件",
    "en": "Komari Test Plugin"
  },
  "short": "TestPlugin",
  "description": {
    "zh-CN": "一个用于 Komari 的测试插件",
    "en": "A test plugin for Komari"
  },
  "version": "1.0.0",
  "author": "Akizon77",
  "url": "https://github.com/komari-monitor/komari",
  "download": "https://example.com/plugin.zip",
  "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  "komari": ">=1.0.0"
}
```

`name`、`description` 和 `author` 可以是普通字符串，也可以是多语言对象，例如 `{"zh-CN":"...","en":"..."}`。市场会依次尝试精确语言、基础语言和对象中的第一个值。

`name`, `description` and `author` may be strings or i18n objects such as `{"zh-CN":"...","en":"..."}`. The market tries the exact locale, the base language and then the first available value in that order.

`download` 必须是绝对 HTTP(S) URL。`download` 必须指向包含根目录 `komari-plugin.json` 的 Komari 插件 ZIP，`sha256` 必须是该 ZIP 的小写 SHA-256。没有安装包的来源条目可以同时省略 `download` 和 `sha256`。

`download` must be an absolute HTTP(S) URL. It must point to a Komari plugin ZIP containing a root-level `komari-plugin.json`, and `sha256` must be the lowercase SHA-256 digest of that exact ZIP. A source-only entry may omit both `download` and `sha256`.

`komari` 是可选的服务端版本约束（例如 `>=1.0.0`），必须与 `komari-plugin.json` 中的 `komari` 完全一致。服务端只在当前版本满足约束时允许安装该插件；省略时表示兼容任意版本。

`komari` is an optional server version constraint (for example `>=1.0.0`) and must exactly match the `komari` field of `komari-plugin.json`. The server only allows installation when the running version satisfies the constraint; an omitted value means any version is accepted.

目录中的插件必须按 `short` 不区分大小写排序，且不能出现重复的 `short`。

Plugins must be sorted by `short` case-insensitively, and duplicate `short` values are not allowed.

```text
node scripts/check-catalog-order.mjs
```

## 通知渠道调整与 Bark 迁移 / Notification Channels and Bark Migration

市场中的旧官方 `bark-notification-plugin` 已由 `bark-plus` 替换。此调整仅影响 Bark 的市场条目，不会自动卸载已安装插件或删除通知配置；Email、Server酱³、Server酱 Turbo、Telegram 及其他通知渠道保持不变。

The old official `bark-notification-plugin` listing has been replaced by `bark-plus`. Only the Bark market listing changes: installed plugins and notification configurations are not automatically removed. Email, ServerChan3, ServerChan Turbo, Telegram and all other notification channels remain unchanged.

Bark 用户可迁移至 [Bark Plus](https://github.com/hoobnn/komari-plugins/tree/main/bark-plus)。请先备份配置并停用旧 `bark-notification-plugin`，再安装和启用 `bark-plus`，避免两个插件同时注册 `bark` 渠道。`server_url`、`device_key`、`icon`、`level` 字段可复用，但不会由市场自动迁移插件。迁移后请检查新增默认值（包括 `Offline` 事件的重要警告、音量、分组和历史记录），并测试通知。自建服务应使用 HTTPS，特别是启用 Basic Auth 时；HTTP 会明文传输凭据与通知内容。

Bark users can migrate to [Bark Plus](https://github.com/hoobnn/komari-plugins/tree/main/bark-plus). Back up the configuration and disable the old `bark-notification-plugin` before installing and enabling `bark-plus`: both register the `bark` channel and cannot run together. The `server_url`, `device_key`, `icon` and `level` fields can be reused, but the market does not automatically migrate installed plugins. Review the new defaults (including critical alerts for `Offline`, volume, group and archive settings), then test delivery. Use HTTPS for self-hosted servers, especially with Basic Auth; HTTP transmits credentials and notification content in plaintext.

## 提交插件 / Submit a Plugin

请在 [Issue 页面](../../issues/new/choose) 选择对应模板。不要手动拼接字段名称，Action 会按 Issue Form 的固定字段读取内容。

Choose the appropriate bilingual template on the [new issue page](../../issues/new/choose). Do not rename or manually rearrange field headings; the Action reads the fixed Issue Form fields.

### 在 GitHub 中开源的插件 / Open-source GitHub Plugin

只需要填写 GitHub 仓库地址，并确认仓库公开且最新 Release 提供插件包。

Only the GitHub repository URL is required, together with confirmation that the repository is public and its latest Release provides a plugin package.

### 非 GitHub 托管的插件 / Plugin Hosted Outside GitHub

需要填写项目地址、插件包下载地址、插件名称、插件唯一短名称、版本、描述和作者。项目地址和插件包地址不能是 GitHub 托管地址。

Provide the project URL, package download URL, plugin name, unique plugin short name, version, description and author. The project and package URLs must not be GitHub-hosted URLs.

## Release Updates / Release 自动更新

现有 Release 更新工作流每六小时运行一次。它只处理目录中由 GitHub 仓库支持、已有安装包和 SHA-256 的插件，使用仓库地址、最新 Release 标签和当前资源名构造下载地址，并以 GitHub API 资源地址作为后备。下载包通过根 manifest、`short`、版本和 SHA-256 校验后，Action 才会创建 PR。

The existing Release update workflow runs every six hours. It only processes catalog plugins backed by GitHub repositories with an installable package and SHA-256. It constructs a download URL from the repository URL, latest Release tag and current asset name, with the GitHub API asset URL as a fallback. A PR is created only after the package passes root-manifest, `short`, version and SHA-256 checks.

## AI 插件包审核 / AI Package Review

提交插件或检测到 Release 更新后，目录 PR 会自动派发 `Review Plugin Packages` 工作流。该工作流重新下载变更插件包、核对目录中的 SHA-256，然后通过 `openai/codex-action` 让 Codex 直接读取 ZIP 内的完整源码与 manifest，并把中文审核意见更新到 PR 评论中。它不会执行插件代码。对于自动更新 PR（`bot/update-plugin-releases`），若所有变更插件的结构化审核结论均为“可接受”且仅修改 `v1.json`，工作流会自动以 Squash 方式合并；投稿 PR 及非“可接受”结果不会自动合并或拒绝。现有的确定性校验仍是上架流程的依据。

After a plugin submission or Release update creates a catalog PR, the `Review Plugin Packages` workflow downloads the changed packages again, checks their catalog SHA-256 values, and runs Codex through `openai/codex-action` so it can inspect the complete source and manifests inside the ZIPs. It posts a Chinese review comment to the PR. It never executes plugin code. Release update PRs (`bot/update-plugin-releases`) are automatically squash-merged only when every changed plugin receives a structured `🟢 可接受` verdict and only `v1.json` is modified; submission PRs and non-passing reviews are never auto-merged or rejected. Existing deterministic validation remains authoritative.

在组织或仓库设置中配置以下值：

- Secret `OPENAI_API_KEY`：Codex 审核调用所需的 OpenAI API key。
- Secret `OPENAI_BASE_URL`：Responses API 的基础地址。`https://api.openai.com`、`https://api.openai.com/`、`https://api.openai.com/v1`、`https://api.openai.com/v1/` 都会自动补全为 `https://api.openai.com/v1/responses`。
- Variable `OPENAI_MODEL`：可选的 Codex 模型；未设置时使用 Codex 默认模型。

Set the same secret and optional variables at the organization or repository level.

## 审核反馈 / Review feedback

上架 PR 的 AI 结论为“需要人工复核”或“阻止上架”时，机器人会将具体审核意见和完整报告链接同步到原投稿 Issue。投稿人可直接回复说明或修订版本。重复审核更新同一条反馈，后续结论为“可接受”时更新已有反馈。首次通过、审核未完成和无对应投稿的批量更新均不新发 Issue 评论。

Reviews marked for manual review or blocking are mirrored to the original open submission issue with a link to the PR report. Rechecks update one bot comment, including when the verdict changes to acceptable. First-time passes, incomplete reviews and batch release PRs do not create issue comments.
