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

test('Esc is seen in the log, and a note nobody read is not saved for the next job', () => {
  const log = path.join(temp(), 'log.jsonl'), f = createFeed();
  const line = text => JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] } }) + '\n';
  fs.writeFileSync(log, line('fix the cart'));
  f.event(e('UserPromptSubmit', { transcript: log })); f.note('s', 'hello'); f.check(); assert.equal(f.working(), true);
  fs.appendFileSync(log, line('[Request interrupted by user]') + JSON.stringify({ type: 'mode' }) + '\n'); f.check(); assert.equal(f.working(), false);
  f.event(e('UserPromptSubmit', { transcript: 'D:/none' }));
  assert.equal(f.event(step('PostToolUse', 3, 'a.py')), null);
});
