import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { event, homeFor, runHook, temp, tv, until } from './help.mjs';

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

test('uses no Claude limit: it prints nothing, whatever the server answers', async t => {
  const answer = JSON.stringify({ note: 'x', hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: 'x' } });
  const odd = http.createServer((req, res) => res.end(answer)); await new Promise(r => odd.listen(0, '127.0.0.1', r)); t.after(() => { odd.closeAllConnections(); odd.close(); });
  for (const home of [homeFor((await tv(t)).port), homeFor(odd.address().port)])
    for (const r of await Promise.all(['UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'Stop', 'SessionEnd'].map(name => runHook(home, tool(name))))) assert.deepEqual([r.code, r.out, r.err], [0, '', '']);
});

test('our own command starts no job on the TV, another one does', async t => {
  const { port, open } = await tv(t), home = homeFor(port), window = await open(), last = () => window.got.findLast(m => m.name === 'feed').data;
  for (const prompt of ['/code-company:tv', '<ide_opened_file>a.py</ide_opened_file>\n/code-company:tv']) await runHook(home, event('UserPromptSubmit', { prompt })); await runHook(home, event('UserPromptSubmit', { session_id: 's2', prompt: '/other' }));
  await until(() => last().length); assert.deepEqual(last().map(s => [s.id, s.working]), [['s2', true]]);
});
