import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../server.mjs';

export const KEY = 'k'.repeat(48);
export const temp = () => fs.mkdtempSync(path.join(process.env.CODE_COMPANY_TMP ?? os.tmpdir(), 'code-company-'));
export const wait = ms => new Promise(r => setTimeout(r, ms));
export async function until(check, ms = 30e3) { for (const end = Date.now() + ms; Date.now() < end; await wait(15)) { const v = check(); if (v) return v; } throw new Error('waited too long'); }

export async function tv(t, { room, key = KEY } = {}) {
  const server = await startServer({ port: 0, key, room }), { port } = server.address(), own = `http://127.0.0.1:${port}`;
  t.after(() => { server.closeAllConnections(); server.close(); });
  /** Raw call, so a test can lie about Host and Origin. */
  const call = (method, url, { headers = {}, body } = {}) => new Promise((done, fail) => {
    const req = http.request({ host: '127.0.0.1', port, path: url, method, agent: false, headers }, res => { let text = ''; res.on('data', d => { text += d; }).on('end', () => done({ code: res.statusCode, text })); });
    req.on('error', fail).end(body);
  });
  const post = (url, body) => call('POST', url, { headers: { 'x-key': key, origin: own }, body: JSON.stringify(body) });
  const open = async () => {
    const got = [], req = http.get({ host: '127.0.0.1', port, path: `/events?key=${key}`, agent: false }, res => {
      let text = ''; res.setEncoding('utf8').on('data', d => { text += d; const parts = text.split('\n\n'); text = parts.pop(); for (const p of parts) got.push({ name: /event: (.*)/.exec(p)[1], data: JSON.parse(/data: (.*)/.exec(p)[1]) }); });
    }).on('error', () => {});
    const who = (await until(() => got.find(m => m.name === 'you'))).data, lobby = () => got.filter(m => m.name === 'lobby').map(m => m.data);
    return { who, got, lobby, do: (what, more = {}) => post(`/lobby/${what}`, { who, room: lobby().findLast(m => m.type === 'met')?.room, ...more }), saw: type => until(() => lobby().find(m => m.type === type)), close: () => req.destroy() };
  };
  return { port, own, call, post, open };
}

export function runHook(home, input) {
  const started = Date.now(), p = spawn(process.execPath, [fileURLToPath(new URL('../hook.cjs', import.meta.url))], { env: { ...process.env, CODE_COMPANY_HOME: home } });
  let out = '', err = ''; p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; });
  p.stdin.end(typeof input === 'string' ? input : JSON.stringify(input));
  return new Promise(done => p.on('close', code => done({ code, out, err, ms: Date.now() - started })));
}
export const homeFor = port => { const home = temp(); fs.writeFileSync(path.join(home, 'state.json'), JSON.stringify({ port, key: KEY, pid: process.pid })); return home; };
export const event = (name, more = {}) => ({ session_id: 's1', transcript_path: 'D:/none.jsonl', cwd: 'D:/shop', hook_event_name: name, ...more });
