// Opens the host system's own terminal window in a folder (Windows Terminal/PowerShell, macOS Terminal, or the first Linux terminal found).
import { spawn } from 'node:child_process';
import { statSync } from 'node:fs';

const LINUX = [['x-terminal-emulator', () => []], ['gnome-terminal', cwd => [`--working-directory=${cwd}`]], ['konsole', cwd => ['--workdir', cwd]], ['xfce4-terminal', cwd => [`--working-directory=${cwd}`]],
  ['kitty', cwd => ['--directory', cwd]], ['alacritty', cwd => ['--working-directory', cwd]], ['xterm', () => []]];
const trySpawn = (spawnFn, bin, args, cwd) => new Promise(resolve => {
  let child; try { child = spawnFn(bin, args, { cwd, detached: true, stdio: 'ignore', windowsHide: false }); } catch { return resolve(false); }
  child.once('error', () => resolve(false)); child.once('spawn', () => { child.unref?.(); resolve(true); });
});
export const terminalKind = (platform = process.platform) => platform === 'win32' ? 'windows' : platform === 'darwin' ? 'macos' : 'linux';
export async function openTerminal(cwd, { platform = process.platform, spawnFn = spawn } = {}) {
  let stat; try { stat = statSync(cwd); } catch {} if (!stat?.isDirectory()) throw new Error('That folder does not exist');
  if (platform === 'win32') {
    if (await trySpawn(spawnFn, 'wt.exe', ['-d', cwd], cwd)) return { terminal: 'Windows Terminal' };
    if (await trySpawn(spawnFn, 'cmd.exe', ['/c', 'start', 'SnokCode AI', '/D', cwd, 'powershell.exe', '-NoExit'], cwd)) return { terminal: 'PowerShell' };
  } else if (platform === 'darwin') {
    if (await trySpawn(spawnFn, 'open', ['-a', 'Terminal', cwd], cwd)) return { terminal: 'Terminal' };
  } else for (const [bin, args] of LINUX) if (await trySpawn(spawnFn, bin, args(cwd), cwd)) return { terminal: bin };
  throw new Error('No terminal program was found on this computer. Open one yourself and run: cd "' + cwd + '"');
}
