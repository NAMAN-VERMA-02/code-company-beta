// Puts our hooks into ONE project's .claude/settings.local.json, or takes them out. Everything else in the file stays.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HOOK = fileURLToPath(new URL('hook.cjs', import.meta.url)).replaceAll('\\', '/');
const EVENTS = ['UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'Stop', 'StopFailure', 'SessionEnd'];
const ours = h => Array.isArray(h.args) && h.args.some(a => a === HOOK);

function change(project, add) {
  const file = path.join(path.resolve(project), '.claude', 'settings.local.json');
  let settings = {};
  if (fs.existsSync(file)) {
    try { settings = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch { throw new Error(`${file} is not valid JSON. Nothing was changed.`); }
  } else if (!add) return file;
  const hooks = settings.hooks ?? {};
  for (const event of Object.keys(hooks)) {
    hooks[event] = hooks[event].map(group => ({ ...group, hooks: (group.hooks ?? []).filter(h => !ours(h)) })).filter(group => group.hooks.length);
    if (!hooks[event].length) delete hooks[event];
  }
  if (add) for (const event of EVENTS) {
    // The hook stops itself after a second. The rest is for Node to start: 5 s was seen on a laptop with no free memory.
    const hook = { type: 'command', command: 'node', args: [HOOK], timeout: 15 };
    // The TV only watches, so Claude does not wait for it between steps. Start and end of a job do wait, so they stay in order.
    if (/ToolUse/.test(event)) hook.async = true;
    (hooks[event] ??= []).push({ hooks: [hook] });
  }
  if (Object.keys(hooks).length) settings.hooks = hooks; else delete settings.hooks;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(settings, null, 2)}\n`);
  return file;
}
export const install = project => change(project, true);
export const uninstall = project => change(project, false);
