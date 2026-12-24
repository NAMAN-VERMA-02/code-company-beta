#!/usr/bin/env node
// node tv.mjs                switch the TV on and open it
// node tv.mjs --background   what the plugin runs: off by itself after ten minutes without a TV window
import { spawn } from 'node:child_process';
import { getKey, saveState } from './home.mjs';
import { startServer } from './server.mjs';

const PORT = Number(process.env.CODE_COMPANY_PORT ?? 4777), what = process.argv[2];
try {
  if (what && what !== '--background') throw new Error('The hooks come with the plugin now. See "Try it" in README.md, then run this without a folder.');
  const key = getKey(), address = `http://127.0.0.1:${PORT}/`;
  let already = false;
  try {
    const server = await startServer({ port: PORT, key, aloneMs: what ? 10 * 60e3 : Infinity });
    try { saveState(PORT, key); } catch (e) { server.close(); throw e; } // without the file no hook finds it, and it would only block the port
  } catch (e) { if (e.code !== 'EADDRINUSE') throw e; already = true; }
  if (already && !(await fetch(address, { signal: AbortSignal.timeout(3000) }).then(r => r.text(), () => '')).includes('<title>Code Company')) throw new Error(`Another program uses port ${PORT}. Set CODE_COMPANY_PORT to a free one.`);
  if (already && (await fetch(`${address}lobby/none`, { method: 'POST', headers: { 'x-key': key }, body: '{}' })).status === 403) throw new Error('A TV is already on, but its key file is gone. End the node process that runs tv.mjs, then try again.');
  console.log(`${already ? 'The TV is already on' : 'The TV is on (Ctrl+C switches it off)'}. If Chrome does not open by itself, open this there:\n${address}#${key}`);
  const [open, ...how] = { win32: ['cmd', '/c', 'start', '', 'chrome'], darwin: ['open', '-a', 'Google Chrome'] }[process.platform] ?? ['google-chrome'];
  if (!process.env.CODE_COMPANY_NO_OPEN) spawn(open, [...how, `${address}#${key}`], { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
} catch (e) { console.error(e.message); process.exitCode = 1; }
