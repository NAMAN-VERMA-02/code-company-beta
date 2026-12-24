import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { install, uninstall } from '../install.mjs';
import { temp } from './help.mjs';

const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));

test('keeps the hooks and settings already there, twice in changes nothing, out gives the old file back', () => {
  const dir = temp(), file = path.join(dir, '.claude', 'settings.local.json');
  const before = { permissions: { allow: ['Bash(ls)'] }, hooks: { PostToolUse: [{ matcher: 'Edit', hooks: [{ type: 'command', command: 'prettier' }] }], Notification: [{ hooks: [{ type: 'command', command: 'beep' }] }] } };
  fs.mkdirSync(path.dirname(file)); fs.writeFileSync(file, '\uFEFF' + JSON.stringify(before));
  install(dir); const once = read(file); install(dir); assert.deepEqual(read(file), once);
  assert.deepEqual(once.hooks.PostToolUse[0], before.hooks.PostToolUse[0]); assert.equal(once.hooks.PostToolUse.length, 2); assert.deepEqual(once.permissions, before.permissions);
  assert.deepEqual(Object.entries(once.hooks).filter(([, g]) => g.at(-1).hooks[0].async).map(([name]) => name).sort(), ['PostToolUse', 'PostToolUseFailure', 'PreToolUse'], 'Claude waits for the TV only at the start and end of a job');
  uninstall(dir); assert.deepEqual(read(file), before);
});

test('does not touch a file it cannot read, and taking out of a clean project creates nothing', () => {
  const dir = temp(), file = path.join(dir, '.claude', 'settings.local.json');
  uninstall(dir); assert.equal(fs.existsSync(file), false);
  fs.mkdirSync(path.dirname(file)); fs.writeFileSync(file, '{ broken'); assert.throws(() => install(dir), /not valid JSON/); assert.equal(fs.readFileSync(file, 'utf8'), '{ broken');
});

test('the plugin has the same hooks as the install into one project', () => {
  const dir = temp(); install(dir);
  const plain = hooks => Object.fromEntries(Object.entries(hooks).map(([name, [{ hooks: [{ args, ...rest }] }]]) => [name, { ...rest, file: path.basename(args[0]) }]));
  const { UserPromptExpansion, ...plugin } = read(new URL('../hooks/hooks.json', import.meta.url)).hooks;
  assert.deepEqual(plain(plugin), plain(read(path.join(dir, '.claude', 'settings.local.json')).hooks));
  assert.deepEqual([UserPromptExpansion[0].matcher, plain({ UserPromptExpansion }).UserPromptExpansion.file], ['code-company:tv', 'open.mjs']);
});
