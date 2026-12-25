import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');

const windowsScripts = [
  '../../START.bat',
  '../../RESUME.bat',
  '../tools/Change_Provider.bat',
  '../tools/Open_Dashboard.bat',
  '../tools/Create_Windows_Shortcuts.bat',
  '../tools/Setup_Local_Models.bat',
  '../tools/bootstrap.ps1',
  '../tools/install_windows_shortcuts.ps1',
  '../tools/setup_local_models.ps1'
];

test('Windows launchers and PowerShell scripts use ASCII and CRLF line endings', () => {
  for (const file of windowsScripts) {
    const text = read(file);
    assert.match(text, /\r\n/, `${file} uses CRLF`);
    assert.equal(text.replace(/\r\n/g, '').includes('\n'), false, `${file} has no bare LF`);
    assert.equal(/[^\x00-\x7F]/.test(text), false, `${file} is ASCII`);
  }
});

test('START.bat resolves PowerShell, runs bootstrap, and preserves exit codes', () => {
  const start = read('../../START.bat');
  assert.match(start, /bootstrap\.ps1/);
  assert.match(start, /-ExecutionPolicy Bypass/);
  assert.match(start, /-File "%Bootstrap%"/);
  assert.match(start, /where powershell\.exe/);
  assert.match(start, /where pwsh\.exe/);
  assert.match(start, /set "PortableExitCode=%errorlevel%"/);
  assert.match(start, /exit \/b %PortableExitCode%/);
  assert.match(start, /PORTABLE_AI_NO_PAUSE/);
  assert.match(start, /bootstrap\.log/);
  assert.match(start, /runtime-install\.log/);
  const resume = read('../../RESUME.bat');
  assert.match(resume, /call "%~dp0START\.bat" resume %\*/);
  assert.match(resume, /exit \/b %PortableExitCode%/);
});

test('bootstrap.ps1 avoids fragile PowerShell 5.1 constructs and has download fallbacks', () => {
  const ps = read('../tools/bootstrap.ps1');
  assert.doesNotMatch(ps, /New-Object\s+System\.Net\.Http\.HttpClient\s*\(/, 'no C#-style New-Object constructor');
  assert.doesNotMatch(ps, /\[System\.Runtime\.InteropServices\.RuntimeInformation\]::OSArchitecture/, 'no bare RuntimeInformation type lookup');
  assert.match(ps, /New-Object -TypeName System\.Net\.Http\.HttpClient -ArgumentList \$handler/);
  assert.match(ps, /PROCESSOR_ARCHITECTURE/);
  assert.match(ps, /PROCESSOR_ARCHITEW6432/);
  assert.match(ps, /Tls12/);
  assert.match(ps, /System\.Net\.WebClient/);
  assert.match(ps, /Get-PortableText/);
  assert.match(ps, /Expand-PortableArchive/);
  assert.match(ps, /Get-FileHash/);
  assert.match(ps, /bootstrap\.log/);
  assert.match(ps, /exit \$ExitCode/);
  assert.match(ps, /Test-Path -LiteralPath \$NodeExe/);
});

test('helper Windows scripts and local model setup are hardened', () => {
  const shortcuts = read('../tools/install_windows_shortcuts.ps1');
  assert.match(shortcuts, /'dashboard\\assets'/);
  assert.doesNotMatch(shortcuts, /dashboard\\\\assets/);
  const localSetup = read('../tools/setup_local_models.ps1');
  assert.match(localSetup, /Tls12/);
  assert.match(localSetup, /Invoke-PortableCurl/);
  assert.match(localSetup, /Get-Command curl\.exe/);
  assert.match(localSetup, /Invoke-WebRequest -Uri \$Url -OutFile/);
  assert.match(localSetup, /START\.bat/);
  assert.match(localSetup, /\$LASTEXITCODE -ne 0/);
  const launcher = read('../tools/launcher.mjs');
  assert.match(launcher, /pwsh\.exe/);
});
