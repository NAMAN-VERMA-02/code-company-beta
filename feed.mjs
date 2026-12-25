// Channel 1: what each Claude Code session on this computer is doing. It only watches, nothing here goes back to Claude.
import fs from 'node:fs';
import path from 'node:path';
import { isTest, judge } from './rules.mjs';

const KEEP = 40, QUIET_MS = 30 * 60e3, LATE_MS = 15e3;
const KINDS = { Read: 'read', Grep: 'read', Glob: 'read', NotebookRead: 'read', Edit: 'edit', MultiEdit: 'edit', Write: 'edit', NotebookEdit: 'edit', Bash: 'run', PowerShell: 'run' };
const lines = (text = '') => text.split('\n').filter(l => l.trim()).slice(0, 6).map(l => l.slice(0, 160));

function describe(e) {
  const t = e.tool ?? {}, kind = KINDS[e.name] ?? 'other';
  const file = t.file_path ?? t.notebook_path ?? t.path;
  const short = file && e.cwd && !path.relative(e.cwd, file).startsWith('..') ? path.relative(e.cwd, file) || '.' : file;
  const target = kind === 'run' ? t.command ?? '' : kind === 'other' ? [e.name, t.description ?? t.query ?? t.url].filter(Boolean).join(': ') : [t.pattern && `"${t.pattern}"`, short?.replaceAll('\\', '/')].filter(Boolean).join(' in ');
  const before = t.old_string ?? '', after = t.new_string ?? t.content ?? '';
  return { kind, file: short?.replaceAll('\\', '/'), target, changed: `${before} ${after}`, del: lines(before), ins: lines(after) };
}

const sizeOf = file => { try { return fs.statSync(file).size; } catch { return 0; } };
/** Esc leaves no event on older versions, but it leaves a line in the log. Only what came after this job began counts. */
function wasStopped(transcript, from) {
  try {
    const size = sizeOf(transcript), n = Math.min(size - from, 20000), buf = Buffer.alloc(n), fd = fs.openSync(transcript, 'r');
    try { fs.readSync(fd, buf, 0, n, size - n); } finally { fs.closeSync(fd); }
    const last = buf.toString('utf8').split('\n').findLast(l => /"type":"(user|assistant)"/.test(l) && l.includes('"message"'));
    return !!last && /"text":"\[Request interrupted by user/.test(last);
  } catch { return false; }
}

export function createFeed({ now = Date.now, changed = () => {} } = {}) {
  const sessions = new Map();
  const push = (s, step) => { s.steps.push({ at: now(), ...step }); if (s.steps.length > KEEP) s.steps.shift(); };
  function finish(s, text) {
    s.working = false; s.ended = now(); s.asked = null;
    for (const x of s.steps) if (x.state === 'now') { x.state = 'cut'; x.why = `${x.why} Did not finish.`.trim(); }
    push(s, { id: `end${now()}`, kind: 'done', target: text, level: '', why: '' });
  }

  function event(e) {
    if (!e.session) return;
    let s = sessions.get(e.session);
    if (!s) sessions.set(e.session, s = { id: e.session, name: path.basename(e.cwd ?? '') || 'project', working: false, since: 0, last: 0, ended: 0, from: 0, asked: null, codeTouched: false, steps: [] });
    s.last = now(); s.transcript = e.transcript;
    const start = () => { if (!s.working) { s.working = true; s.since = now(); } };
    if (e.event === 'UserPromptSubmit') { if (!s.working) s.codeTouched = false; s.from = sizeOf(e.transcript); s.asked = null; start(); }
    // Claude waits for you. The newest open step is the one it asks about.
    if (e.event === 'Notification' && s.working) s.asked = { at: now(), id: s.steps.findLast(x => x.state === 'now')?.id };
    if (/ToolUse/.test(e.event)) {
      const before = e.event === 'PreToolUse', old = s.steps.find(x => x.id === e.id);
      // These hooks run in the background, so for a quick tool "starting" can arrive last. Then it has nothing new to say.
      if (!(before && old)) {
        // A step can also arrive just after the end. It must not switch "working" on again.
        if (now() - s.ended > LATE_MS) start();
        const d = describe(e), failed = e.event === 'PostToolUseFailure';
        if (d.kind === 'edit' && !isTest(d.target) && !before && !failed) s.codeTouched = true;
        // Judged in full, shown in short.
        const step = { kind: d.kind, file: d.file, target: d.target.slice(0, 300), del: d.del, ins: d.ins, ...judge({ ...d, failed }, s.codeTouched), state: before ? 'now' : failed ? 'failed' : 'done' };
        if (before && /^(AskUserQuestion|ExitPlanMode)$/.test(e.name)) s.asked = { at: now(), id: e.id };
        // Answered: that step ended, or the main conversation went on. A helper working beside it says nothing about your answer.
        else if (s.asked && (e.id === (s.asked.id ?? e.id) || (before && !e.agent))) s.asked = null;
        if (old) Object.assign(old, step); else push(s, { id: e.id, ...step, at: s.working ? now() : s.ended - 1 });
      }
    }
    if (e.event === 'Stop' && s.working) finish(s, 'Claude is done');
    if (e.event === 'StopFailure' && s.working) finish(s, 'Claude stopped with an error, maybe your limit');
    if (e.event === 'SessionEnd' && s.working) finish(s, 'Claude Code was closed');
    changed();
  }

  return {
    event,
    check() {
      for (const s of sessions.values()) if (s.working) {
        if (s.transcript && wasStopped(s.transcript, s.from)) { finish(s, 'You stopped Claude'); changed(); }
        else if (now() - s.last > QUIET_MS) { finish(s, 'No sign of Claude for 30 minutes'); changed(); }
      }
    },
    working: () => [...sessions.values()].some(s => s.working),
    view: () => [...sessions.values()].sort((a, b) => b.working - a.working || b.last - a.last).slice(0, 5).map(({ id, name, working, since, asked, steps }) => ({ id, name, working, since, asked: asked?.at ?? 0, steps })),
  };
}
