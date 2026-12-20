// Raises the app version by 1 (major) after every change: 3.0.0 -> 4.0.0.
// The dashboard title and the sidebar read it from package.json through lib/app-info.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../lib/paths.mjs';
const file = join(ROOT, 'package.json');
const pkg = JSON.parse(readFileSync(file, 'utf8'));
const major = Number(String(pkg.version).split('.')[0]);
if (!Number.isInteger(major)) throw new Error(`Unreadable version: ${pkg.version}`);
const next = `${major + 1}.0.0`;
pkg.version = next;
writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n');
console.log(`SnokCode AI ${pkg.version.split('.')[0]}  (${next})`);
