// The real page in a hidden Chrome, without any package. Skipped when Chrome is not there.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { KEY, temp, tv, until, wait } from './help.mjs';

const { ProgramFiles: P = '', 'ProgramFiles(x86)': P86 = '', LOCALAPPDATA: L = '' } = process.env;
const CHROME = [...[P, P86, L].map(d => path.join(d, 'Google/Chrome/Application/chrome.exe')), '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(f => fs.existsSync(f));

async function chrome(t) {
  const dir = temp(), p = spawn(CHROME, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-component-update', '--disable-background-networking', '--remote-debugging-port=0', `--user-data-dir=${dir}`, 'about:blank'], { stdio: 'ignore' });
  const file = path.join(dir, 'DevToolsActivePort'), [port, at] = (await until(() => { try { const l = fs.readFileSync(file, 'utf8').split('\n'); return l[1] && l; } catch { return null; } }, 30e3));
  const ws = new WebSocket(`ws://127.0.0.1:${port}${at}`), waiting = new Map(), errors = []; let n = 0; await new Promise(r => { ws.onopen = r; });
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) waiting.get(d.id)(d.result ?? {}); else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text); };
  const send = (method, params, sessionId) => new Promise(r => { waiting.set(++n, r); ws.send(JSON.stringify({ id: n, method, params, sessionId })); });
  t.after(async () => { const gone = new Promise(r => p.on('close', r)); send('Browser.close'); await Promise.race([gone, wait(8e3)]);
    if (p.exitCode === null) process.platform === 'win32' ? spawnSync('taskkill', ['/pid', p.pid, '/T', '/F']) : p.kill(); // with its helpers, they hold the profile
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch { console.log(`Could not delete ${dir}`); } });
  const open = async (url, width = 1280) => {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', newWindow: true }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }), s = (m, a) => send(m, a, sessionId);
    await s('Runtime.enable'); await s('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false }); await s('Emulation.setFocusEmulationEnabled', { enabled: true }); await s('Page.navigate', { url });
    const js = async expression => { const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result?.value; };
    const sees = async (what, ms = 30e3) => { for (const end = Date.now() + ms; Date.now() < end; await wait(50)) if (await js(what).catch(() => false)) return; throw new Error(`never: ${what}`); };
    const key = async k => { for (const type of ['rawKeyDown', 'keyUp']) await s('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: { Escape: 27, Tab: 9 }[k] }); };
    await sees(`/^Claude is/.test(document.querySelector('#home .state')?.textContent)`);
    return { js, sees, key, close: () => send('Target.closeTarget', { targetId }) };
  };
  return { open, errors };
}

test('the page: steps, copying, sessions, meeting people', { skip: !CHROME && 'Chrome is not on this computer', timeout: 90e3 }, async t => {
  const { own, post } = await tv(t), { open, errors } = await chrome(t), a = await open(`${own}/#${KEY}`), text = id => a.js(`document.querySelector('${id}').textContent`);
  const hook = (session, event, id, name, tool) => post('/hook', { session, event, id, name, tool, cwd: `D:/${session}` });

  await hook('s1', 'UserPromptSubmit'); await hook('s1', 'PostToolUse', 1, 'Edit', { file_path: 'D:/s1/cats in hats <img src=x onerror=alert(1)>.py', new_string: '<b>x</b>' });
  await a.js(`go1.focus(); go1.click()`); await a.sees(`document.querySelectorAll('#steps li').length === 1`);
  assert.equal(await a.js(`document.querySelectorAll('#steps img, #steps b').length`), 0, 'names and code are text, never HTML');
  assert.equal(await a.js('document.activeElement.id'), 'knob', 'the focus is not lost with the button that was clicked');
  await a.js(`navigator.clipboard.writeText = async x => { window.copied = x; }; document.querySelector('#steps button').click()`); await a.sees(`told.textContent.startsWith('Copied')`);
  assert.equal(await a.js('copied'), 'Do not change cats in hats <img src=x onerror=alert(1)>.py. If you already did, undo that change.');

  await hook('s2', 'UserPromptSubmit'); await hook('s2', 'PostToolUse', 2, 'Read', { file_path: 'D:/s2/other.py' }); await a.sees(`which.options.length === 2`);
  assert.equal(await a.js('which.value'), 's1', 'a second busy session does not take the screen');
  await a.js(`which.value = 's2'; which.onchange()`); await a.sees(`steps.textContent.includes('other.py')`);

  await hook('s1', 'Notification'); await a.sees(`document.querySelector('#show .state.asks')?.textContent.startsWith('Claude in s1 asked for you 0:0')`); assert.match(await a.js('document.title'), /^Claude in s1 asked for you - /);
  assert.equal(await a.js(`getComputedStyle(document.querySelector('#show .asks b')).color === getComputedStyle(document.querySelector('#show .asks')).backgroundColor`), false, 'the time can be read');
  await hook('s1', 'Stop'); await a.sees(`!document.querySelector('.asks')`);

  const join = line => `line.value = '${line}'; free.checked = true; setup.requestSubmit()`, b = await open(`${own}/#${KEY}`);
  await a.js(join('a shop in react')); await b.js(join('a game in react')); await a.sees('!room.hidden'); assert.equal(await text('#same'), 'You both wrote: react'); assert.equal(await text('#told'), '');
  await b.js(`msg.value = 'hello <i>you</i>'; say.requestSubmit()`); await a.sees(`talk.textContent.includes('They: hello <i>you</i>')`);
  await a.key('Escape'); assert.equal(await a.js('show.hidden'), false, 'Esc does not hide a running chat');
  await a.js('report.click()'); assert.equal(await a.js('show.inert && panel.inert && !ask.hidden'), true, 'Tab stays with the question'); await a.key('Escape'); assert.equal(await a.js('show.inert || !ask.hidden'), false);

  const c = await open(`${own}/#${KEY}`, 683); assert.equal(await c.js(`second.getBoundingClientRect().height > 0 && second.getBoundingClientRect().bottom <= innerHeight && box.getBoundingClientRect().bottom <= second.getBoundingClientRect().top`), true, 'the second TV can be opened from half a screen');
  await a.js(`msg.value = 'my phone is 98765'`); await c.js(join('a bot')); await b.js(`document.querySelector('#stop').click()`); await a.sees(`job.textContent === 'a bot'`);
  assert.equal(await a.js('msg.value'), '', 'half a message does not go to the next person');
  await a.js(`talk.querySelector('button').click()`); await a.sees(`talk.textContent.startsWith('Reported')`); assert.equal(await a.js('room.hidden'), false, 'reporting the one before keeps the new chat');
  await c.close(); await a.sees('!hold.hidden && !report1.hidden'); assert.equal(await text('#holdline'), 'They left.');
  await a.js(`report1.click(); [...ask.querySelectorAll('button')].find(x => x.textContent === 'Report').click()`); await a.sees(`holdline.textContent.startsWith('Reported')`);
  assert.deepEqual(errors, []);
});
