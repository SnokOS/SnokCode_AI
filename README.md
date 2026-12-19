# SnokCode AI — One USB. Any Model.

> **Run Claude Code from a USB drive or any folder—no global installation required. Connect to multiple AI providers, including OpenRouter, Google Gemini, NVIDIA NIM, custom APIs, and more.**
>
> Plug in. Launch. Code. Take it anywhere.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20Linux%20%7C%20macOS-lightgrey.svg)]()


**🎥 Watch the Setup & Demo Video:** [https://youtu.be/xPfZyV20_RY](https://youtu.be/xPfZyV20_RY)

[![SnokCode-AI Demo](https://img.youtube.com/vi/xPfZyV20_RY/maxresdefault.jpg)](https://youtu.be/xPfZyV20_RY)

---

## Gallery

### Main Dashboard

![SnokCode-AI Studio dashboard](SnokCode/docs/images/studio-dashboard.png)

### Provider Settings

![SnokCode-AI provider settings](SnokCode/docs/images/provider-settings.png)

### Claude Code Terminal

![Official Claude Code terminal resume screen](SnokCode/docs/images/claude-code-terminal.png)

---

## What Is This?

**SnokCode-AI** is a fully portable AI coding workspace powered by the **official Anthropic Claude Code runtime and Agent SDK**. It bundles a self-contained Node.js runtime, nine provider configurations, a real Claude Code terminal, and a premium browser dashboard — all launched from `START.bat` on Windows or `start.sh` on Linux/macOS.

App-owned runtimes, provider settings, chat history, attachments, caches, and logs stay inside the project folder. Each operating system downloads its compatible runtime once and reuses it from the USB drive.

---

## Key Features

| Feature | Details |
|---|---|
| **Official Claude Code** | Uses Anthropic's official CLI and Agent SDK — no replacement agent engine |
| **9 AI Providers** | NVIDIA NIM · DeepSeek · OpenRouter · Google Gemini · Anthropic · OpenAI · Ollama · LM Studio · Custom API |
| **Portable Runtime** | Node.js, Claude Code, caches, settings, and app data stay in the project folder |
| **Studio Dashboard** | Streaming chat, Markdown, code highlighting, compact tool steps, approvals, attachments, and diagnostics |
| **Shared Claude History** | GUI and portable terminal sessions use real Claude Code conversation IDs and can resume the same history |
| **Project + Normal Chats** | Work inside a selected folder or start an agent conversation without attaching a project |
| **Provider Switching** | Switch directly between configured provider/model profiles from the composer |
| **Three Adapter Modes** | Built-in, external `claude-adapter`, and OpenAI Responses API support |
| **Cross-Platform** | Windows, Linux, and macOS runtimes can coexist on the same portable drive |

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

On first launch, the project downloads checksum-verified Node.js and installs the pinned official Claude Code packages inside `SnokCode/engine/`. Every later launch reuses that installation.

> **First-time setup requires internet.** After setup, cloud providers still need internet; installed local Ollama models can run offline.

---

## Project Structure

```text
SnokCode-AI/
├── START.bat            Windows launcher
├── RESUME.bat           Resume a Claude session on Windows
├── start.sh             Linux/macOS launcher
├── resume.sh            Resume a Claude session on Linux/macOS
├── README.md  CHANGELOG.md
│
└── SnokCode/            Everything else
    ├── dashboard/       Browser studio interface
    ├── lib/             Providers, adapters, sessions, runtime, downloads, Auto:FREE, hardware
    ├── skills/          Built-in skills (22), each a folder with a SKILL.md
    ├── models/          Your own .gguf model files (listed in Settings → System)
    ├── tests/           Automated tests
    ├── tools/           Launcher, runtime manifest, checks, local-model setup
    ├── docs/  package.json  LICENSE
    ├── data/            (created at run time) settings, credentials, chats, downloads state, logs
    └── engine/          (created at run time) per-platform Node.js and Claude Code runtimes
```

`SnokCode/data/` and `SnokCode/engine/` are generated locally and ignored by Git. Upgrading from an older flat layout is automatic: the launchers move an old `data/` and `engine/` next to them into `SnokCode/` the first time they run. Run the tests with `cd SnokCode && npm test`.

## Main Menu Options

Run `START.bat` or `start.sh` to open:

```text
1  Open studio dashboard
2  Launch Claude Code terminal
3  Configure providers
4  Set up local models
5  Repair / update pinned runtime
6  Roll back runtime
```

Pressing Enter selects the dashboard.

---

## Supported AI Providers

| Provider | Connection | Get Started |
|---|---|---|
| **NVIDIA NIM** | Chat Completions adapter | [build.nvidia.com](https://build.nvidia.com) |
| **DeepSeek** | Anthropic-compatible API | [platform.deepseek.com](https://platform.deepseek.com) |
| **OpenRouter** | Anthropic-compatible API | [openrouter.ai](https://openrouter.ai) |
| **Google Gemini** | Chat Completions adapter | [aistudio.google.com](https://aistudio.google.com) |
| **Anthropic Claude** | Native Messages API / terminal login | [console.anthropic.com](https://console.anthropic.com) |
| **OpenAI** | Chat Completions adapter | [platform.openai.com](https://platform.openai.com) |
| **Ollama** | Local Anthropic-compatible endpoint | [ollama.com](https://ollama.com) |
| **LM Studio** | Local Anthropic-compatible endpoint | [lmstudio.ai](https://lmstudio.ai) |
| **Groq** · **Cerebras** · **Mistral AI** · **SambaNova** · **Hugging Face** | Chat Completions adapter (free tiers available) | [console.groq.com](https://console.groq.com) · [cloud.cerebras.ai](https://cloud.cerebras.ai) · [console.mistral.ai](https://console.mistral.ai) · [cloud.sambanova.ai](https://cloud.sambanova.ai) · [huggingface.co/settings/tokens](https://huggingface.co/settings/tokens) |
| **Together AI** · **Fireworks AI** · **xAI** | Chat Completions adapter | [together.ai](https://www.together.ai) · [fireworks.ai](https://fireworks.ai) · [x.ai](https://x.ai) |
| **Custom API** | Chat Completions or Responses API | Provider base URL + optional API key |

Every saved provider stays saved; switch between them any time from the model picker next to the message box. Switching keeps the same chat and replays its history to the new model.

> **Non-Claude models are experimental and are not supported by Anthropic.** Tool calling, images, context limits, resume behavior, and other Claude Code features depend on the selected model and provider.

## Custom OpenAI-Compatible Provider

OpenAI-compatible providers can use:

- **Built-in** — streaming Chat Completions with tools and image support
- **External claude-adapter** — native/XML tool modes and optional model aliases; no image support
- **Responses API** — `/responses` support with incremental text and tool-argument streaming

All adapters bind only to `127.0.0.1` and use a fresh local token for every run.

---

## LM Studio Setup

1. Download and load a tool-capable model in LM Studio.
2. Open **Developer → Local Server**.
3. Start the server.
4. In SnokCode-AI, choose **LM Studio**.
5. Keep `http://127.0.0.1:1234` unless you changed the server address.
6. Discover the loaded model or enter its exact identifier.

LM Studio is managed by its own application. The dashboard connects to its running local server.

---

## Auto:FREE

**Settings → System → Auto:FREE** finds the free models offered by the providers you saved (free tiers of Groq, Google Gemini, Cerebras, Mistral, SambaNova, Hugging Face and NVIDIA; OpenRouter `:free` models; and your local Ollama/LM Studio models), ranks them, and lets you reorder or switch them off. Choose **Use Auto:FREE** (or pick "Auto:FREE" in the model picker). Each message then runs on the best available free model. When a free quota is used up, a credit runs out, a key is rejected, a model disappears, a provider fails or a model stops answering, SnokCode AI pauses that model for a while (30 minutes for quota, longer for credit or credentials, a few minutes for outages) and continues the same message on the next one, with the conversation carried over. Rules:

- It only retries automatically while the failed attempt did nothing yet (no reply, no tool run), so no action is ever repeated. If a model fails after it started working, the error is shown and the model is paused.
- Local models rank last: they never run out, so they are the safety net.
- Rankings are heuristics (model size and family, provider reliability). Your manual order always wins.

## Hardware lights

**Settings → System → Hardware** shows your processor, memory and graphics card (NVIDIA through `nvidia-smi`, Apple silicon, AMD on Linux, and names on Windows). Models everywhere in the dashboard get a light: **green** means this computer can run it (GPU, GPU plus RAM, or CPU only), **red** means it needs more memory than the computer has, and **blue** means the model is loaded and running now. Hover a light for the reason. The estimate is the file size plus about 10% and 0.6 GB for context; it is a guide, not a guarantee.

## Search and download models

**System → Model sites** searches **Hugging Face** (GGUF files) and the **Ollama library**. Pick a version: each shows its exact size and a green/red light. 

- Hugging Face files are saved in `SnokCode/models/<owner>__<repo>/` with a resumable downloader: a `.part` file, `Range` requests, automatic retries, stall detection, a free-disk-space check, and a SHA-256 check before the file is kept. After an interruption, a closed window or a restart, press **Resume** and it continues from the bytes already on disk. Gated models need a Hugging Face token: start the app with an `HF_TOKEN` environment variable.
- Ollama library models are pulled by your local Ollama (which resumes partly downloaded layers); the percentage is the real total over all layers.
- Progress appears at the bottom right with an exact percentage, size, speed and time left. A finished download hides itself; a paused or failed one stays with a warning that says why and offers Resume or Cancel. Downloads run on the server, so reloading the page does not stop them.

## Your models folder

Copy `.gguf` files into `SnokCode/models/` (or download them with the search). **System → Your model files** lists them with lights. **Use** imports a file into the bundled Ollama (once) and loads it into memory, selects it, and moves the current chat to it. Vision projector files (`mmproj-*`) are not listed as models.

## Terminal button

The button at the top right opens your system's terminal in the project folder: Windows Terminal or PowerShell on Windows, Terminal on macOS, or the first terminal found on Linux. Its icon changes with the host system.

## Skills

**Settings → Skills** lists every skill with an on/off switch. Built-in skills live in `SnokCode/skills/`; to add your own, create `SnokCode/data/skills/<name>/SKILL.md` that starts with `name:` and `description:`. Enabled skills are offered to the agent in its system prompt (a short list, to spare small models' context); the agent opens a skill's `SKILL.md` when your request matches, or when you start a message with `/<name>`, for example `/code-review src/`.

This release installs and enables, from `claude-code-desktop-reference.md`:

| Group | Skills |
|---|---|
| Built-in commands | `/doctor` `/code-review` `/debug` `/batch` `/loop` `/claude-api` `/run` `/verify` `/workflow-authoring` `/design` `/skill-doctor` `/deep-research` |
| Community skills | `testing-assistant` `security-auditor` `performance-optimizer` `api-designer` `database-assistant` `documentation-writer` `git-workflow` `codebase-documenter` |
| Always on | `work-cycle` (understand, plan, execute, review, verify) and `snok-designer-v1` |

These were **written for SnokCode AI from the descriptions in the reference file**; they are not copies of Anthropic's own skills. What from the reference could not be integrated: the desktop app's visual diff, app previews, pull-request monitoring and parallel sessions with Git isolation (graphical features of that app), language-server (LSP) navigation, computer use, Routines (they run on Anthropic's servers), Hooks and MCP connectors. The file, search, command and web tools of the official Claude Code runtime are available as before, under the permission modes of the message box.

## Themes and colours

**Settings → Appearance** has seven colour themes (Classic, Ocean, Forest, Sunset, Rose, Midnight and `snok-designer`), each with a dark and a light variant, a dark/light switch, and an accent colour picker. The `snok-designer` theme uses the colour tokens, 18 px radii, pill buttons and floating sidebar from the `snok-designer-v1` skill.

## Recommended models

**System → Ready-made models** downloads LFM3 1.7B (text and agent work), LFM3 VL 2B (images), LFM3 Audio 2B (voice) and d1 2B (decisions) into Ollama in one click each, about 4.9 GB for all four. Text-only chat needs just the 1.10 GB text model. LFM3 needs a runtime with LFM3 support; update Ollama if it reports an unknown architecture.

## Snok Agent AI Team

A team of cooperating agents is **under development (قيد التطوير)**. Its section already exists in Settings.

## Versioning

The version lives in `SnokCode/package.json` and is shown in the window title, the sidebar and the terminal menu. After each change run `npm run bump` inside `SnokCode/`: it raises the version by 1 (`6.0.0` → `7.0.0`), so **SnokCode AI 6** becomes **SnokCode AI 7**. Release files are named `SnokCode-AI_v<number>.zip`.

Repository: https://github.com/techjarves/ClaudeCode-Portable.git

* * *

## Local Ollama Models

Run the interactive portable setup:

```bash
bash start.sh local-setup
```

```powershell
.\START.bat local-setup
```

Local inference needs enough RAM/VRAM, a useful context window, and a model capable of tool calling. Model downloads can require several gigabytes.

---

## Portable Runtime

| Component | Pinned Version |
|---|---|
| **Node.js** | `24.21.0` |
| **Claude Code** | `2.1.247` |
| **Claude Agent SDK** | `0.3.247` |
| **claude-adapter** | `2.2.1` |

Each OS/architecture stores its own runtime under `SnokCode/engine/`. Windows, macOS, Linux x64, and Linux ARM64 installations can coexist and are reused after their first download.

Linux drives that cannot create symbolic links—including common NTFS USB mounts—automatically use a link-free Node/npm layout. npm binary links are disabled because the launcher resolves the verified package executable directly. The same install flow avoids npm 10.9.8's Windows save-step crash.

Use menu options 5 and 6 to repair, update, or roll back the pinned runtime.

---

## Security & Privacy

- Dashboard and adapter servers bind to `127.0.0.1` only.
- Dashboard APIs require a fresh access token printed at launch.
- Provider credentials are excluded from normal bootstrap/configuration responses.
- API keys are stored as plaintext in portable `SnokCode/data/settings.json`; protect the drive.
- Uploaded attachments remain inside private per-session folders under `SnokCode/data/`.
- Markdown is sanitized before rendering.
- Unrestricted mode requires explicit confirmation.
- Prompts and relevant project content are sent to the provider you select.

Official account login and subprocess tools may still use operating-system facilities. This project is portable for app-owned files, but it is not a guaranteed zero-footprint sandbox.

---

## System Requirements

| Platform | Requirement |
|---|---|
| **Windows** | Windows 10 or later, PowerShell, and internet for first setup |
| **Linux** | Bash, `curl`, `tar`, glibc, and internet for first setup |
| **macOS** | Bash, `curl`, `tar`, and internet for first setup |

Git is useful for agent-driven repository operations. Alpine/musl Linux is not supported by the bundled Node.js bootstrap.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Cannot create symlink ... Operation not permitted` on Linux USB | Pull the latest version and start again. NTFS/link-free mode is detected automatically. |
| `Cannot read properties of undefined (reading 'spec')` on Windows | Pull the latest version. Runtime installation now uses `--save=false`. |
| `Error: claude native binary not installed` on a pen drive | Pull the latest version and run option 5 (repair). The installer now detects the leftover placeholder and copies the native binary without hardlinks, which FAT32/exFAT drives block. |
| Node.js download looks stuck on Windows | Pull the latest version. `START.bat` now shows live progress with percent, MB downloaded, MB/s, and ETA, and retries interrupted downloads. |
| `Invalid session ID` after using terminal mode on Windows | Pull the latest version. Windows Claude history paths are now parsed correctly. |
| "An installation is already running" | Fixed: an abandoned `install.lock` is now cleared automatically (dead process, or older than a few minutes). If it still appears, close other START windows and try again. |
| Runtime installation was interrupted | Run option 5 or `start.sh install`. The previous verified runtime is preserved. |
| Dashboard says disconnected | Use the newest tokenized URL printed by the currently running launcher. |
| Port 3000 is already in use | Stop the earlier dashboard or set `PORTABLE_AI_PORT` before launching. |
| Provider rejects the request | Read the full provider error shown in the chat and verify model/tool compatibility. |
| Image says `Unsupported content: image` | Choose a vision-capable model and the Built-in or Responses adapter. |
| Ollama or LM Studio is unavailable | Start the local model server and verify its base URL before discovering models. |
| USB installation is slow | Use a USB 3.x drive/port and allow the first runtime installation to finish. |

---

## License

MIT — use it, fork it, ship it.

Claude Code, the Agent SDK, and other dependencies keep their own licenses and terms. SnokCode-AI is an independent interface and is not an official Anthropic product.
