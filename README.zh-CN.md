# Gloaming Reader

[English](./README.md) | 简体中文

**Gloaming Reader（书灯阅读）** 是一个 AI 原生英文阅读环境。导入自己的 EPUB，在安静的阅读器里读真实英文；遇到生词、长句或读不懂的段落时，帮助就在当前页面。

[在线体验](https://gloaming.zhaoguiyang.com/) · [快速开始](#快速开始) · [自部署](#自部署)

<img src="./docs/images/reader.png" width="720" alt="Gloaming Reader 阅读界面">

## 为什么做 Gloaming

读真实英文，卡住的地方通常很固定：一个生词、一个长句，或者每个词都认识但整段没读懂。很多工具会让你跳出页面、把文字复制到别处，或者把阅读变成背单词。

Gloaming 把书留在眼前。帮助只在需要时出现，不需要时就消失。

```text
选择真实英文 → 打开阅读 → 遇到语言障碍 → 获得上下文帮助 → 继续阅读
```

## 功能

- **书自己带** — 上传 EPUB，用标签整理，搜索书架，下次接着读；没有内置书库。
- **点词就查** — 音标、释义、当前书里的用法，不跳出阅读页。
- **双语对照** — 整段读不动时逐句翻译；读完关掉，回到原文。
- **页内 AI** — 针对当前句子或段落提问，上下文一起带上，不用复制粘贴。
- **读或听** — TTS 逐词高亮，眼睛累了或通勤时接着读。
- **可自部署** — 一个 Next.js 应用加可选 worker，书和数据放在自己控制的存储里。

<img src="./docs/images/reader-lookup.png" width="720" alt="Gloaming Reader 点词查义">

## 快速开始

环境要求：Node.js 24+、pnpm 10+、Docker（可选，用于本地 Postgres 和 Redis）。

```bash
git clone https://github.com/zguiyang/gloaming-reader.git
cd gloaming-reader

pnpm compose:init
docker compose up -d

cp .env.example .env
# 设置 BETTER_AUTH_SECRET、FRONTEND_URL，以及你要用的存储/服务商配置
pnpm install
pnpm db:migrate

pnpm dev        # Next.js → http://localhost:3000
pnpm dev:jobs   # BullMQ worker，另开一个终端
```

完整的本地运行说明（含存储和服务商配置）见 [`docs/LOCAL_RUN.md`](./docs/LOCAL_RUN.md)。

## 技术栈

| 层          | 技术                                                                 |
| ----------- | -------------------------------------------------------------------- |
| 应用        | Next.js（仓库根）— UI、`/api/*` Route Handlers、Better Auth、Drizzle |
| Jobs        | 同包 BullMQ worker（`jobs/`）                                        |
| 数据        | PostgreSQL、Redis、S3 兼容对象存储                                   |
| 契约 / i18n | `shared/`、`i18n/`；数据库 schema 在 `server/db`                     |

仓库根是单包 pnpm 工程，不是多包 workspace。

## 自部署

默认部署形态是一个 Next.js 应用加可选 jobs worker；Postgres、Redis、对象存储使用外部服务。当前部署说明见 [`docs/deployment.md`](./docs/deployment.md)。

## 状态与限制

- 早期版本，接口和界面可能变化。
- 没有内置书库，需要自己上传 EPUB。
- AI 和 TTS 功能可能需要配置服务商。
- 采用 GNU Affero 通用公共许可证 v3.0 或更高版本（见下文）。

## 许可证

Gloaming Reader 使用 [GNU Affero 通用公共许可证 v3.0 或更高版本](./LICENSE)。

- 可以自托管、修改和再分发，包括商业使用。
- 如果修改后通过网络向他人提供服务，AGPL 要求向这些用户提供修改后的相应源码。
- 官方托管服务 https://gloaming.zhaoguiyang.com/ 是最省事的使用方式；自托管免费。

Copyright (C) 2025–2026 zguiyang。见 [NOTICE](./NOTICE)。

## 参与贡献

欢迎提 Issue 和 PR。较大的改动请先开 Issue 对齐范围。项目约定见 [`AGENTS.md`](./AGENTS.md)，视觉规范见 [`DESIGN.md`](./DESIGN.md)。

## 链接

- 在线体验：https://gloaming.zhaoguiyang.com/
- 源码：https://github.com/zguiyang/gloaming-reader
