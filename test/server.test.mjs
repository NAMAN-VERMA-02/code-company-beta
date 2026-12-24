import assert from 'node:assert/strict';
import test from 'node:test';
import { startServer } from '../server.mjs';
import { KEY, tv, until } from './help.mjs';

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
  assert.equal(await send('{'), 400); assert.equal(await send('null'), 400); assert.equal(await send(`"${'x'.repeat(400e3)}"`), 413);
});

test('in the background it switches off when no TV window is open, and stays on while one is or while the laptop sleeps', async t => {
  const server = await startServer({ port: 0, key: KEY, aloneMs: 500 }); let off = false; server.on('close', () => { off = true; });
  const window = new AbortController(); await fetch(`http://127.0.0.1:${server.address().port}/events?key=${KEY}`, { signal: window.signal });
  await new Promise(r => setTimeout(r, 2200)); assert.equal(off, false);
  window.abort(); await until(() => off, 5e3);
  const second = await startServer({ port: 0, key: KEY, aloneMs: 5000 }), real = Date.now; t.after(() => second.close()); let gone = false; second.on('close', () => { gone = true; });
  t.mock.method(Date, 'now', () => real() + 3600e3); await new Promise(r => setTimeout(r, 1500)); assert.equal(gone, false, 'an hour of sleep is not an hour alone');
});

test('no request can switch it off, with or without the key', async t => {
  const { call, open, post } = await tv(t), key = { 'x-key': KEY };
  assert.equal((await call('GET', '//', { headers: { host: 'evil.example' } })).code, 400);
  assert.equal((await call('GET', `/events?key=${encodeURIComponent('é'.repeat(48))}`)).code, 403);
  for (const body of [{ session: 's', cwd: 'D:/x', name: 'Edit', tool: { file_path: 5 } }, { session: 's2', cwd: {}, name: 'Read' }, { session: 's3', event: 'PostToolUse', name: 'Bash', tool: { command: [1] } }]) await post('/hook', { event: 'PostToolUse', ...body });
  for (const what of ['__proto__', 'constructor', 'join']) await call('POST', `/lobby/${what}`, { headers: key, body: '{"who":"__proto__"}' });
  assert.ok((await open()).who, 'still on');
});

test('only this computer can reach it, and the page may only load its own files', async t => {
  const server = await startServer({ port: 0, key: KEY }); t.after(() => { server.closeAllConnections(); server.close(); });
  assert.equal(server.address().address, '127.0.0.1');
  const { headers } = await fetch(`http://127.0.0.1:${server.address().port}/`); assert.match(headers.get('content-security-policy'), /^default-src 'self'; frame-ancestors 'none'/);
});
