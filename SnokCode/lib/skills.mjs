// Skills library: folders containing SKILL.md (name + description frontmatter, then instructions).
// Bundled skills live in <app>/skills, user skills in <data>/skills. Each can be switched on or off in Settings.
// Enabled skills are announced to the agent through the system prompt; the agent reads the SKILL.md itself when a request matches.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { ROOT, DATA, CONFIG } from './paths.mjs';
import { readConfig, writeJSON } from './config.mjs';

export const skillRoots = () => [{ dir: join(ROOT, 'skills'), source: 'bundled' }, { dir: join(DATA, 'skills'), source: 'user' }];
const SKILL_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;

export function parseFrontmatter(text) {
  const match = String(text).replace(/^\uFEFF/, '').match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return {};
  const lines = match[1].split(/\r?\n/), out = {};
  for (let i = 0; i < lines.length; i++) {
    const kv = lines[i].match(/^([A-Za-z][\w-]*):\s*(.*)$/); if (!kv) continue;
    let [, key, value] = kv; value = value.trim();
    if (/^[>|][+-]?$/.test(value)) { const parts = []; while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1])) parts.push(lines[++i].trim()); value = parts.join(' '); }
    else if (value.startsWith('"')) { try { value = JSON.parse(value); } catch { value = value.replace(/^"|"$/g, ''); } }
    else if (value.startsWith("'") && value.endsWith("'")) value = value.slice(1, -1).replace(/''/g, "'");
    out[key] = value;
  }
  return out;
}

function discover() {
  const found = new Map();
  for (const { dir, source } of skillRoots()) {
    let names = []; try { names = readdirSync(dir); } catch { continue; }
    for (const id of names.sort()) {
      if (!SKILL_ID.test(id) || found.has(id)) continue;
      const folder = join(dir, id), file = join(folder, 'SKILL.md');
      try { if (!statSync(folder).isDirectory() || !existsSync(file)) continue; } catch { continue; }
      let meta = {}; try { meta = parseFrontmatter(readFileSync(file, 'utf8')); } catch { continue; }
      const description = String(meta.description || '').trim();
      if (!description) continue; // a skill without a description can never be matched to a request
      found.set(id, { id, name: String(meta.name || id), description, source, folder, file });
    }
  }
  return [...found.values()];
}

export function listSkills() {
  const flags = readConfig().preferences?.skills || {};
  return discover().map(s => ({ ...s, enabled: flags[s.id] !== false }));
}
export const publicSkills = () => listSkills().map(({ folder, file, ...rest }) => rest);

export function setSkillEnabled(id, enabled) {
  if (typeof enabled !== 'boolean') throw new Error('enabled must be true or false');
  if (!discover().some(s => s.id === id)) throw new Error('Unknown skill');
  const config = readConfig();
  config.preferences = { ...(config.preferences || {}), skills: { ...(config.preferences?.skills || {}), [id]: enabled } };
  mkdirSync(DATA, { recursive: true });
  writeJSON(CONFIG, config);
  return publicSkills();
}

const clip = (text, max) => text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
// The list is kept short on purpose: it is sent with every request, and small local models have small contexts.
export function skillsPrompt() {
  const active = listSkills().filter(s => s.enabled);
  if (!active.length) return { append: '', dirs: [] };
  const roots = skillRoots().filter(r => active.some(s => s.source === r.source));
  const lines = active.map(s => `- ${s.id}: ${clip(s.description.replace(/\s+/g, ' '), 260)}`);
  const append = ['# Enabled skills',
    `Each skill is a folder with a SKILL.md: ${roots.map(r => `${r.dir}${sep}<name>${sep}SKILL.md`).join(' or ')}.`,
    'When a request matches a skill, first read its SKILL.md with the Read tool and follow it exactly; open the reference files it mentions only when needed. The user can also invoke one by starting a message with /<name>.',
    ...lines].join('\n');
  return { append, dirs: roots.map(r => r.dir) };
}

// "/code-review src/" -> an instruction to apply that skill. Only enabled skills are expanded; anything else is sent unchanged.
export function expandSlashCommand(prompt) {
  const text = String(prompt);
  const dh = text.match(/^\s*\/dh(?:\s+([\s\S]*))?$/i);
  if (dh) {
    const task = (dh[1] || '').trim();
    return [
      'The user invoked /DH to automatically repair and professionally enhance the attached image(s).',
      'The dashboard has already applied automatic image enhancement (white balance, exposure, contrast, vibrance, and edge sharpening) while preserving facial features, identity, and geometry unchanged.',
      'Inspect the attached enhanced image(s) and confirm the improvements. Do not alter or regenerate faces or facial features.',
      task ? `Additional user request: ${task}` : 'If there is no extra request, briefly summarize the improvements in the user\'s language (match the language of the user\'s message or recent conversation).'
    ].join('\n');
  }
  const match = text.match(/^\s*\/([A-Za-z0-9][A-Za-z0-9._-]*)(?:\s+([\s\S]*))?$/);
  if (!match) return prompt;
  const skill = listSkills().find(s => s.enabled && s.id.toLowerCase() === match[1].toLowerCase());
  if (!skill) return prompt;
  const task = (match[2] || '').trim();
  return `Use the "${skill.id}" skill for this request: first read ${skill.file} with the Read tool and follow it exactly.\n\nUser request: ${task || '(no extra details: apply the skill to the current project)'}`;
}
