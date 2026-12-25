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

test('danger and money are found anywhere in a long step, and the step is shown in short', () => {
  const f = createFeed(); f.event(e('PostToolUse', { id: 1, name: 'Bash', tool: { command: `git commit -m "${'long '.repeat(90)}" && git push` } }));
  f.event(e('PostToolUse', { id: 2, name: 'Write', tool: { file_path: 'D:\\shop\\a.py', content: `${'x = 1\n'.repeat(50)}pay(refund)` } }));
  const { steps } = f.view()[0]; assert.deepEqual(steps.map(s => s.level), ['look', 'look']); assert.equal(steps[0].target.length, 300); assert.equal(steps[1].ins.length, 6);
});

test('a new prompt after Esc is a new job, although the log still ends with the Esc line', () => {
  const log = path.join(temp(), 'log.jsonl'), f = createFeed(); fs.writeFileSync(log, `${JSON.stringify({ type: 'user', message: { content: [{ type: 'text', text: '[Request interrupted by user]' }] } })}\n`);
  f.event(e('UserPromptSubmit', { transcript: log })); f.check(); assert.equal(f.working(), true);
});

test('closing Claude Code or half an hour of silence ends the job, and a refused step does not stay "now"', () => {
  let time = 1e6; const f = createFeed({ now: () => time });
  f.event(e('UserPromptSubmit')); f.event(step('PreToolUse', 1, 'a.py')); f.event(e('SessionEnd')); assert.equal(f.working(), false);
  assert.deepEqual([f.view()[0].steps[0].state, f.view()[0].steps[0].why], ['cut', 'Did not finish.']);
  f.event(e('UserPromptSubmit')); f.event(e('PreToolUse', { id: 9, name: 'Bash', tool: { command: 'rm -rf data' } })); f.event(e('Stop')); assert.equal(f.view()[0].steps.find(s => s.id === 9).why, 'This can delete or publish something. Did not finish.');
  f.event(e('UserPromptSubmit')); time += 29 * 60e3; f.check(); assert.equal(f.working(), true); time += 2 * 60e3; f.check(); assert.equal(f.working(), false);
});

test('a failed command is marked, old steps are dropped, a prompt in the middle of a job keeps what was changed', () => {
  const f = createFeed(); f.event(e('UserPromptSubmit')); f.event(e('PostToolUseFailure', { id: 0, name: 'Bash', tool: { command: 'pytest' } })); assert.equal(f.view()[0].steps[0].why, 'This command failed.');
  f.event(step('PostToolUse', 1, 'a.py')); f.event(e('UserPromptSubmit')); f.event(step('PostToolUse', 2, 'test_a.py')); assert.equal(f.view()[0].steps.at(-1).level, '');
  for (let i = 3; i < 90; i++) f.event(step('PostToolUse', i, `f${i}.py`)); assert.equal(f.view()[0].steps.length, 40); assert.equal(f.view()[0].steps.at(-1).file, 'f89.py');
});

test('the TV says when Claude waits for you, until you answered', () => {
  const f = createFeed(), asked = () => !!f.view()[0].asked, run = (event, id, more) => f.event(e(event, { id, name: 'Bash', tool: { command: 'x' }, ...more }));
  f.event(e('UserPromptSubmit')); run('PreToolUse', 1); assert.equal(asked(), false); f.event(e('Notification')); assert.equal(asked(), true);
  run('PreToolUse', 2, { agent: true }); run('PostToolUse', 2, { agent: true }); assert.equal(asked(), true, 'a helper goes on beside it');
  run('PostToolUse', 1); assert.equal(asked(), false, 'you said yes');
  run('PreToolUse', 3); f.event(e('Notification')); run('PreToolUse', 4); assert.equal(asked(), false, 'you said no and Claude went on');
  f.event(e('PreToolUse', { id: 5, name: 'AskUserQuestion', tool: {} })); assert.equal(asked(), true); f.event(e('Stop')); assert.equal(asked(), false);
  f.event(e('Notification')); assert.equal(asked(), false, 'after the end there is nothing to wait for');
});
