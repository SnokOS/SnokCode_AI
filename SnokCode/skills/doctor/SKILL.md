---
name: doctor
description: "Use when the user types /doctor or asks to check the health of a project, its setup, dependencies, tools or permissions. Produces a diagnosis report and fixes only what the user approves."
---

# Doctor

Diagnose the health of the current workspace and the tools it needs. Read-only unless the user approves a fix.

Steps:
1. Identify the project type from its files (package.json, pyproject.toml, requirements.txt, go.mod, Cargo.toml, pom.xml, *.csproj, Makefile).
2. Check the toolchain: run the version command for each tool the project needs (node, npm, python, pip, git, docker, compilers). Report missing or outdated tools.
3. Check dependencies: are lock files present and in sync, are installed packages present (node_modules, virtual environment), any obvious audit warnings.
4. Check the repository: `git status`, current branch, uncommitted changes, ignored secrets (.env committed?), large files.
5. Check how the project is run and tested: is there a test command, a build command, CI configuration?
6. Check permissions: can files in the workspace be written; are required ports free when a dev server is expected.

Never print API keys or contents of .env files; mention only that they exist.

Report as a table: **Check - Status (OK / Warning / Problem) - Detail - Suggested fix**. Finish with the three most important actions. For the app itself (runtime, local models, logs) point the user to Settings -> System diagnostics.
