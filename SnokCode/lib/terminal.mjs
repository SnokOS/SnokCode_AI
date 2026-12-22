// Opens the host system's own terminal window in a folder (Windows Terminal/PowerShell, macOS Terminal, or the first Linux terminal found).
import { spawn } from 'node:child_process';
import { statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ROOT } from './paths.mjs';

const LINUX = [
  ['x-terminal-emulator', (cwd, command) => command ? ['-e', ...command] : []],
  ['gnome-terminal', (cwd, command) => command ? [`--working-directory=${cwd}`, '--', ...command] : [`--working-directory=${cwd}`]],
  ['konsole', (cwd, command) => command ? ['--workdir', cwd, '-e', ...command] : ['--workdir', cwd]],
  ['xfce4-terminal', (cwd, command) => command ? [`--working-directory=${cwd}`, '-x', ...command] : [`--working-directory=${cwd}`]],
  ['kitty', (cwd, command) => command ? ['--directory', cwd, ...command] : ['--directory', cwd]],
  ['alacritty', (cwd, command) => command ? ['--working-directory', cwd, '-e', ...command] : ['--working-directory', cwd]],
  ['xterm', (cwd, command) => command ? ['-e', ...command] : []]
];
const trySpawn = (spawnFn, bin, args, cwd) => new Promise(resolve => {
  let child; try { child = spawnFn(bin, args, { cwd, detached: true, stdio: 'ignore', windowsHide: false }); } catch { return resolve(false); }
  child.once('error', () => resolve(false)); child.once('spawn', () => { child.unref?.(); resolve(true); });
});
const commandArgs = command => Array.isArray(command) ? command.map(String).filter(Boolean) : typeof command === 'string' && command.trim() ? command.trim().split(/\s+/) : null;
const shellQuote = value => `'${String(value).replace(/'/g, `'\\''`)}'`;
export const terminalKind = (platform = process.platform) => platform === 'win32' ? 'windows' : platform === 'darwin' ? 'macos' : 'linux';
// Command that launches the Snok Code AI terminal (Claude Code CLI) from the project launchers.
export function snokTerminalCommand(platform = process.platform) {
  const appRoot = dirname(ROOT);
  if (platform === 'win32') return ['powershell.exe', '-NoExit', '-Command', `& '${join(appRoot, 'START.bat').replace(/'/g, "''")}' cli`];
  return ['bash', join(appRoot, 'start.sh'), 'cli'];
}
export async function openTerminal(cwd, { platform = process.platform, spawnFn = spawn, command = null } = {}) {
  let stat; try { stat = statSync(cwd); } catch {} if (!stat?.isDirectory()) throw new Error('That folder does not exist');
  const cmd = commandArgs(command);
  if (platform === 'win32') {
    if (await trySpawn(spawnFn, 'wt.exe', cmd ? ['-d', cwd, ...cmd] : ['-d', cwd], cwd)) return { terminal: 'Windows Terminal' };
    if (await trySpawn(spawnFn, 'cmd.exe', ['/c', 'start', 'SnokCode AI', '/D', cwd, ...(cmd || ['powershell.exe', '-NoExit'])], cwd)) return { terminal: 'PowerShell' };
  } else if (platform === 'darwin') {
    if (cmd) {
      const script = `cd ${shellQuote(cwd)} && ${cmd.map(shellQuote).join(' ')}`;
      if (await trySpawn(spawnFn, 'osascript', ['-e', `tell application "Terminal" to do script ${JSON.stringify(script)}`, '-e', 'tell application "Terminal" to activate'], cwd)) return { terminal: 'Terminal' };
    } else if (await trySpawn(spawnFn, 'open', ['-a', 'Terminal', cwd], cwd)) return { terminal: 'Terminal' };
  } else for (const [bin, args] of LINUX) if (await trySpawn(spawnFn, bin, args(cwd, cmd), cwd)) return { terminal: bin };
  throw new Error('No terminal program was found on this computer. Open one yourself and run: cd "' + cwd + '"');
}
