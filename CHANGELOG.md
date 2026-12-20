# Changelog

## 6.1.0 — Snok Code AI 6.1
- **AI provider & model:** add multiple accounts for the same provider, including multiple **Custom API** endpoints. Each account keeps its own credential, base URL, adapter settings, and model list.
- **Multi-model selection:** choose several models per provider account with checkboxes, **Select all**, **Clear**, and removable model chips. The composer model picker groups models by account.
- **Auto:FREE:** new **Auto-select newly discovered free models** toggle, plus **Enable all** and **Disable all** controls.
- **Sessions:** rename sessions, star/unstar favorites, and create sub-conversations inside a collapsible folder named after the parent session.
- **Appearance:** `snok-designer` is now the default palette.
- **Version management:** check for app updates and download/apply updates from `https://github.com/SnokOS/SnokCode_AI` (Git fast-forward or archive fallback, preserving `data/`, `engine/`, `models/`, and `node_modules/`).
- **About SnokOS:** added SnokOS services, links, developer, and contact information in the app and README.
- **Branding:** replaced user-facing references with **Snok Code AI**.
- **README:** rewritten with complete documentation for providers, accounts, models, Auto:FREE, sessions, appearance, updates, and SnokOS.

## 6.0.0 — SnokCode AI 6
- **New layout:** the root holds only `START.bat`, `RESUME.bat`, `start.sh`, `resume.sh` and the `.md` files; everything else is in `SnokCode/`. Old `data/` and `engine/` folders are moved in automatically.
- **Fix:** "An installation is already running" after an interrupted install. The lock records its owner and abandoned locks are cleared automatically.
- **Hardware detection** and **green / red / blue lights** (can run / cannot run / running now) on installed models, ready-made models, search results, versions, files and the model picker.
- **Search** Hugging Face and the Ollama library; **resumable downloads** (`.part`, Range, retries, stall and disk checks, SHA-256) with a water-coloured progress bar showing the exact percentage, hidden on completion, with a warning and the reason when stopped or incomplete. Ollama pulls run on the server with total progress over all layers, cancel and resume.
- **Auto:FREE:** discovers and ranks free models from your saved providers and switches automatically on quota exhaustion, failure or silence.
- **Models folder** (`SnokCode/models`): every `.gguf` is listed; Use imports, loads and selects it.
- **8 new providers:** Groq, Cerebras, Mistral AI, SambaNova, Hugging Face, Together AI, Fireworks AI, xAI.
- **Skills pack** from `claude-code-desktop-reference.md` (20 skills, enabled by default) and `/skill` commands.
- **Terminal button** with an icon for Windows, macOS or Linux.
- **Snok Agent AI Team** section in Settings (under development).
- Model switching keeps the same chat; fixed a cancel bug in Ollama downloads.
- 50+ new automated tests (125 in total).

## 5.0.0 — SnokCode AI 5
- Fix: changing the model in the composer no longer opens a new chat. The current session keeps its id, title and history and simply continues on the chosen model (`POST /api/sessions/:id/model`).
- When the new model belongs to another provider, the earlier turns are replayed as text with the next message so it keeps the context; later turns resume normally. The replay is repeated if the first request fails before starting.
- A session cannot be switched while a turn is running.
- 5 new automated tests (73 total).

## 4.0.0 — SnokCode AI 4
- New: **Skills** section in Settings. Every skill (built-in in `skills/`, yours in `data/skills/`) has an on/off switch; enabled skills are announced to the agent from the next message.
- New built-in skill **snok-designer-v1**, enabled by default.
- New: **Recommended models** list (System page) with one-click download: LFM3 1.7B (text), LFM3 VL 2B (vision), LFM3 Audio 2B (audio) and d1 2B (decision) — about 4.9 GB for all four.
- New logo (SnokOS) in the sidebar and as the browser icon.
- New: **Colour themes** in Settings → Appearance: Classic, Ocean, Forest, Sunset, Rose, Midnight and **snok-designer** (tokens from the skill), each with dark and light mode, plus a custom accent colour picker.
- Fix: skills without a description are ignored.
- 8 new automated tests (68 total).

## 3.0.0 — SnokCode AI 3
- Renamed to **SnokCode AI** (SnokCode-AI); new accent colour `#6073ff` in both themes.
- New: Hugging Face model search, quantization picker and one-click download into Ollama (System page).
- New: live download progress (percent / GB); `GET /api/hf/search`, `GET /api/hf/model`, `GET /api/local/progress`.
- Fix: model downloads no longer fail after 5 minutes (Ollama pull is now streamed instead of waiting for response headers).
- Fix: a corrupt `data/settings.json` is set aside (`settings.json.corrupt-<time>`) instead of breaking the dashboard.
- Fix: clear message when the Ollama server is not running; duplicate downloads of one model are refused.
- Version shown in title, sidebar and launcher menu; `npm run bump` raises it by 1.
- 12 new automated tests (60 total).
