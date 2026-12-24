// Channel 1: what each Claude Code session on this computer is doing, and the notes waiting for it.
// Notes come only from the user's own TV. Nothing from the lobby may be passed in here (test/walls.test.mjs checks that).
import fs from 'node:fs';
import path from 'node:path';
import { isTest, judge } from './rules.mjs';

const KEEP = 40, QUIET_MS = 30 * 60e3;
const KINDS = { Read: 'read', Grep: 'read', Glob: 'read', NotebookRead: 'read', Edit: 'edit', MultiEdit: 'edit', Write: 'edit', NotebookEdit: 'edit', Bash: 'run', PowerShell: 'run' };
const lines = (text = '') => text.split('\n').filter(l => l.trim()).slice(0, 6).map(l => l.slice(0, 160));

function describe(e) {
  const t = e.tool ?? {}, kind = KINDS[e.name] ?? 'other';
  const file = t.file_path ?? t.notebook_path ?? t.path;
  const short = file && e.cwd && !path.relative(e.cwd, file).startsWith('..') ? path.relative(e.cwd, file) || '.' : file;
  const target = kind === 'run' ? t.command ?? '' : kind === 'other' ? [e.name, t.description ?? t.query ?? t.url].filter(Boolean).join(': ') : [t.pattern && `"${t.pattern}"`, short?.replaceAll('\\', '/')].filter(Boolean).join(' in ');
  return { kind, target: target.slice(0, 300), del: lines(t.old_string), ins: lines(t.new_string ?? t.content) };
}

/** Esc leaves no event on older versions, but it leaves a line in the log. */
function wasStopped(transcript) {
  try {
    const size = fs.statSync(transcript).size, n = Math.min(size, 20000), buf = Buffer.alloc(n), fd = fs.openSync(transcript, 'r');
    try { fs.readSync(fd, buf, 0, n, size - n); } finally { fs.closeSync(fd); }
    const last = buf.toString('utf8').split('\n').findLast(l => /"type":"(user|assistant)"/.test(l) && l.includes('"message"'));
    return !!last && /"text":"\[Request interrupted by user/.test(last);
  } catch { return false; }
}

export function createFeed({ now = Date.now, changed = () => {} } = {}) {
  const sessions = new Map();
  const push = (s, step) => { s.steps.push({ at: now(), ...step }); if (s.steps.length > KEEP) s.steps.shift(); };
  const finish = (s, text) => { s.working = false; for (const n of s.notes) if (!n.given) n.missed = true; push(s, { id: `end${now()}`, kind: 'done', target: text, level: '', why: '' }); };

  function event(e) {
    if (!e.session) return null;
    let s = sessions.get(e.session);
    if (!s) sessions.set(e.session, s = { id: e.session, name: path.basename(e.cwd ?? '') || 'project', working: false, since: 0, last: 0, codeTouched: false, steps: [], notes: [] });
    s.last = now(); s.transcript = e.transcript;
    const start = () => { if (!s.working) { s.working = true; s.since = now(); } };
    let given = null;
    if (e.event === 'UserPromptSubmit') { start(); s.codeTouched = false; }
    if (/ToolUse/.test(e.event)) {
      const before = e.event === 'PreToolUse', old = s.steps.find(x => x.id === e.id);
      // PreToolUse runs in the background, so for a quick tool it can arrive last. Then it has nothing new to say.
      if (!(before && old)) {
        start();
        const d = describe(e), failed = e.event === 'PostToolUseFailure';
        if (d.kind === 'edit' && !isTest(d.target) && !before && !failed) s.codeTouched = true;
        const step = { ...d, ...judge({ ...d, changed: [...d.del, ...d.ins].join(' '), failed }, s.codeTouched), state: before ? 'now' : failed ? 'failed' : 'done' };
        if (old) Object.assign(old, step); else push(s, { id: e.id, ...step });
      }
    }
    // A helper agent's tool call is not the moment: the note is for the main conversation.
    if (['PostToolUse', 'PostToolUseFailure', 'Stop'].includes(e.event) && !e.agent) given = s.notes.find(n => !n.given && !n.missed) ?? null;
    if (e.event === 'Stop' && !given && s.working) finish(s, 'Claude is done');
    if (e.event === 'SessionEnd' && s.working) finish(s, 'Claude Code was closed');
    if (given) given.given = now();
    changed();
    return given;
  }

  return {
    event,
    /** The hook went away before it could take the note: keep it for the next step. */
    giveBack(note) { note.given = 0; changed(); },
    note(session, text) {
      const s = sessions.get(session);
      if (!s?.working || typeof text !== 'string' || !text.trim()) return false;
      const n = { id: `note${now()}${s.notes.length}`, text: text.trim().slice(0, 1000), at: now(), given: 0 };
      s.notes.push(n); changed();
      return true;
    },
    check() {
      for (const s of sessions.values()) if (s.working) {
        if (s.transcript && wasStopped(s.transcript)) { finish(s, 'You stopped Claude'); changed(); }
        else if (now() - s.last > QUIET_MS) { finish(s, 'No sign of Claude for 30 minutes'); changed(); }
      }
    },
    working: () => [...sessions.values()].some(s => s.working),
    view: () => [...sessions.values()].sort((a, b) => b.working - a.working || b.last - a.last).slice(0, 5).map(({ id, name, working, since, steps, notes }) => ({ id, name, working, since, steps, notes: notes.slice(-10) })),
  };
}
