import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
export const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
export const DATA = process.env.PORTABLE_AI_DATA_DIR || join(ROOT, 'data');
export const PLATFORM = `${process.platform}-${process.arch}`;
export const RUNTIME = join(ROOT, 'engine', PLATFORM, 'current');
export const CONFIG = join(DATA, 'settings.json');
export const LOGS = join(DATA, 'logs');
export const CHAT_WORKSPACE = join(DATA, 'conversations');
// Each provider account gets its own runtime config directory. The default
// profile keeps the historical "<provider>-<auth>" folder so existing native
// sessions continue to be found after upgrading.
export function profileDirectory(profile = {}) {
  const base = profile.provider || profile.id || 'custom';
  const id = profile.id || base;
  const auth = profile.auth || 'api';
  if (id === base) return `${base}-${auth}`;
  const suffix = id.startsWith(`${base}-`) ? id : `${base}-${id}`;
  return `${suffix}-${auth}`;
}
