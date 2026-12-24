#!/usr/bin/env node
// node tv.mjs <project folder>       hook that project up, switch the TV on, open it
// node tv.mjs                        just switch the TV on
// node tv.mjs off <project folder>   take the hooks out of that project
// node tv.mjs --background           what the plugin runs: off by itself after ten minutes without a TV window
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { ensureState } from './home.mjs';
import { install, uninstall } from './install.mjs';
import { startServer } from './server.mjs';

const PORT = Number(process.env.CODE_COMPANY_PORT ?? 4777);
const [first, second] = process.argv.slice(2);
const background = first === '--background', folder = background ? undefined : first === 'off' ? second : first;
try {
  if (first === 'off' && !folder) throw new Error('Which project? node tv.mjs off <project folder>');
  if (folder && !fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`No such folder: ${folder}`);
  if (first === 'off') {
    console.log(`Hooks taken out of ${uninstall(folder)}`);
  } else {
    if (folder) console.log(`Hooks are in ${install(folder)}\nTo take them out: node tv.mjs off "${folder}"`);
    const { key } = ensureState(PORT), address = `http://127.0.0.1:${PORT}/`;
    let already = false;
    try { await startServer({ port: PORT, key, aloneMs: background ? 10 * 60e3 : Infinity }); } catch (e) { if (e.code !== 'EADDRINUSE') throw e; already = true; }
    if (already && !(await fetch(address).then(r => r.text())).includes('<title>Code Company')) throw new Error(`Another program uses port ${PORT}. Set CODE_COMPANY_PORT to a free one.`);
    console.log(`${already ? 'The TV is already on' : 'The TV is on (Ctrl+C switches it off)'}. If Chrome does not open by itself, open this there:\n${address}#${key}`);
    const [open, ...how] = { win32: ['cmd', '/c', 'start', '', 'chrome'], darwin: ['open', '-a', 'Google Chrome'] }[process.platform] ?? ['google-chrome'];
    if (!process.env.CODE_COMPANY_NO_OPEN) spawn(open, [...how, `${address}#${key}`], { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  }
} catch (e) { console.error(e.message); process.exitCode = 1; }
