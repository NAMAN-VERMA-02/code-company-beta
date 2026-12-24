import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createFeed } from '../feed.mjs';
import { temp } from './help.mjs';

const e = (event, more) => ({ event, session: 's', cwd: 'D:\\shop', ...more });
const step = (event, id, file) => e(event, { id, name: 'Edit', tool: { file_path: `D:\\shop\\${file}`, old_string: 'a', new_string: 'b' } });

test('one line per tool call, also when "starting" arrives after "finished"', () => {
  const f = createFeed();
  f.event(e('UserPromptSubmit')); f.event(step('PreToolUse', 1, 'a.py'));
  assert.equal(f.view()[0].steps[0].state, 'now');
  f.event(step('PostToolUse', 1, 'a.py')); f.event(step('PostToolUse', 2, 'src\\b.py')); f.event(step('PreToolUse', 2, 'src\\b.py'));
  assert.deepEqual(f.view()[0].steps.map(s => [s.target, s.state]), [['a.py', 'done'], ['src/b.py', 'done']]);
});

test('Esc is seen in the log', () => {
  const log = path.join(temp(), 'log.jsonl'), f = createFeed();
  const line = text => JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] } }) + '\n';
  fs.writeFileSync(log, line('fix the cart'));
  f.event(e('UserPromptSubmit', { transcript: log })); f.check(); assert.equal(f.working(), true);
  fs.appendFileSync(log, line('[Request interrupted by user]') + JSON.stringify({ type: 'mode' }) + '\n'); f.check(); assert.equal(f.working(), false);
});

test('a job that ends with an error, such as a used up limit, ends on the TV too', () => {
  const f = createFeed(); f.event(e('UserPromptSubmit')); f.event(e('StopFailure')); assert.equal(f.working(), false);
});

test('a step that arrives just after the end does not switch "working" on again, a new job does', () => {
  let time = 1e6; const f = createFeed({ now: () => time }), order = () => f.view()[0].steps.sort((a, b) => a.at - b.at).map(s => s.target);
  f.event(e('UserPromptSubmit')); f.event(e('Stop')); time += 5e3; f.event(step('PostToolUse', 1, 'a.py'));
  assert.equal(f.working(), false); assert.deepEqual(order(), ['a.py', 'Claude is done']);
  f.event(e('UserPromptSubmit')); assert.equal(f.working(), true); f.event(e('Stop'));
  time += 16e3; f.event(step('PreToolUse', 2, 'b.py')); assert.equal(f.working(), true, 'the TV was switched on in the middle of a job');
});
