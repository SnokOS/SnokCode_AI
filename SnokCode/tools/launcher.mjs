import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { ROOT } from '../lib/paths.mjs';
import { APP, APP_TITLE } from '../lib/app-info.mjs';
import { readConfig, saveProfile } from '../lib/config.mjs';
import { PROVIDERS, providerEnvironment } from '../lib/providers.mjs';
import { executableAt, installRuntime, isStubExecutable, repairNativeBinary, runtimeStatus, rollbackRuntime, run } from '../lib/runtime.mjs';
import { startAdapter } from '../lib/adapter.mjs';
import { startExternalAdapter } from '../lib/external-adapter.mjs';
import { startResponsesAdapter } from '../lib/responses-adapter.mjs';
import { applyUpdate, checkForUpdate } from '../lib/updates.mjs';

async function main() {
  let [command, ...args] = process.argv.slice(2);
  if (command === '--quick' || command === '--offline') command = 'cli';
  if (!command) {
    console.log(`\n  ${APP_TITLE.toUpperCase()}\n  Official Snok Code AI · Your choice of model\n\n  1  Open studio dashboard\n  2  Launch Snok Code AI terminal\n  3  Configure providers\n  4  Set up local models\n  5  Repair / update pinned runtime\n  6  Roll back runtime\n  7  Check for app updates (SnokOS/SnokCode_AI)\n  8  Download & apply app update\n`);
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = (await rl.question('Choose [1]: ')).trim(); rl.close();
    command = ({ '1': 'dashboard', '2': 'cli', '3': 'dashboard', '4': 'local-setup', '5': 'update', '6': 'rollback', '7': 'check-update', '8': 'app-update' })[answer] || 'dashboard';
  }
  if (command === 'install' || command === 'update') return console.log(await installRuntime({ onOutput: s => process.stdout.write(s) }));
  if (command === 'rollback') return rollbackRuntime();
  if (command === 'status') return console.log(JSON.stringify(await runtimeStatus(), null, 2));
  if (command === 'check-update') return console.log(JSON.stringify(await checkForUpdate(), null, 2));
  if (command === 'app-update') return console.log(await applyUpdate({ onOutput: s => process.stdout.write(s) }));
  if (command === 'use-ollama') {
    if(!args[0]) throw new Error('Provide the installed Ollama model name');
    saveProfile({provider:'ollama',auth:'api',baseUrl:PROVIDERS.ollama.baseUrl,key:'',model:args[0]});
    return console.log(`Ollama profile configured for ${args[0]}. Start its server in System before launching a session.`);
  }
  if (command === 'local-setup') {
    if (process.platform !== 'win32') return run('bash', [join(ROOT,'tools/setup_local_models.sh')], { stdio: 'inherit', cwd: ROOT });
    const script = join(ROOT,'tools/setup_local_models.ps1');
    const args = ['-NoLogo','-NoProfile','-ExecutionPolicy','Bypass','-File',script];
    try { return await run('powershell.exe', args, { stdio: 'inherit', cwd: ROOT }); }
    catch (error) {
      if (error?.code !== 'ENOENT') throw error;
      return run('pwsh.exe', args, { stdio: 'inherit', cwd: ROOT });
    }
  }
  if (!['dashboard','cli','resume'].includes(command)) throw new Error('Commands: dashboard, cli, resume <session-id>, install, update, rollback, status, local-setup, check-update, app-update');
  let executable = executableAt();
  if (executable && isStubExecutable(executable)) {
    process.stdout.write('Repairing the portable Snok Code AI native executable...\n');
    if (!repairNativeBinary()) executable = null;
  }
  if (!executable) await installRuntime({ onOutput: s => process.stdout.write(s) });
  if (command === 'dashboard') {
    const { startDashboard } = await import('../dashboard/server.mjs');
    let dashboard;
    try { dashboard = await startDashboard(); }
    catch (error) {
      if (error?.code !== 'EADDRINUSE') throw error;
      console.log(`Port ${process.env.PORTABLE_AI_PORT || 3000} is already in use; starting the studio on a free port...`);
      dashboard = await startDashboard({ port: 0 });
    }
    console.log(`\n${APP.display} studio: ${dashboard.url}\nKeep this terminal open. Ctrl+C stops the studio.`);
    if (!process.env.PORTABLE_AI_NO_OPEN) {
      const op = process.platform === 'darwin' ? ['open',[dashboard.url]] : process.platform === 'win32' ? ['rundll32.exe',['url.dll,FileProtocolHandler',dashboard.url]] : ['xdg-open',[dashboard.url]];
      const child = spawn(op[0],op[1],{ stdio:'ignore',detached:true }); child.on('error',()=>{}); child.unref();
    }
    const stop = async () => { await dashboard.close(); process.exit(0); }; process.once('SIGINT',stop); process.once('SIGTERM',stop); return;
  }
  let config = readConfig(); let profile = config.profiles[config.active];
  if (!profile) {
    if (!process.stdin.isTTY) throw new Error('Configure a provider in the dashboard first');
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question('No provider configured. Use official Anthropic account login? [y/N] '); rl.close();
    if (answer.toLowerCase() !== 'y') throw new Error('Run the dashboard to configure any provider');
    saveProfile({ provider:'anthropic', auth:'login', model:'sonnet', baseUrl: PROVIDERS.anthropic.baseUrl });
    config = readConfig(); profile = config.profiles[config.active];
  }
  if (command === 'resume') {
    if (!args[0] || !/^[a-zA-Z0-9-]+$/.test(args[0])) throw new Error('Provide a Snok Code AI session ID');
    args = ['--resume',...args];
  }
  if (args.some(a => /dangerously-skip-permissions|permission-mode=bypassPermissions/.test(a)) || args.includes('bypassPermissions')) {
    if (!process.stdin.isTTY) throw new Error('Turbo mode requires an interactive confirmation');
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question('Turbo mode can execute commands and change files without asking. Type TURBO: '); rl.close();
    if (!['TURBO','UNRESTRICTED'].includes(answer)) throw new Error('Turbo mode cancelled');
  }
  const useAdapter = PROVIDERS[profile.provider].transport === 'openai';
  const adapter = !useAdapter ? null : profile.adapter === 'external' ? await startExternalAdapter(profile) : profile.adapter === 'responses' ? await startResponsesAdapter(profile) : await startAdapter(profile);
  const env = providerEnvironment(profile, { adapter });
  const prefs = config.preferences || {};
  if (adapter && !prefs.thinking) env.MAX_THINKING_TOKENS = '0';
  if (prefs.thinking && prefs.effort) env.CLAUDE_CODE_EFFORT_LEVEL = prefs.effort;
  console.log(`\nOfficial Snok Code AI → ${PROVIDERS[profile.provider].name} / ${profile.model}${useAdapter && profile.adapter === 'external' ? ` · external adapter (${profile.toolFormat || 'native'})` : useAdapter && profile.adapter === 'responses' ? ' · Responses API adapter' : ''}\nNon-Anthropic models have provider-dependent feature compatibility.\n`);
  try { await run(executableAt(), ['--model',profile.model,...args], { stdio:'inherit', env, cwd: process.cwd() }); }
  finally { await adapter?.close(); }
}
main().catch(e => { console.error(`\n${APP.name}: ${e.message}`); process.exitCode=1; });
