# SnokCode AI — One USB. Any Model.

> **Snok Code AI** is a fully portable AI coding studio by **[SnokOS](https://github.com/SnokOS)**. Run a complete agent workspace from a USB drive or any folder — no global installation required. Connect multiple accounts and models from the same provider, use multiple Custom API endpoints, discover free models automatically when selecting a provider, and let **Auto:FREE** pick the best free model automatically.

> **Build The Future With SnokOS.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](SnokCode/LICENSE)
[![Version](https://img.shields.io/badge/version-6.2.0-3B6EF5.svg)](SnokCode/package.json)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20Linux%20%7C%20macOS-lightgrey.svg)]()
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22-339933.svg)](https://nodejs.org/)
[![Made by SnokOS](https://img.shields.io/badge/made%20by-SnokOS-3B6EF5.svg)](https://snokos.github.io/SnokOS/)

> **Website:** [snokos.github.io/SnokOS](https://snokos.github.io/SnokOS/).
> **GitHub:** [github.com/SnokOS](https://github.com/SnokOS) ·.
> **Repository:** [github.com/SnokOS/SnokCode_AI](https://github.com/SnokOS/SnokCode_AI).

> **Watch the setup & demo video:** [https://www.youtube.com/@SnokOS](https://www.youtube.com/@SnokOS)

[![SnokCode AI Demo](https://github.com/SnokOS/SnokCode_AI/blob/main/SnokCode/docs/images/Snok_Code_AI_One_USB_Any_Model.png)](https://youtu.be/xPfZyV20_RY)

---

## Table of Contents

- [Overview](#overview)
- [Gallery](#gallery)
- [What's New in 6.2](#whats-new-in-62)
- [What's New in 6.1](#whats-new-in-61)
- [Key Features](#key-features)
- [Supported Providers](#supported-providers)
- [Quick Start](#quick-start)
- [Project Structure](#project-structure)
- [AI Providers, Accounts & Models](#ai-providers-accounts--models)
- [Auto:FREE](#autofree)
- [Sessions, Favorites & Sub-Conversations](#sessions-favorites--sub-conversations)
- [Projects, Files & Navigation](#projects-files--navigation)
- [Queued Messages](#queued-messages)
- [Notifications & Sounds](#notifications--sounds)
- [Media Preview & Image Editor](#media-preview--image-editor)
- [Language Detection & Writing Direction](#language-detection--writing-direction)
- [Slash Commands & /DH](#slash-commands--dh)
- [Appearance](#appearance)
- [Local Models & Downloads](#local-models--downloads)
- [Version Management & Updates](#version-management--updates)
- [Skills & Snok Agent AI Team](#skills--snok-agent-ai-team)
- [Data Manager (Import / Export)](#data-manager-import--export)
- [Configuration & Data](#configuration--data)
- [Security & Privacy](#security--privacy)
- [Development & Testing](#development--testing)
- [About SnokOS](#about-snokos)
- [License & Credits](#license--credits)

---

## Overview

**Snok Code AI** is a portable AI coding workspace powered by the official Anthropic agent runtime and Agent SDK. It bundles a self-contained Node.js runtime, provider adapters, a real terminal, and a premium browser-based studio dashboard — all launched from `START.bat` on Windows or `start.sh` on Linux/macOS.

Everything stays inside the project folder:

- **Portable runtime** — Node.js, the pinned official agent runtime, and the Agent SDK live in `SnokCode/engine/`.
- **Portable data** — provider settings, credentials, sessions, attachments, skills, Auto:FREE state, caches, and logs live in `SnokCode/data/`; back up or restore settings, provider accounts, API keys, and preferences anytime from **Settings → Data Manager**.
- **Portable models** — local `.gguf` model files live in `SnokCode/models/`.
- **Cross-platform** — Windows, Linux, and macOS runtimes can coexist on the same drive.

> **First launch requires internet** to download checksum-verified Node.js and install the pinned runtime packages. After setup, cloud providers still need internet; installed local Ollama models can run offline.

---

## Gallery

### Studio Dashboard

![Snok Code AI Studio dashboard](SnokCode/docs/images/studio-dashboard.png)

### Provider Settings

![Snok Code AI provider settings](SnokCode/docs/images/provider-settings.png)
![Snok Code AI provider settings](SnokCode/docs/images/provider-settings-02.png)
![Snok Code AI provider settings](SnokCode/docs/images/provider-settings-03.png)
![Snok Code AI provider settings](SnokCode/docs/images/provider-settings-04.png)

### Snok Code AI Terminal

![Snok Code AI terminal resume screen](SnokCode/docs/images/claude-code-terminal.png)

---

## What's New in 6.2

- **Queued messages while the agent works** — type a follow-up while a turn is running and it waits in a compact **Queued Messages** panel above the composer. Each item has **Send now**, **Edit**, and **Delete** actions, and the queue sends automatically when the agent finishes.
- **Notification sounds for every state** — short musical cues synthesized locally for start, success, failure, stop, interruption, timeout, approval, question, warning, and info. Control sounds on/off, volume, display duration, and preview any state from **Settings → Notifications**.
- **Upgraded media preview & image editor** — **Back** / **Forward** history (also `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`), live zoom slider with `+` / `−` / **Fit**, live size and delete controls for the selected shape or text, and a **Save edits** button, alongside crop, draw, text, rectangle, arrow, eraser, blur/mosaic, and rotate tools.
- **Automatic language detection, matching replies & writing direction (RTL/LTR)** — detects 28 languages from your latest message (ignoring code, URLs, and file paths) and instructs the agent to reply in the same language, switching automatically when you switch languages. The dashboard renders Arabic, Hebrew, Persian, and Urdu right-to-left and English/Latin left-to-right across the composer, messages, streaming output, thinking steps, queued messages, titles, search, dialogs, and media text; code blocks and inline code stay left-to-right, and mixed text follows the dominant language.
- **AI Provider & Models pickers with automatic free-model discovery** — the composer has two separate dropdowns: **AI Provider** (every configured account with saved/free model counts, plus Auto:FREE) and **Models** (only the selected provider/account's models). Selecting a provider automatically discovers and fetches its free chat models — OpenRouter `:free`/zero-priced models, free-tier providers (Gemini, Groq, Cerebras, Mistral, SambaNova, NVIDIA NIM, Hugging Face), and local Ollama/LM Studio/Custom loopback models — and lists them first in a **Free models** group with **Free** badges, followed by **Saved models** and **Other models**. Settings → Providers also auto-discovers free models for the selected account and tags them in the checklist; the refresh button re-queries the provider.
- **Slash menu with Actions & Skills + `/DH`** — the `/` menu groups built-in **Actions** and enabled **Skills** (each skill appears as `/<skill-id>`). `/skills` opens **Settings → Skills**. `/DH` automatically repairs and enhances attached JPG/PNG/WebP/BMP/AVIF images — white balance, tone, vibrance, and sharpness — while preserving facial features, identity, and geometry; extra text after `/DH` is passed as an additional request.
- **Hallmark design skill bundled** — **Hallmark v2.0.0** ships built in with 50 ready themes (`.md` + preview `.jpg`), a hard design floor, responsive review across screen sizes, and helper scripts (`theme.mjs`, `sloplint.mjs`, `capture.mjs`, `refcheck.mjs`, `picture.mjs`, `imagegen.mjs`). Invoke it with `/hallmark`, `/hallmark redesign <path>`, `/hallmark audit <path>`, or a matching design request.
- **Data Manager in Settings** — export or import all app settings and preferences, all provider accounts, saved API keys, and the **model count per provider only** (full model lists are intentionally omitted from exports). Choose a password to lock the exported file (AES-256-GCM + scrypt), then import plain or encrypted backups in **Replace** or **Merge** mode.
- **Save & resend fixed** — editing a user message now updates the stored message, drops later turns, resets native session state, and reliably resends the edited prompt. `Ctrl+Enter` / `Cmd+Enter` saves, `Esc` cancels, and editing is blocked while a turn is running.
- **Left-edge message quick-jump rail** — slim dots on the left edge of the conversation with a glowing active dot and a hover preview tooltip for jumping between your messages.
- **Project actions** — the `+` button starts a new chat inside a project without stopping the current one; the `⋮` menu copies the project name, edits its display name, reveals it in the file manager, or deletes the project's dashboard sessions and attachments while keeping project files on disk.
- **Drag & drop attachments** — drop files onto the composer with a visual overlay and the same size/count validation as the attachment picker.
- **Composer & reliability upgrades** — deep thinking and effort controls, persistent Turbo mode, web-search warning with continue/stop fallback, message copy/edit with fixed Save & resend, resume, and clearer timeout handling.
- **Launcher & local-model fixes** — launcher menu options 7 and 8 now run correctly, and local model setup falls back gracefully when `zstd` is unavailable.

---

## What's New in 6.1

- **Multiple Custom API endpoints & accounts** — save more than one account for the same provider, including multiple Custom API endpoints. Each account keeps its own credential, base URL, adapter settings, and model list.
- **Multiple models per provider account** — select several models for one account with checkboxes, **Select all**, **Clear**, and removable model chips. Every selected model appears in the composer model picker grouped by account.
- **Auto:FREE auto-selection controls** — toggle **Auto-select newly discovered free models**, and use **Enable all** / **Disable all** to control the free-model ranking.
- **Session organization** — rename sessions, star/unstar favorites, and create sub-conversations that appear inside a folder named after the parent session.
- **`snok-designer` is the default palette** — the SnokOS design system is applied by default, with six additional palettes and a custom accent colour picker.
- **Version management from `SnokOS/SnokCode_AI`** — check for app updates and download/apply them directly from [github.com/SnokOS/SnokCode_AI](https://github.com/SnokOS/SnokCode_AI), with runtime repair and rollback still available.
- **About SnokOS** — built-in information panel with SnokOS services, links, and contact details.
- **Complete Snok Code AI branding** — all user-facing references now use **Snok Code AI**.

---

## Key Features

| Feature | Details |
|---|---|
| **Official Agent Runtime** | Uses Anthropic's official CLI runtime and Agent SDK — no replacement agent engine |
| **18 Provider Entries** | 17 provider presets plus the virtual **Auto:FREE** provider |
| **Multi-Account Providers** | Add multiple accounts for the same provider, including multiple Custom API endpoints |
| **Multi-Model Accounts** | Save and pick from multiple models per account in the composer |
| **Composer Provider & Model Pickers** | Separate AI Provider and Models dropdowns; selecting a provider auto-discovers and lists its free models first with Free badges; saved/free model counts and refresh discovery |
| **Auto:FREE** | Discovers free models from saved providers, ranks them, and fails over automatically |
| **Portable Runtime** | Node.js, agent runtime, caches, settings, and app data stay in the project folder |
| **Studio Dashboard** | Streaming chat, Markdown, code highlighting, tool timeline, approvals, attachments, context meter, inspector, and top-right notifications |
| **Queued Messages** | Queue follow-ups while the agent works; auto-send on completion or send now / edit / delete each item |
| **Notifications & Sounds** | Per-state musical cues with enable/disable, volume, duration, and state preview in Settings |
| **Media Editor** | Crop, draw, text, shapes, arrows, eraser, blur/mosaic, rotate, Back/Forward history, live zoom, element scaling, Save edits |
| **`/DH` Image Enhancement** | Auto-fix colors, tone, vibrance, and sharpness of attached images while preserving facial features and geometry |
| **Save & Resend** | Edit a user message, drop later turns, and resend reliably; `Ctrl+Enter` / `Cmd+Enter` saves, `Esc` cancels |
| **Projects & Files** | Project menu (copy name, settings, reveal, delete keeping disk files), new chat in project, drag & drop attachments |
| **Message Navigation** | Left-edge quick-jump dots with active glow and hover preview tooltips |
| **Language Detection & Replies** | Detects 28 languages and instructs the agent to reply in the user's language; switches automatically; keeps code and paths unchanged |
| **Automatic Writing Direction** | Detects RTL (Arabic/Hebrew/Persian/Urdu) vs LTR across composer, messages, titles, search, dialogs, and media text; code stays LTR |
| **Slash Actions & Skills** | `/` menu groups built-in Actions and enabled Skills; `/skills` opens Skills settings; invoke skills with `/<skill-id>` |
| **Session Management** | Rename sessions, favorites with a star, sub-conversation folders, search, and delete |
| **Project + Normal Chats** | Work inside a selected folder or start an agent conversation without attaching a project |
| **Local Models** | Ollama, LM Studio, GGUF model files, hardware fit lights, Hugging Face & Ollama search, resumable downloads |
| **Three Adapter Modes** | Built-in Chat Completions, external `claude-adapter`, and OpenAI Responses API |
| **Appearance** | `snok-designer` default palette, six extra palettes, dark/light themes, custom accent colour |
| **Version Management** | App updates from `SnokOS/SnokCode_AI`, runtime repair, and rollback |
| **Skills** | Built-in and user skills with on/off switches, including `snok-designer-v1` and bundled **Hallmark v2.0.0** (50 themes, responsive review) |
| **Data Manager** | Export/import all settings, preferences, provider accounts, saved API keys, and model counts per provider; optional password encryption; replace or merge import |
| **Cross-Platform** | Windows, Linux, and macOS runtimes can coexist on the same portable drive |

---

## Supported Providers

| Provider | Transport | Notes |
|---|---|---|
| **Anthropic** | Direct Messages API | API key in the studio, or account login for terminal sessions |
| **OpenRouter** | Direct Messages API | Unified model marketplace; free `:free` models supported |
| **DeepSeek** | Direct Messages API | Anthropic-compatible endpoint |
| **NVIDIA NIM** | Local adapter | Cloud inference with free credits |
| **Google Gemini** | Local adapter | Free tier supported |
| **OpenAI** | Local adapter | Chat Completions API |
| **Groq** | Local adapter | Very fast inference; free tier supported |
| **Cerebras** | Local adapter | Fast inference; free tier supported |
| **Mistral AI** | Local adapter | Mistral models; free tier supported |
| **SambaNova** | Local adapter | Open models; free tier supported |
| **Hugging Face** | Local adapter | Inference router with monthly free credits |
| **Together AI** | Local adapter | Open models |
| **Fireworks AI** | Local adapter | Open models |
| **xAI** | Local adapter | Grok models |
| **Ollama** | Direct Messages API | Local models; offline inference |
| **LM Studio** | Direct Messages API | Local model server |
| **Custom API** | Local adapter | Any compatible Chat Completions API; multiple endpoints/accounts supported |
| **Auto:FREE** | Virtual provider | Automatically picks and switches between free models from saved providers |

> Non-Anthropic models are experimental. Tool calling, images, context limits, resume behavior, and other features depend on the selected model and provider.

---

## Quick Start

### Windows

```powershell
.\START.bat
```

### Linux / macOS

```bash
chmod +x start.sh
./start.sh
```

### Launcher Menu

```text
1  Open studio dashboard
2  Launch Snok Code AI terminal
3  Configure providers
4  Set up local models
5  Repair / update pinned runtime
6  Roll back runtime
7  Check for app updates (SnokOS/SnokCode_AI)
8  Download & apply app update
```

On first launch, the project downloads checksum-verified Node.js and installs the pinned official runtime packages inside `SnokCode/engine/`. Every later launch reuses that installation.

On Windows, `START.bat` uses Windows PowerShell 5.1 or PowerShell 7, keeps the window open on failure, and writes bootstrap details to `SnokCode\data\logs\bootstrap.log` (runtime installation details go to `SnokCode\data\logs\runtime-install.log`).

### Desktop Shortcuts

Create shortcuts for both the studio dashboard and the Snok Code AI terminal:

- **Linux:** run `bash SnokCode/tools/install_shortcuts.sh`. It installs **SnokCode AI** and **SnokCode AI Terminal** shortcuts in your applications menu and on the Desktop.
- **Windows:** double-click `SnokCode\tools\Create_Windows_Shortcuts.bat` (or run `SnokCode\tools\install_windows_shortcuts.ps1` in PowerShell). It creates **SnokCode AI** and **SnokCode AI Terminal** shortcuts on the Desktop and in the Start Menu.

The dashboard terminal button also launches the Snok Code AI terminal (Claude Code CLI) directly in the selected project folder.

---

## Project Structure

```text
SnokCode-AI/
├── START.bat                 Windows launcher
├── RESUME.bat                Windows resume launcher
├── start.sh                  Linux / macOS launcher
├── resume.sh                 Linux / macOS resume launcher
├── README.md                 This documentation
├── CHANGELOG.md              Version history
└── SnokCode/
    ├── dashboard/            Studio dashboard (HTML, CSS, JS, server)
    │   └── image-enhance.js  /DH automatic image enhancement
    ├── lib/                  Providers, sessions, Auto:FREE, updates, runtime, skills
    │   ├── data-manager.mjs  Data Manager export / import + encryption
    │   ├── free-models.mjs   Automatic free-model discovery per provider
    │   └── language.mjs      Language detection and response-language instructions
    ├── tools/                Launcher, bootstrap, provider and local-model scripts
    ├── skills/               Built-in agent skills (including hallmark with 50 themes)
    ├── tests/                Automated test suite
    ├── docs/                 Screenshots and documentation assets
    ├── models/               Local .gguf model files
    ├── data/                 Settings, sessions, attachments, logs (created at run time)
    └── engine/               Portable Node.js and pinned runtime (created at run time)
```

---

## AI Providers, Accounts & Models

Open **Settings → AI provider & model** or click the connection pill in the top bar.

### Multiple accounts for one provider

1. Choose a provider in the provider grid.
2. Fill in the connection form.
3. Optionally enter an **Account name** (for example `Work`, `Personal`, or `Local server`).
4. Press **Save connection**.
5. Press **Add account** to create another account for the same provider — including another **Custom API** endpoint.

The **Saved accounts** card lists every account for the selected provider. From there you can **Edit**, **Use** (make active), or delete an account. Each account has its own credential, base URL, adapter settings, context window, and model list.

### Multiple models for one account

- Enter a model identifier in **Primary model**, or press **Discover models** to query the provider.
- Tick the models you want in the checklist, or use **Select all** / **Clear**.
- Selected models appear as removable chips and are shown in the composer model picker grouped under their account.
- Switching models in the composer keeps the current chat history when possible; switching to another provider/account replays recent context automatically.

### Composer provider & model pickers

The composer bottom bar has two separate pickers:

- **AI Provider** — lists every configured provider account (with saved and discovered free model counts), plus **Auto:FREE**. Choosing a provider makes it active and opens its model list.
- **Models** — lists only the models for the selected provider/account. Selecting a provider automatically discovers and fetches its free chat models and shows them first in a **Free models** group with **Free** badges, followed by **Saved models** and **Other models**. Use the refresh button in the menu header to re-query the provider.
- Both pickers support keyboard navigation (`↑` / `↓` / `Home` / `End`, `Esc` to close). Switching is disabled while a turn is running or when viewing a read-only legacy session.

### Automatic free-model discovery

When you select a provider in the composer or in **Settings → Providers**, Snok Code AI queries the provider's model endpoint and filters free chat models automatically:

| Provider type | Free models detected |
|---|---|
| **OpenRouter** | Models ending in `:free` or reporting zero prompt/completion pricing |
| **Free-tier providers** (Google Gemini, Groq, Cerebras, Mistral AI, SambaNova, NVIDIA NIM, Hugging Face) | Chat models from the provider's model list (embeddings, audio, image, guard, and rerank models are excluded) |
| **Local providers** (Ollama, LM Studio, and Custom API loopback endpoints) | All local chat models |
| **Paid providers** (Anthropic, OpenAI, DeepSeek, Together AI, Fireworks AI, xAI) | No free models unless the provider explicitly marks one as free |

- **Settings → Providers** — selecting a saved account automatically fetches its free models, shows them in the model checklist with **Free** tags, and reports the count in the provider message. Press **Discover models** to list all models (paid and free).
- **Composer** — the **Free models** group is ranked with stronger free models first; the provider picker shows saved and free counts once discovery completes.
- Implementation: `SnokCode/lib/free-models.mjs` (`discoverFreeModels`, `freeModelsFromList`, `freeKindFor`, `isChatModel`, `scoreModel`), `SnokCode/lib/providers.mjs` (`discoverModels`), and `POST /api/models` (`freeOnly: true` returns only free models).

### Custom API endpoints

Custom API supports multiple endpoints and accounts with:

- **Built-in** Chat Completions adapter
- **External `claude-adapter`** with native or XML tool mode and model aliases
- **Responses API** adapter (`/responses`)

Remote endpoints must use HTTPS. Local HTTP endpoints are allowed only for loopback addresses (`localhost`, `127.0.0.1`, `[::1]`).

---

## Auto:FREE

Auto:FREE is a virtual provider that finds free models offered by your saved providers, ranks them, and switches automatically when a free quota is used up or a model stops answering.

### How it works

- **Discovers** free tiers, OpenRouter `:free` models, and local models from your saved providers.
- **Ranks** reliable cloud free tiers first, OpenRouter free models next, and local models last as a safety net.
- **Fails over** automatically on quota, credit, credential, missing-model, outage, or timeout errors.
- **Pauses** unavailable models with a cool-down and resumes them later.

### Controls

- **Auto-select newly discovered free models** — when enabled, newly discovered models are automatically enabled in the ranking.
- **Enable all / Disable all** — turn every discovered free model on or off.
- **Use Auto:FREE** — make Auto:FREE the active provider.
- **Discover free models** — refresh the ranking.
- **Resume paused models** — clear cool-downs.
- Per-model switches and up/down arrows let you fine-tune the order.

State is stored in `SnokCode/data/autofree.json`.

---

## Sessions, Favorites & Sub-Conversations

- **Rename** any session from the sidebar pencil button or the top bar rename button.
- **Favorite** sessions with the star button; favorites appear in a dedicated **Favorites** section at the top of the sidebar.
- **Sub-conversations** — press the folder-plus button on a session to create a linked child conversation. A parent session with children becomes a collapsible folder named after the session, containing all linked sub-conversations.
- **Search** matches session titles and keeps ancestors/descendants visible.
- **Delete** removes the dashboard transcript while retaining runtime session files.
- **Shared native history** — GUI and terminal sessions use real runtime conversation IDs and can resume the same history.
- **Message quick-jump rail** — slim dots on the left edge of the conversation let you jump to any of your messages; the active dot glows and hovering shows a preview tooltip.

---

## Projects, Files & Navigation

- **Project `+` button** — starts a new chat inside the same project without stopping or replacing the current conversation.
- **Project `⋮` menu** — **Copy Project Name**, **Project Settings** (custom display name), **Show in File Manager**, and **Delete Project**.
- **Safe project deletion** — removes the project's dashboard sessions and attachments only; the project folder and its files stay untouched on disk.
- **Drag & drop attachments** — drag files onto the composer to attach them, with a drop overlay and the same 10-file / 10 MB-per-file / 20 MB-total limits as the picker.
- **Attachment previews** — image, video, audio, text, and generic file previews open in the media dialog; edited images can be attached back to the conversation.

---

## Queued Messages

While the agent is working, the composer accepts follow-up text and queues it instead of interrupting the turn:

- Queued items appear in a collapsible **Queued Messages** panel above the composer with a live count.
- Each item has **Send now** (stops the current turn and sends immediately), **Edit** (moves the text back into the composer), and **Delete**.
- When the agent finishes, the next queued message is sent automatically; queued messages are kept per session and survive switching chats.

---

## Notifications & Sounds

Open **Settings → Notifications**:

- **Top-right notifications** — enable or disable in-page notifications and choose how long they stay visible (1–60 seconds).
- **Notification sounds** — short musical cues synthesized locally with Web Audio (no files or network) for each state: agent started, completed, failed, stopped, interrupted, timed out, approval needed, question, warning, and general info.
- **Volume & preview** — turn sounds on or off, adjust volume from 0% to 100%, and preview any state's tone before relying on it.

---

## Media Preview & Image Editor

Click any image attachment to open the media dialog:

- **Tools** — select/crop, pen, text, rectangle, arrow, eraser, and blur/mosaic, with colour and brush-size controls.
- **History** — **Back** and **Forward** buttons step through edits one at a time (`Ctrl+Z`, `Ctrl+Shift+Z`, or `Ctrl+Y`), with a 20-step history.
- **Live view controls** — zoom out/in buttons, zoom slider (10%–500%), click the percentage to reset to 100%, and **Fit** to fit the image to the window.
- **Selected element controls** — select a rectangle, arrow, or text element to scale it live with `−` / `+` or the slider (25%–300%) or delete it.
- **Output** — **Save edits** downloads the edited PNG; **Use as attachment** replaces or adds the edited image to the composer; **Download** saves the original file for non-image attachments.

---

## Language Detection & Writing Direction

Snok Code AI adapts to the language you write in — both in the agent's replies and in the dashboard layout.

### Automatic language detection & matching replies

- **28 languages detected** — Arabic, Hebrew, Persian, Urdu, Syriac, English, French, German, Spanish, Portuguese, Italian, Dutch, Turkish, Indonesian, Vietnamese, Polish, Swedish, Russian, Ukrainian, Greek, Armenian, Hindi, Bengali, Thai, Chinese, Japanese, and Korean.
- **Same-language replies** — before each turn, the backend detects the language of the user's latest message (ignoring code blocks, inline code, URLs, markup, and file paths) and adds a response-language instruction so the agent answers in that language for the entire turn, including explanations and summaries.
- **Automatic switching** — when you switch languages, the agent switches with you. For slash-only prompts, detection falls back to the most recent user message in the session.
- **Technical text preserved** — code, commands, file paths, identifiers, and technical terms stay unchanged.
- Implementation: `SnokCode/lib/language.mjs` (`detectLanguage`, `responseLanguageInstruction`), applied in `SnokCode/lib/agent.mjs`.

### Automatic writing direction (RTL / LTR)

- The dashboard mirrors the detector in `SnokCode/dashboard/app.js` (`detectTextInfo`, `applyAutoDirection`) and sets `dir` and `lang` automatically on the composer, messages, streaming output, thinking steps, queued messages, session titles, search, dialogs, and media text.
- Arabic, Hebrew, Persian, and Urdu render right-to-left; English and other LTR languages render left-to-right; mixed text follows the dominant language.
- Code blocks, inline code, tool input/output, and file paths stay left-to-right.

---

## Slash Commands & /DH

Type `/` in the composer to open the slash menu. Suggestions are grouped into **Actions** and **Skills**:

| Group | Commands | What it does |
|---|---|---|
| **Actions** | `/model`, `/DH`, `/skills`, `/project`, `/new`, `/think`, `/effort`, `/search`, `/settings`, `/terminal`, `/help` | Built-in studio actions |
| **Skills** | `/hallmark`, `/snok-designer-v1`, and any other enabled skill | Inserts the skill command and runs it with the agent |

- **`/skills`** — opens **Settings → Skills** and scrolls to the Skills card.
- **`/model`** — opens the composer model picker.
- Enabled skills appear as `/<skill-id>` in the Skills group; disabled skills stay hidden until you enable them in **Settings → Skills**.
- Use `↑` / `↓` to move, `Tab` or `Enter` to choose, and `Esc` to close the menu.

### `/DH` — automatic image repair & enhancement

Attach one or more images (JPG, PNG, WebP, BMP, or AVIF), then type `/DH` (optionally with extra instructions) and send — or pick `/DH` from the slash menu to enhance the attached images immediately:

- **What it does** — automatically repairs and enhances attached images in the browser: gentle gray-world white balance, auto levels and gamma, skin-protected vibrance, and luminance unsharp-mask sharpening.
- **Faces stay unchanged** — enhancement is pixel-only color, tone, and sharpness work with skin protection; it never warps, crops, regenerates, or alters facial features, identity, or geometry.
- **Output** — enhanced images replace the attachments as `dh-<name>.jpg` (or `.png` when transparency is present) and are sent with your message; the agent inspects them and confirms the improvements in your language.
- **Extra instructions** — text after `/DH` (for example `/DH make it brighter and warmer`) is passed to the agent as an additional request.
- **Safety limits** — already enhanced `dh-*` files and unsupported formats are skipped; large images are scaled or compressed to stay within attachment limits.
- Implementation: `SnokCode/dashboard/image-enhance.js` (`enhanceImageData`, `enhanceImageFile`, `isDhPrompt`) and `SnokCode/lib/skills.mjs` (`expandSlashCommand`).

---

## Appearance

Open **Settings → Appearance**:

- **Default palette:** `snok-designer` (SnokOS design system tokens)
- **Additional palettes:** Classic, Ocean, Forest, Sunset, Rose, Midnight
- **Dark / light mode** toggle
- **Custom accent colour** picker with reset-to-theme

---

## Local Models & Downloads

Open **System diagnostics**:

- **Ollama** — start/stop an owned server, pull models, and inspect installed models.
- **Hardware lights** — green = can run here, red = not enough hardware, blue = running now.
- **Models folder** (`SnokCode/models`) — every `.gguf` file is listed; press **Use** to import, load, and select it.
- **Recommended models** — one-click downloads for ready-made local models.
- **Search & download** — search Hugging Face and the Ollama library, choose a quantization, and download with resume support.
- **Download tray** — exact percentage, progress bar, pause/resume/cancel, and clear failure reasons.
- **Setup resilience** — the local-model setup script falls back gracefully when `zstd` is not installed on the system.

---

## Version Management & Updates

Open **Settings → Version management**:

- **Update source:** [github.com/SnokOS/SnokCode_AI](https://github.com/SnokOS/SnokCode_AI)
- **Check for app updates** — compares the installed version with the latest version in `SnokCode/package.json` on the `main` branch.
- **Download & apply update** — updates from the `SnokOS/SnokCode_AI` repository. If the project is a Git checkout, it uses a fast-forward pull; otherwise it downloads and extracts the branch archive. Your `data/`, `engine/`, `models/`, and `node_modules/` folders are preserved.
- **Runtime version** — repair/apply the pinned runtime or roll back to the previous working copy.

### CLI commands

```bash
cd SnokCode
npm start                                  # Start the studio dashboard
node tools/launcher.mjs check-update       # Check for app updates
node tools/launcher.mjs app-update         # Download & apply app update
node tools/launcher.mjs status             # Runtime status
node tools/launcher.mjs install            # Install/repair pinned runtime
node tools/launcher.mjs rollback           # Roll back runtime
```

After applying an app or runtime update, restart Snok Code AI.

---

## Skills & Snok Agent AI Team

- **Skills** — enable or disable built-in and user skills in **Settings → Skills** (or run `/skills` in the composer). Enabled skills are offered to the agent and appear in the `/` slash menu under **Skills**, so you can invoke one with `/<skill-id>`.
- **Bundled skills** — include `snok-designer-v1` (enabled by default) and **Hallmark v2.0.0** (`hallmark`, enabled by default), a website design skill with:
  - **50 ready themes** — each theme has a `.md` guide and a preview `.jpg` in `SnokCode/skills/hallmark/references/themes`, plus a theme index.
  - **Design floor & responsive review** — hard rules against generic generated-looking UI, plus rendered responsive checks across screen sizes before delivery.
  - **Helper scripts** — `scripts/theme.mjs` (deal themes, scaffold `tokens.css` / `base.css`, find photos, log builds), `scripts/sloplint.mjs` (lint pages and run `--render` responsive checks), `scripts/capture.mjs` (screenshot the real product), `scripts/refcheck.mjs` (reference checks), `scripts/picture.mjs` (theme preview pictures), and `scripts/imagegen.mjs` (optional image generation via Together AI).
  - **Invocation** — use `/hallmark`, `/hallmark redesign <path>`, `/hallmark audit <path>`, or a matching design request.
- **User skills** — add your own by placing a folder with a `SKILL.md` inside `SnokCode/data/skills`. It appears in Settings and the `/` menu automatically.
- **Snok Agent AI Team** — a team of cooperating AI agents (planner, coder, reviewer) is under development and will appear in Settings when ready.

---

## Data Manager (Import / Export)

Open **Settings → Data Manager** to back up or restore your Snok Code AI setup. The card summary shows how many provider accounts, models, and saved API keys are currently stored.

### What is included

| Item | Exported | Notes |
|---|---|---|
| App settings & preferences | ✅ | Permission mode, deep thinking, effort, web search engine, SearXNG URL, Exa API key, notification settings, and skill on/off flags |
| Provider accounts | ✅ | All accounts across all providers, including multiple Custom API endpoints |
| Saved API keys | ✅ | Account credentials (`key`); omitted for terminal-only `login` accounts |
| Active account | ✅ | Which provider account is currently active |
| Models per provider | ✅ **count only** | Each account stores its primary model and `modelCount`; the full `models` array is intentionally not exported |
| Account connection details | ✅ | Base URL, adapter (`builtin` / `external` / `responses`), tool format (`native` / `xml`), optional context window and model aliases |
| UI appearance | ✅ | Theme (dark/light), palette, and custom accent colour |

> Sessions, attachments, and Auto:FREE ranking state are not included in Data Manager backups.

### Export

1. Open **Settings → Data Manager**.
2. Optionally tick **Lock the exported file with a password** and enter a password.
3. Press **Export data**. The browser downloads:
   - `snokcode-data-YYYYMMDD-HHMMSS.json` for a plain backup.
   - `snokcode-data-YYYYMMDD-HHMMSS.locked.json` for a password-locked backup.
4. Stop any active agent turn before exporting — export is blocked while a turn is running.

### Import

1. Choose a `.json` backup file (plain or password-locked).
2. Enter the backup password only when the file is encrypted.
3. Choose an import mode:
   - **Replace current settings** — replaces current settings, provider accounts, API keys, and preferences with the backup, and applies the backup's UI appearance when present.
   - **Merge with existing accounts** — keeps existing accounts and preferences not present in the backup, overlays matching accounts from the backup, merges preferences, and applies the backup's UI appearance when present. When a backup only stores a model count above 1 and no full model list, existing model lists for matching accounts are preserved and combined.
4. Press **Import data** and confirm. The dashboard refreshes providers, models, skills, sessions, preferences, theme, palette, and accent immediately.

Import validates the backup format, version, account IDs, provider names, base URLs, credentials, adapters, tool formats, context window, and model aliases before writing. Invalid or damaged files and wrong passwords are rejected with a clear message. Stop any active agent turn before importing.

### Encryption & backup format

- Plain backups are readable JSON (`format: "snokcode-data"`, `version: 1`, `encrypted: false`) and contain saved API keys in plain text — keep them private or use password locking.
- Password-locked backups use **AES-256-GCM** authenticated encryption with a key derived by **scrypt** (`N=16384, r=8, p=1`, 16-byte random salt, 12-byte IV). The envelope stores only `alg`, `kdf`, `kdfParams`, `salt`, `iv`, `tag`, `ciphertext`, and `exportedAt` — secrets are not visible without the password.
- The backup password is never stored and cannot be recovered if forgotten.
- Implementation: `SnokCode/lib/data-manager.mjs` (`exportData`, `importData`, `encryptEnvelope`, `decryptEnvelope`), exposed through `POST /api/data/export` and `POST /api/data/import`.

---

## Configuration & Data

| Path | Purpose |
|---|---|
| `SnokCode/data/settings.json` | Provider accounts, active profile, credentials, model lists, preferences (search engine, Exa key, skill flags, notifications, permission mode, thinking/effort) |
| `SnokCode/data/sessions/` | Dashboard session records and transcripts |
| `SnokCode/data/attachments/` | Session attachments |
| `SnokCode/data/autofree.json` | Auto:FREE ranking, enabled flags, auto-select setting, cool-downs |
| `SnokCode/data/skills/` | User skills |
| `SnokCode/data/logs/` | Redacted runtime and dashboard logs |
| `SnokCode/engine/` | Portable Node.js, pinned runtime, and Agent SDK |
| `SnokCode/models/` | Local `.gguf` model files |

Credentials are stored locally in the portable data folder and are never shown in logs.

Use **Settings → Data Manager** to export or import `settings.json` preferences, all provider accounts, saved API keys, and model counts per provider as a plain or password-locked JSON backup.

---

## Security & Privacy

- The dashboard binds to localhost and requires a per-run token.
- Cross-origin requests, DNS rebinding, and unauthenticated API calls are rejected.
- Credentials are redacted from logs and never returned by the public config API.
- **Data Manager backups** — plain exports contain saved API keys in readable JSON; enable **Lock the exported file with a password** to encrypt backups with **AES-256-GCM + scrypt**. Backup passwords are never stored and cannot be recovered. Imported backups are validated before replacing or merging settings.
- Remote provider endpoints must use HTTPS; plain HTTP is allowed only for loopback addresses.
- Your selected provider receives your prompts and relevant project content.
- Snok Code AI is an independent interface by SnokOS and is not an official Anthropic product.

---

## Development & Testing

```bash
cd SnokCode
npm run check    # JavaScript syntax and runtime reference checks
npm test         # Full automated test suite
npm run smoke    # Real runtime + SDK smoke test with a local scripted provider
```

Requirements: **Node.js 22 or newer** (the portable launcher bundles Node.js 24.21.0).

The automated suite covers language detection and response-language instructions (`tests/language.test.mjs`), `/DH` image enhancement (`tests/image-enhance.test.mjs`), Data Manager export/import/encryption (`tests/data-manager.test.mjs`), composer provider/model switching (`tests/model-switch.test.mjs`), automatic free-model discovery (`tests/free-models.test.mjs`), skills and Hallmark themes (`tests/skills-themes.test.mjs`), and dashboard structure (`tests/ui-structure.test.mjs`).

---

## About SnokOS

**SnokOS** — *Build The Future With SnokOS*

SnokOS is a technology company specializing in web development, software engineering, and system architecture. The team designs and builds websites, software, and systems of all kinds while supporting open-source solutions.

### Services

- 🌐 **Web Development** — modern, responsive websites built with cutting-edge technologies
- 💻 **Software Development** — custom software tailored to your requirements and workflows
- ⚙️ **System Design** — scalable architecture and infrastructure design
- 🔓 **Open Source** — supporting open-source projects and communities worldwide

### Contact & Links

| | |
|---|---|
| **Developer** | Mahez Ben Mohammed |
| **Website** | [https://snokos.github.io/SnokOS/](https://snokos.github.io/SnokOS/) |
| **GitHub** | [https://github.com/SnokOS](https://github.com/SnokOS) |
| **Repository** | [https://github.com/SnokOS/SnokCode_AI](https://github.com/SnokOS/SnokCode_AI) |
| **Email** | [SnokSoft@gmail.com](mailto:SnokSoft@gmail.com) |
| **Phone** | +216 26 360 802 |
| **Location** | Tunis, Tunisia |

The same information is available inside the app in **Settings → About SnokOS**.

---

## License & Credits

- **Snok Code AI** is licensed under the **MIT License** — see [SnokCode/LICENSE](SnokCode/LICENSE).
- Built by **SnokOS** — Mahez Ben Mohammed.
- Anthropic's official agent runtime and Agent SDK, `claude-adapter`, and other dependencies keep their own licenses and terms.
- Snok Code AI is an independent interface and is not an official Anthropic product.

---

<p align="center"><strong>Snok Code AI</strong> · One USB. Any Model. · <a href="https://snokos.github.io/SnokOS/">SnokOS</a> · Build The Future With SnokOS</p>
