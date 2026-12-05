# Gloaming Reader

[简体中文](./README.zh-CN.md) | English

**Gloaming Reader（书灯阅读）** is an AI-native English reading environment. Bring your own EPUB, read in a calm, book-like reader, and get help in context when a word, sentence, or paragraph blocks you.

[Live demo](https://gloaming.zhaoguiyang.com/) · [Quick start](#quick-start) · [Self-hosting](#self-hosting)

<img src="./docs/images/reader.png" width="720" alt="Gloaming Reader reading view">

## Why Gloaming

Reading authentic English usually breaks at the same points: an unknown word, a long sentence, or a paragraph you understand word by word but not as a whole. Most tools make you leave the page, copy text elsewhere, or turn reading into a vocabulary drill.

Gloaming keeps the book in front of you. Help appears where meaning breaks down, and disappears when you no longer need it.

```text
Choose authentic English → Read → Contextual help when stuck → Keep reading
```

## Features

- **Bring your own books** — upload EPUB files, organize them with tags, search your shelf, and continue where you left off. There is no built-in book catalog.
- **Tap to look up** — see pronunciation, definitions, and how a word is used in the current book without leaving the page.
- **Bilingual mode** — turn on sentence-by-sentence translation for a dense paragraph, then turn it off and return to the original.
- **In-page AI** — ask about the sentence or paragraph you are reading; the surrounding context comes with it, so you do not need to copy and paste.
- **Read or listen** — use TTS with word-level highlight when your eyes are tired or you are on the move.
- **Self-hosted** — one Next.js app plus an optional worker; books and data stay in storage you control.

<img src="./docs/images/reader-lookup.png" width="720" alt="Contextual lookup in Gloaming Reader">

## Quick start

Requirements: Node.js 24+, pnpm 10+, Docker (optional, for local Postgres and Redis).

```bash
git clone https://github.com/zguiyang/gloaming-reader.git
cd gloaming-reader

pnpm compose:init
docker compose up -d

cp .env.example .env
# Set BETTER_AUTH_SECRET, FRONTEND_URL, and the storage/provider values you use
pnpm install
pnpm db:migrate

pnpm dev        # Next.js at http://localhost:3000
pnpm dev:jobs   # BullMQ worker, in a second terminal
```

The full local runbook, including storage and provider configuration, is in [`docs/LOCAL_RUN.md`](./docs/LOCAL_RUN.md).

## Tech stack

| Layer            | Tech                                                                         |
| ---------------- | ---------------------------------------------------------------------------- |
| App              | Next.js at the repo root — UI, `/api/*` Route Handlers, Better Auth, Drizzle |
| Jobs             | BullMQ worker in the same package (`jobs/`)                                  |
| Data             | PostgreSQL, Redis, S3-compatible object storage                              |
| Contracts / i18n | `shared/`, `i18n/`; database schema in `server/db`                           |

The repo is a single pnpm package, not a multi-package workspace.

## Self-hosting

The default deployment is one Next.js app plus an optional jobs worker, with Postgres, Redis, and object storage provided externally. See [`docs/deployment.md`](./docs/deployment.md) for the current deployment notes.

## Status and limits

- Early access. APIs and product surfaces may change.
- No built-in book library; you upload your own EPUB files.
- AI and TTS features may require provider configuration.
- Open source under the GNU Affero General Public License v3.0 or later (see below).

## License

Gloaming Reader is licensed under the [GNU Affero General Public License v3.0 or later](./LICENSE).

- You can self-host, modify, and redistribute it, including for commercial use.
- If you modify it and make it available to others over a network, the AGPL requires you to offer those users the corresponding source.
- The official hosted service at https://gloaming.zhaoguiyang.com/ is the easiest way to use it; self-hosting is free.

Copyright (C) 2025–2026 zguiyang. See [NOTICE](./NOTICE).

## Contributing

Issues and pull requests are welcome. For larger changes, open an issue first so we can agree on the scope. Project conventions are documented in [`AGENTS.md`](./AGENTS.md) and [`DESIGN.md`](./DESIGN.md).

## Links

- Live demo: https://gloaming.zhaoguiyang.com/
- Source: https://github.com/zguiyang/gloaming-reader
