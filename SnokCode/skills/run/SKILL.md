---
name: run
description: "Use when the user types /run or asks to start, run or launch the project or app and see it working, including installing dependencies and opening the dev server."
---

# Run

Get the project running and show it works.

1. Detect how: read README, package.json scripts, Makefile, Procfile, docker-compose or pyproject. Prefer the documented command.
2. Install dependencies only if they are missing (`npm install`, `pip install -r requirements.txt`, etc.). Mention what you installed.
3. Start the app. Long-running servers must run in the background with output going to a log file, so the session is not blocked (for example `npm run dev > /tmp/app.log 2>&1 &`). Note the process id.
4. Wait for readiness: poll the logged URL or port for up to 30 seconds with `curl`.
5. Report the URL, the command used, and the first lines of the log. If it fails, show the real error and switch to the `debug` skill.
6. Leave the server running only if the user wants to keep using it; otherwise stop the process you started.

Never run destructive commands (database resets, deleting folders) as part of starting an app without asking.
