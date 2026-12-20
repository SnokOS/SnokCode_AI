import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './paths.mjs';
// Single source of truth: package.json. Run `npm run bump` after each change to raise the version by 1.
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
export const SNOK = {
  name: 'SnokOS',
  tagline: 'Build The Future With SnokOS',
  developer: 'Mahez Ben Mohammed',
  description: 'SnokOS is a technology company specializing in web development, software engineering, and system architecture. The team designs and builds websites, software, and systems of all kinds while supporting open-source solutions.',
  services: ['Web Development', 'Software Development', 'System Design', 'Open Source'],
  website: 'https://snokos.github.io/SnokOS/',
  github: 'https://github.com/SnokOS',
  repo: 'https://github.com/SnokOS/SnokCode_AI',
  email: 'SnokSoft@gmail.com',
  phone: '+216 26 360 802',
  location: 'Tunis, Tunisia',
  license: 'MIT'
};
export const APP = { name: 'SnokCode AI', id: 'SnokCode-AI', version: pkg.version, major: Number(String(pkg.version).split('.')[0]) || 0, repository: 'https://github.com/SnokOS/SnokCode_AI', homepage: SNOK.website, author: SNOK.developer };
APP.display = `${APP.name} ${APP.major}`;
export const APP_TITLE = `${APP.display} (v${APP.version})`;
