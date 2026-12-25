import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { event, runHook, temp, until, wait } from './help.mjs';

const json = f => JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
function start(t, home, port, ...args) {
  const p = spawn(process.execPath, [fileURLToPath(new URL('../tv.mjs', import.meta.url)), ...args], { env: { ...process.env, CODE_COMPANY_HOME: home, CODE_COMPANY_PORT: port, CODE_COMPANY_NO_OPEN: '1' } });
  const r = { p, said: '', code: null }; for (const s of [p.stdout, p.stderr]) s.on('data', d => { r.said += d; }); p.on('close', c => { r.code = c; }); t.after(() => p.kill());
  return r;
}
const freePort = () => new Promise(done => { const s = http.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); }); });

test('the plugin listens to every start, step and end of a job, and Claude waits only at the start and the end', () => {
  const { UserPromptExpansion: open, Notification: asks, ...hooks } = json('hooks/hooks.json').hooks;
  assert.deepEqual([asks[0].matcher, asks[0].hooks], ['permission_prompt|elicitation_dialog|elicitation_url_dialog', hooks.PreToolUse[0].hooks]);
  assert.deepEqual(Object.fromEntries(Object.entries(hooks).map(([name, [{ matcher, hooks: [h] }]]) => { assert.deepEqual([matcher, h.command, h.args], [undefined, 'node', ['${CLAUDE_PLUGIN_ROOT}/hook.cjs']]); return [name, !!h.async]; })),
    { UserPromptSubmit: false, PreToolUse: true, PostToolUse: true, PostToolUseFailure: true, Stop: false, StopFailure: false, SessionEnd: false });
  assert.deepEqual([open[0].matcher, open[0].hooks[0].args], [`${json('.claude-plugin/plugin.json').name}:tv`, ['${CLAUDE_PLUGIN_ROOT}/open.mjs']]);
  assert.equal(json('package.json').version, json('.claude-plugin/plugin.json').version);
});

test('starting twice: the second one says so and ends, and the key stays the same', async t => {
  const home = temp(), port = await freePort(), state = () => fs.readFileSync(path.join(home, 'state.json'), 'utf8');
  const one = start(t, home, port); await until(() => /#[0-9a-f]{48}/.test(one.said)); const first = state(), key = JSON.parse(first).key;
  const two = start(t, home, port); await until(() => two.code !== null); assert.equal(two.code, 0); assert.match(two.said, /already on/); assert.equal(state(), first);
  one.p.kill(); await until(() => one.code !== null || one.p.killed); await wait(200);
  const three = start(t, home, port, '--background'); await until(() => three.said.includes(`#${key}`));
});

test('another program on the port gets no code and no key, also when the TV was there before', async t => {
  const got = [], other = http.createServer((req, res) => { got.push([req.url, req.headers['x-key']]); res.end('hello'); }); await new Promise(r => other.listen(0, '127.0.0.1', r)); t.after(() => { other.closeAllConnections(); other.close(); });
  const { port } = other.address(), home = temp(), tv = start(t, home, port); await until(() => tv.code !== null);
  assert.equal(tv.code, 1); assert.match(tv.said, /Another program uses port/); assert.equal(fs.existsSync(path.join(home, 'state.json')), false);
  const gone = spawn(process.execPath, ['-e', '']); await new Promise(r => gone.on('close', r));
  fs.writeFileSync(path.join(home, 'state.json'), JSON.stringify({ port, key: 'k'.repeat(48), pid: gone.pid })); got.length = 0;
  await runHook(home, event('PostToolUse', { tool_name: 'Edit', tool_use_id: 't', tool_input: { new_string: 'MY CODE' } })); assert.deepEqual(got, []);
});

test('without its key file it does not hold the port, and a lost key file is said plainly', async t => {
  const file = path.join(temp(), 'a-file'), port = await freePort(); fs.writeFileSync(file, '');
  const blocked = start(t, path.join(file, 'home'), port); await until(() => blocked.code !== null); assert.equal(blocked.code, 1);
  const home = temp(), one = start(t, home, port); await until(() => one.said.includes('The TV is on')); fs.rmSync(path.join(home, 'state.json'));
  const two = start(t, home, port); await until(() => two.code !== null); assert.equal(two.code, 1); assert.match(two.said, /key file is gone/);
});
