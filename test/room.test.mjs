import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import test from 'node:test';
import { createLobby } from '../lobby.mjs';
import { startRoom } from '../room.mjs';
import { tv, until, wait } from './help.mjs';

const CODE = 'test-invite-code', TV = 'a'.repeat(32), stop = s => { s.closeAllConnections(); s.close(); };
async function room(t, more) { const s = await startRoom({ port: 0, code: CODE, host: '127.0.0.1', ...more }); t.after(() => stop(s)); return { s, port: s.address().port, url: `http://127.0.0.1:${s.address().port}` }; }
/** A visitor that does not use our client. */
async function raw(url, headers = {}) {
  const off = new AbortController(), h = { authorization: `Bearer ${CODE}`, 'x-tv': TV, ...headers }, got = [], res = await fetch(`${url}/events`, { headers: h, signal: off.signal });
  (async () => { let text = ''; for await (const p of res.body.pipeThrough(new TextDecoderStream())) { text += p; const all = text.split('\n\n'); text = all.pop(); for (const m of all) if (m.startsWith('event')) got.push(JSON.parse(m.slice(m.indexOf('data: ') + 6))); } })().catch(() => {});
  if (!res.ok) return { status: res.status };
  await until(() => got.length); const who = got[0];
  return { status: 200, who, got, off, act: (what, data, as = who) => fetch(`${url}/lobby/${what}`, { method: 'POST', headers: h, body: JSON.stringify({ who: as, ...data }) }).then(r => r.status) };
}

test('two TVs meet in the online room, and nothing from channel 1 goes along', async t => {
  const { url } = await room(t), seen = [];
  const spy = http.createServer((req, res) => { let body = ''; req.on('data', d => { body += d; }).on('end', async () => { // stands between one TV and the room
    seen.push(req.url + JSON.stringify(req.headers) + body); const r = await fetch(url + req.url, { method: req.method, headers: { authorization: req.headers.authorization, 'x-tv': req.headers['x-tv'] }, body: body || undefined }); res.writeHead(r.status); res.flushHeaders(); try { for await (const c of r.body) res.write(c); } catch { /* the room closed */ } res.end(); }); });
  await new Promise(r => spy.listen(0, '127.0.0.1', r)); t.after(() => stop(spy));
  const one = await tv(t, { room: `http://127.0.0.1:${spy.address().port}` }), two = await tv(t, { room: url, key: 'm'.repeat(48) }), a = await one.open(), b = await two.open();
  await one.post('/hook', { event: 'UserPromptSubmit', session: 's', cwd: 'D:/SECRET-FOLDER' });
  await a.do('join', { code: CODE, line: 'a shop in react', lang: 'en', free: false, cwd: 'SECRET-EXTRA' }); await b.do('join', { code: CODE, line: 'a game in react', lang: 'hi', free: true });
  assert.deepEqual((await b.saw('met')).same, ['react']); await a.saw('met');
  await one.post('/hook', { event: 'PostToolUse', session: 's', cwd: 'D:/SECRET-FOLDER', name: 'Edit', id: 1, tool: { file_path: 'D:/SECRET-FOLDER/SECRET.py', new_string: 'SECRET-CODE' } });
  assert.equal((await a.do('say', { text: 'hello', file: 'SECRET-EXTRA' })).code, 200); assert.equal((await b.saw('said')).text, 'hello');
  await one.post('/hook', { event: 'Stop', session: 's' }); await b.saw('closing');
  assert.ok(seen.length > 3); assert.ok(!/SECRET/.test(seen.join())); assert.ok(!seen.join().includes('k'.repeat(48)), 'not even the key of the TV');
  assert.ok(!JSON.stringify(b.lobby()).includes(/"x-tv":"(\w+)"/.exec(seen.join())[1]), 'the other person cannot recognise your TV');
});

test('no code, a wrong code or a strange visitor gets nothing, and nobody can act for somebody else', async t => {
  const { url, port } = await room(t);
  for (const headers of [{ authorization: '' }, { authorization: 'Bearer wrong' }, { authorization: `Bearer ${CODE}x` }]) assert.equal((await raw(url, headers)).status, 403);
  assert.equal((await raw(url, { 'x-tv': 'me' })).status, 400);
  assert.equal(await new Promise(r => http.request({ host: '127.0.0.1', port, path: '//' }, x => r(x.statusCode)).end()), 400);
  const a = await raw(url), b = await raw(url, { 'x-tv': 'b'.repeat(32) });
  assert.equal(await a.act('stop', {}, 'somebody'), 410); assert.equal(await a.act('__proto__'), 409); assert.equal(await a.act('say', { text: 'x'.repeat(9e3) }), 413);
  for (const x of [a, b]) await x.act('join', { line: 'x', lang: 'en', free: true });
  const { room: id } = await until(() => a.got.find(m => m.type === 'met')); let codes = []; for (let i = 0; i < 40; i++) codes.push(await a.act('say', { room: id, text: `${i}` }));
  assert.ok(codes.includes(429), 'a flood is stopped'); assert.ok(b.got.filter(m => m.type === 'said').length < 30);
  const bad = await tv(t, { room: url }), w = await bad.open(); await w.do('join', { code: 'not-the-right-code', line: 'x', lang: 'en' }); assert.equal((await until(() => w.lobby().find(m => m.problem === 'code'))).problem, 'code');
  await w.do('join', { line: 'x', lang: 'en', free: true }); await until(() => w.lobby().findLast(m => m.type === 'state')?.state === 'looking');
});

test('a window that dies without a goodbye leaves, and after a restart of the room everybody is back', async t => {
  const strict = await room(t, { goneMs: 1500 }), here = await raw(strict.url), ghost = await raw(strict.url, { 'x-tv': 'b'.repeat(32) }), beat = setInterval(() => here.act('alive', { working: true }), 700); t.after(() => clearInterval(beat));
  for (const x of [here, ghost]) await x.act('join', { line: 'x', lang: 'en', free: true });
  assert.equal((await until(() => here.got.find(m => m.type === 'bye'), 6e3)).why, 'stop');

  const first = await room(t), one = await tv(t, { room: first.url }), a = await one.open(); await a.do('join', { code: CODE, line: 'x', lang: 'en', free: true }); await a.saw('state');
  stop(first.s); await until(() => a.lobby().filter(m => m.problem === 'away').length > 1);
  const again = await startRoom({ port: first.port, code: CODE, host: '127.0.0.1' }); t.after(() => stop(again));
  const b = await raw(first.url); await b.act('join', { line: 'z', lang: 'en', free: true }); await until(() => a.lobby().findLast(m => m.type === 'met')?.line === 'z');
});

test('a report outlives a lost line, and the room can read no files', () => {
  let time = 1e6; const met = [], l = createLobby({ now: () => time, send: (id, m) => m.type === 'met' && met.push([id, m.room]) }), join = id => l.act(id, 'join', { line: 'x', lang: 'en', free: true });
  l.enter('a', false, 'A'); l.enter('b', false, 'B'); join('a'); join('b'); l.act('a', 'report', { room: met[0][1] }); l.leave('b'); l.enter('b2', false, 'B'); join('b2'); time += 1e9; l.tick();
  assert.equal(met.length, 2); l.enter('c', false, 'C'); join('c'); assert.equal(met.length, 4);
  for (const f of ['room.mjs', 'web.mjs', 'lobby.mjs']) assert.ok(!/^import .*(node:fs|child_process|feed|home|server)|console\.log\((?!'The room)/m.test(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')), f);
});
