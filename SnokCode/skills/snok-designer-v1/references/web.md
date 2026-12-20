# Web route (websites, web apps, any non-Qt UI)

- Start from `assets/web/index.html` (self-contained: sidebar + i18n + theme + dashboard) and `assets/web/server.py` (stdlib HTTP server + `sysstats.py` → `/api/stats`).
- Run: `pip install psutil` (optional `nvidia-ml-py` for NVIDIA GPU) → `python server.py` → http://localhost:8000. Keep `sysstats.py` importable (server.py adds `../shared` to the path).
- Browser JS cannot read CPU/GPU/disks → backend is mandatory for real data. Without it the page shows a visible **Demo** badge with simulated numbers.
- Frameworks (React/Vue/Plotly Dash): keep the same CSS variables, DOM anatomy and i18n keys. Dash: custom CSS `:hover` width transition for the sidebar, `dcc.Interval` (1 s) calling `sysstats.collect()`.
- Non-dashboard pages (login, landing, settings…) still get: left rounded expandable sidebar (if navigation exists), EN/FR/AR, theme toggle, fonts, tokens.
