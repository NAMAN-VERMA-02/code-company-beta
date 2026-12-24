import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { startServer } from '../server.mjs';
import { homeFor, KEY, tv, until } from './help.mjs';

test('another website cannot reach the TV', async t => {
  const { call, own, port } = await tv(t);
  const body = JSON.stringify({ event: 'UserPromptSubmit', session: 's1', cwd: 'D:/shop' }), good = { 'x-key': KEY, origin: own };
  const code = headers => call('POST', '/hook', { headers, body }).then(r => r.code);
  assert.equal(await code({ origin: own }), 403, 'no key');
  assert.equal(await code({ ...good, 'x-key': 'k'.repeat(47) + 'x' }), 403, 'wrong key');
  assert.equal(await code({ ...good, origin: 'https://evil.example' }), 403, 'other website');
  assert.equal(await code({ ...good, origin: 'http://127.0.0.1:1' }), 403, 'other local page');
  assert.equal(await code({ ...good, host: `evil.example:${port}` }), 403, 'a name pointed at this computer');
  assert.equal(await code(good), 200, 'our own page');
});

test('events need the key, and the page itself does not contain it', async t => {
  const { call } = await tv(t);
  assert.equal((await call('GET', '/events')).code, 403);
  for (const f of ['/', '/page.js', '/style.css']) { const r = await call('GET', f); assert.equal(r.code, 200, f); assert.ok(!r.text.includes(KEY)); }
  assert.equal((await call('GET', '/../home.mjs', { headers: { 'x-key': KEY } })).code, 404);
});

test('broken and huge bodies are refused', async t => {
  const { call } = await tv(t), send = body => call('POST', '/hook', { headers: { 'x-key': KEY }, body }).then(r => r.code);
  assert.equal(await send('{'), 400); assert.equal(await send('null'), 400); assert.equal(await send(`"${'x'.repeat(70e3)}"`), 413);
});

test('in the background it switches off when no TV window is open, and stays on while one is', async () => {
  const server = await startServer({ port: 0, key: KEY, aloneMs: 500 }); let off = false; server.on('close', () => { off = true; });
  const window = new AbortController(); await fetch(`http://127.0.0.1:${server.address().port}/events?key=${KEY}`, { signal: window.signal });
  await new Promise(r => setTimeout(r, 2200)); assert.equal(off, false);
  window.abort(); await until(() => off, 5e3);
});

test('starting it a second time says so and ends', async t => {
  const { port } = await tv(t), p = spawn(process.execPath, [fileURLToPath(new URL('../tv.mjs', import.meta.url))], { env: { ...process.env, CODE_COMPANY_HOME: homeFor(port), CODE_COMPANY_PORT: port, CODE_COMPANY_NO_OPEN: '1' } });
  let said = '', code = null; p.stdout.on('data', d => { said += d; }); p.on('close', c => { code = c; }); t.after(() => p.kill());
  await until(() => code !== null); assert.equal(code, 0); assert.match(said, /already on/);
});
