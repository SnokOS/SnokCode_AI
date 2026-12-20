---
name: skill-doctor
description: "Use when the user types /skill-doctor or asks which skills cost the most context, which are unused, overlap or should be turned off."
---

# Skill doctor

Analyse the installed skills. Do NOT open `data/settings.json`: it contains API keys.

1. List the skill folders: bundled skills are in the app's `skills` folder, the user's own are in `data/skills`. Read only the first lines (name and description) of each `SKILL.md`.
2. For every skill estimate its context cost: description length in characters divided by four is roughly the tokens added to every request; the body is only read when the skill is used. Flag descriptions longer than 600 characters (they are cut at 600).
3. Find overlaps: skills whose descriptions trigger on the same requests (for example two review skills).
4. Judge relevance for this workspace: which skills fit the languages and tools present, which never will.
5. Report a table: skill, source, description size, overlap, recommendation (keep / shorten / turn off). Total the always-loaded cost.

Skills are switched on or off by the user in Settings -> Skills. Tell the user which toggles you recommend; you cannot change them yourself.
