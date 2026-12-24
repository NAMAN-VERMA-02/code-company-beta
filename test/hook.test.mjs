import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { event, homeFor, runHook, temp, tv } from './help.mjs';

const tool = (name, more) => event(name, { tool_name: 'Read', tool_use_id: 't1', tool_input: { file_path: 'D:/shop/cart.py' }, ...more });

test('says nothing and exits 0 when the TV is off, was never set up, or the input is broken', async () => {
  for (const r of await Promise.all([runHook(temp(), tool('PostToolUse')), runHook(homeFor(1), tool('PostToolUse')), runHook(homeFor(1), 'not json'), runHook(homeFor(1), '')]))
    assert.deepEqual([r.code, r.out, r.err], [0, '', '']);
});

test('gives up quickly when the TV hangs', async t => {
  const stuck = http.createServer(() => {}); await new Promise(r => stuck.listen(0, '127.0.0.1', r)); t.after(() => { stuck.closeAllConnections(); stuck.close(); });
  const r = await runHook(homeFor(stuck.address().port), tool('PostToolUse'));
  assert.deepEqual([r.code, r.out], [0, '']); assert.ok(r.ms < 12e3, `${r.ms} ms`); // mostly Node starting, on a busy computer
});

test('uses no Claude limit: without a note it prints nothing at all', async t => {
  const { port } = await tv(t), home = homeFor(port);
  for (const name of ['UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'Stop', 'SessionEnd']) assert.equal((await runHook(home, tool(name))).out, '', name);
});

test('hands a note over once, after the next tool call of the main conversation', async t => {
  const { port, post } = await tv(t), home = homeFor(port);
  await runHook(home, event('UserPromptSubmit'));
  assert.equal((await post('/note', { session: 's1', text: 'Leave tax.py alone' })).code, 200);
  assert.equal((await runHook(home, tool('PreToolUse'))).out, '');
  assert.equal((await runHook(home, tool('PostToolUse', { agent_id: 'helper' }))).out, '');
  const { hookSpecificOutput: o } = JSON.parse((await runHook(home, tool('PostToolUse'))).out);
  assert.equal(o.hookEventName, 'PostToolUse'); assert.match(o.additionalContext, /Leave tax\.py alone$/);
  assert.equal((await runHook(home, tool('PostToolUse'))).out, '');
});

test('a note still waiting at the end holds Claude back once', async t => {
  const { port, post } = await tv(t), home = homeFor(port);
  await runHook(home, event('UserPromptSubmit')); await post('/note', { session: 's1', text: 'One more thing' });
  assert.match(JSON.parse((await runHook(home, event('Stop'))).out).hookSpecificOutput.additionalContext, /One more thing$/);
  assert.equal((await runHook(home, event('Stop', { stop_hook_active: true }))).out, '');
  assert.equal((await post('/note', { session: 's1', text: 'too late' })).code, 409);
});
