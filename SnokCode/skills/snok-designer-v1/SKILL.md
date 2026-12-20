---
name: snok-designer-v1
description: Snok-Designer_v1 is the user's personal, permanent UI design system. Use it ALWAYS whenever the user mentions "Snok-Designer_v1", "Snok Designer", "Snok-Designer", "snok", or says "use my skill/design" for any app, website, dashboard, desktop program, admin panel or UI. Applies the Eden-style expandable rounded sidebar (hover to expand, on the LEFT), EN/FR/AR languages with correct RTL/LTR, dark/light toggle (default dark), Nova + best Arabic fonts, and a real-time system dashboard (CPU/RAM/GPU/Network rings, system info table + OS logo, disk bars with colour thresholds). For desktop apps it MUST be built with Qt Designer (.ui + PySide6). For websites/other UIs the same design with all its properties is used. Trigger even if the user only writes the skill name plus a short request (e.g. the skill name followed by "make a login page"). مهارة التصميم الدائمة للمستخدم - تُستخدم بمجرد ذكر اسمها.
---

# Snok-Designer_v1  (skill id: snok-designer-v1)

Permanent design system. When the user names this skill, **every** rule below is mandatory and applies to the whole project (all pages/windows), not only the first screen. Do not ask the user to repeat the spec.

## 0. Workflow (always follow)

1. **Detect target** from the request:
   - Desktop program / app → **Qt Designer route** (`references/qt-designer.md`). Deliver `.ui` files + PySide6 code, never a web wrapper unless asked.
   - Website / web app / any other UI (mobile mock, presentation, HTML artifact…) → **Web route** (`references/web.md`) — same visual design, same properties.
2. **Read** the references you need:
   - `references/design-spec.md` — tokens (colours, radius, sizes, motion), sidebar anatomy. **Always read.**
   - `references/fonts.md` — Nova + Arabic font choice and stacks. **Always read.**
   - `references/dashboard-spec.md` — only if the project has (or should have) a Dashboard.
3. **Start from the templates** in `assets/` instead of rewriting from scratch:
   - Web: `assets/web/index.html` + `assets/web/server.py` (real data over `/api/stats`).
   - Qt: `assets/qt/widgets.py`, `assets/qt/theme.py`, `assets/qt/main_example.py`.
   - Real system data (both routes): `assets/shared/sysstats.py` (psutil + GPU).
4. **Adapt** menu items/pages to the user's project but keep the design identical.
5. **Run the checklist** (section 7) before delivering. Tell the user briefly what was applied.

## 1. Sidebar (if the design has or supports a sidebar)

- Expandable: collapsed **icon rail** by default, **expands on mouse hover**, collapses on mouse leave (animated ~220 ms, ease-out). It overlays/pushes nothing unexpectedly: content keeps the rail width as its left margin; the expanded panel floats above.
- Always on the **LEFT** edge (physical left, also in Arabic/RTL — the user explicitly asked for the menu on the left). Inside the panel, text/icon order follows the language direction.
- **All corners rounded** (panel radius 18, items/search = full pill, avatar = circle). The panels float with a margin from the window edge (never flush/square).
- Layout top → bottom: logo (mark + "Snok" wordmark when expanded) → search pill → main items (active item = solid blue pill with white icon/text) → divider gap → group items with chevron (Resources, Help) → Settings → flexible space → language switch (EN/FR/AR) + theme toggle icon → user profile (blue circle avatar, name, role).
- Hover state on items = subtle surface fill + full pill. Active = `--primary` fill.
- Rail and expanded states both use the same icons; labels fade in after width animation starts.

## 2. Languages

- Exactly three: **EN (default), FR, AR**. A switcher lives in the sidebar footer (cycles or segmented EN/FR/AR).
- AR ⇒ `dir="rtl"`, Arabic font stack, mirrored internal order, Arabic-Indic digits optional (default: keep Western digits for metrics so charts stay readable; offer a setting).
- EN/FR ⇒ `ltr`, Nova fonts. Every user-visible string goes through an i18n dictionary — no hard-coded text.
- Persist the choice (web: localStorage; Qt: QSettings).

## 3. Theme

- Sun/moon **icon button** toggles dark/light. **Default = dark.** Persist the choice. Follow tokens in `design-spec.md` for both themes; never invent new colours.

## 4. Fonts

Latin (EN/FR): the **Nova** family (Nova Cut, Flat, Mono, Oval, Round, Script, Slim, Square). Arabic: choose from Nawar, Flat, Frutiger Arabic, Kufyan, Salim, Khawaja, Falak according to the design type. Full decision table + fallbacks in `references/fonts.md`. Font direction/alignment must always match the active language.

## 5. Dashboard (if present)

Real-time, **real machine data** (never fake without a visible "Demo" badge): CPU / RAM / GPU rings in blue, Network as double ring (download green outer, upload red inner smaller, percentages stacked inside), System-information table with OS logo at the bottom-right, then all disks with colour-threshold bars. Details: `references/dashboard-spec.md`.

## 6. Constraints

- Web pages cannot read hardware by themselves → always ship the tiny Python backend (`server.py`); say so to the user.
- Qt apps read data directly via `sysstats.py` in a `QTimer` (1 s), never in the GUI thread if a call can block (GPU query) → use `QThreadPool`/worker.
- Accessibility: contrast ≥ 4.5:1 for text, focus ring on every interactive element, keyboard access (Tab opens expanded sidebar too via `:focus-within`).
- Keep animations ≤ 250 ms; respect `prefers-reduced-motion`.

## 7. Delivery checklist

- [ ] Sidebar on the left, rounded, hover-expand, same anatomy as spec
- [ ] EN/FR/AR present, EN default, RTL correct for AR
- [ ] Theme toggle icon, dark default
- [ ] Nova fonts for EN/FR, Arabic font per fonts.md, with fallbacks
- [ ] Dashboard rules (if applicable) with real data
- [ ] Qt Designer `.ui` used for desktop apps
- [ ] No hard-coded strings/colours (tokens only)
- [ ] Tested: collapse/expand, language switch, theme switch, no clipped numbers in rings

## 8. Extending the skill

Missing something (new component)? Follow the same tokens, add it under `references/components.md` style notes and tell the user what was added. Version bumps → copy folder to `Snok-Designer_v2`.
