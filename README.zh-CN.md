# Cindy 的 Multica 工作台

[English](README.md)

一个 [Cindy](https://github.com/makecindy/cindy) 插件，用来处理 [Multica](https://github.com/multica-ai/multica) 看板：在 Cindy 的窗口里看任务、讨论、智能体和自动化，也能从任务直接新建 Cindy 会话。它运行你电脑上的 `multica` 程序，支持 macOS 和 Windows，官方版和自部署版都可以，能做什么由程序自己的帮助决定。

![任务详情、讨论和属性](docs/images/issue.png)

## 能做什么

- **任务**：查看、搜索整个工作区（Cmd/Ctrl + F）、筛选、原位修改、评论并 @ 别人、子任务、依赖、自定义属性、智能体运行和日志。
- **把任务交给 Cindy**：在当前目录、新分支或已有工作树里开发，模型和权限选一次就记住，任务上显示会话的进展。
- **收件箱、项目、智能体、自动化、技能、知识库、机器和工作区**：程序支持哪些就有哪些。
- **程序的全部命令**：没有专门页面的命令，也能用按帮助生成的表单运行。
- **[扩展](docs/multica-extensions.md#multica-扩展)**：用一个 JSON 文件把团队自己的工具加到任务上（目前只支持 macOS）。
- **在对话里**：`multica_read` 和 `multica_update` 两个工具。自己任务的状态、标签等直接改；发评论、改别人的任务、会影响到别人的操作先问你。
- **和 [Cindy 伙伴办公室](https://github.com/Jratil/cindy-office-buddies) 一起用**（0.1.9 之后的版本）：它的看板也启用时，两边的绑定和设置是同一份。

详细说明见[使用说明](docs/using.zh-CN.md)，权限和保存的内容见 [SECURITY.md](SECURITY.md#中文)。

## 安装

需要 macOS 或 Windows、Cindy 0.1.168 或更高版本，以及已登录的 `multica` 程序。

1. 最好从 Cindy 的插件市场安装：打开 **[Multica 工作台](https://share.cindy.app/s/7704wEJzNAB8RGSkjTJ_wAoABcv6tL-r?lang=zh-CN)** 的市场页，或在 Cindy 的「插件」里搜索它。以后有新版，Cindy 会自动更新。
2. 从左侧导航打开「Multica 工作台」，或点窗口右上角它的图标，再点「启用 Multica」。

不用市场也可以：从 [Releases](../../releases) 下载 `multica-workbench-<版本>.cindy`，用 Cindy 打开。这样装的新版要自己更新。

## 参与开发

Node 22 或更高版本，没有依赖。

```sh
npm run build     # 从 src/ 生成 plugin/ 里的页面和脚本
npm test
npm run preview   # 生成 dev/preview.html：用虚构的看板显示窗口，任何浏览器都能打开
```

然后用 Cindy 的插件工具安装 `plugin/` 目录。

| 目录 | 内容 |
| --- | --- |
| `src/multica` | 看板的窗口（`panel`、`areas`、`extensions`）和它背后的服务（`service`） |
| `src/app` | 插件自己的页面和后台 |
| `plugin/node` | Cindy 在插件旁边启动的程序，只有它会运行 `multica`，在 macOS 上放进沙箱。`system` 里每个系统一个文件 |

- [跟上 Multica 的更新](docs/multica-updates.md#跟上-multica-的更新)：官方发新版以后要做什么。
- [放进别的插件](docs/embedding.md#放进别的插件)：Cindy 伙伴办公室就是这样用同一个窗口的。

MIT 许可。非 Multica 官方项目。
