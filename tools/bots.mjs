// Thirty made-up visitors in a room: they come, chat, press Next, Stop and Report, and some vanish without a goodbye. No Claude, no cost.
// node tools/bots.mjs <room address> <invite code> [seconds] [seed]
// Pass marks, fixed on 2026-12-25 before the first run: the list "marks" below.
import { createLink } from '../link.mjs';
import { startServer } from '../server.mjs';

const [url, code, seconds = 180, seed = 1] = process.argv.slice(2), END = Date.now() + seconds * 1000, N = 30, GHOSTS = 4, TVS = 4;
let r = Number(seed); const rnd = () => { r = (r * 1664525 + 1013904223) % 4294967296; return r / 4294967296; }, between = (a, b) => a + rnd() * (b - a);
const wait = ms => new Promise(done => setTimeout(done, ms)), TOPICS = ['react shop', 'rust compiler', 'python bot', 'music player', 'chess game', 'react game'];
const met = [], sent = [], got = [], byes = [], silent = new Map(), reports = new Set(), leaks = [], pair = (a, b) => [a, b].sort().join(' ');

/** The real path for a person: hook events into a TV, a window on that TV, and its line to the room. */
async function viaTv(i, hear) {
  const key = `${i}`.repeat(48).slice(0, 48), server = await startServer({ port: 0, key, room: url }), at = `http://127.0.0.1:${server.address().port}`;
  const post = (path, body) => fetch(at + path, { method: 'POST', headers: { 'x-key': key }, body: JSON.stringify(body) }).then(x => x.ok);
  let who = ''; const stream = await fetch(`${at}/events?key=${key}`);
  (async () => { let text = ''; for await (const p of stream.body.pipeThrough(new TextDecoderStream())) { text += p; const all = text.split('\n\n'); text = all.pop(); for (const m of all) { const [, name, data] = /^event: (\w+)\ndata: (.*)$/.exec(m); if (name === 'you') who = JSON.parse(data); if (name === 'lobby') hear(JSON.parse(data)); } } })().catch(() => {});
  let n = 0; const work = setInterval(() => post('/hook', { event: n ? 'PostToolUse' : 'UserPromptSubmit', session: 's', cwd: 'D:/SECRET-FOLDER', id: n++, name: 'Edit', tool: { file_path: 'D:/SECRET-FOLDER/SECRET.py', new_string: 'SECRET-CODE' } }), 2000);
  while (!who) await wait(20);
  return { act: (_, what, data) => post(`/lobby/${what}`, { who, code, ...data }), close() { clearInterval(work); server.closeAllConnections(); server.close(); } };
}

/** A visitor whose laptop lid closes: the connection stays, but nobody answers any more. Our own client would say goodbye. */
async function bare(i, hear) {
  const headers = { authorization: `Bearer ${code}`, 'x-tv': `${i}`.padStart(32, '0') }, stream = await fetch(`${url}/events`, { headers }); let who = '';
  (async () => { let text = ''; for await (const p of stream.body.pipeThrough(new TextDecoderStream())) { text += p; const all = text.split('\n\n'); text = all.pop(); for (const m of all) { const [, name, data] = /^event: (\w+)\ndata: (.*)$/.exec(m) ?? []; if (name === 'you') who = JSON.parse(data); if (name === 'lobby') hear(JSON.parse(data)); } } })().catch(() => {});
  while (!who) await wait(20);
  const act = (_, what, data) => fetch(`${url}/lobby/${what}`, { method: 'POST', headers, body: JSON.stringify({ ...data, who }) }).then(x => x.ok), beat = setInterval(() => act('', 'alive', { working: false }), 15e3);
  return { act, mute() { clearInterval(beat); }, close() {} };
}

async function person(i) {
  const name = `bot${String(i).padStart(2, '0')}`, ghost = i < GHOSTS, tv = i >= N - TVS; let room = 0, other = '', free = 0, left = 0, line;
  const hear = m => {
    if (JSON.stringify(m).includes('SECRET')) leaks.push([name, m]);
    if (silent.has(name)) return;
    if (m.type === 'met') { other = m.line.slice(0, 5); met.push({ at: Date.now(), me: name, other, room: m.room, free }); room = m.room; left = Math.ceil(between(1, 6)); }
    if (m.type === 'said' && !m.you) got.push({ at: Date.now(), me: name, room, text: m.text });
    if (m.type === 'bye' || m.problem === 'away') { byes.push({ at: Date.now(), me: name, other, room }); room = 0; free = Date.now(); }
  };
  await wait(between(0, Math.min(20e3, seconds * 200)));
  line = tv ? await viaTv(i, hear) : ghost ? await bare(i, hear) : createLink({ url, code, tv: `${i}`.padStart(32, '0'), working: false, send: hear });
  const join = () => { free = Date.now(); return line.act('', 'join', { line: `${name} ${TOPICS[i % TOPICS.length]}`, lang: 'en', free: true }); };
  await join();
  for (let n = 0; Date.now() < END;) {
    await wait(between(700, 3000)); const here = room, to = other; if (!here) continue;
    if (ghost && met.filter(m => m.me === name).length > 1 && !silent.has(name)) { line.mute(); silent.set(name, Date.now()); return line; } // the laptop lid closes
    if (left-- > 0) { const text = `${name}|${here}|${++n}`, at = Date.now(); sent.push({ at, me: name, to, room: here, text, ok: await line.act('', 'say', { room: here, text }) }); continue; }
    const dice = rnd();
    if (dice < .12) { if (await line.act('', 'report', { room: here })) reports.add(pair(name, to)); } else if (dice < .24) { await line.act('', 'stop', {}); room = 0; await wait(between(2000, 6000)); await join(); } else await line.act('', 'next', { room: here });
  }
  return line;
}

const wrong = await Promise.all(['', 'wrong', `${code}x`, code.slice(1), code.toUpperCase() + '-'].map(c => fetch(`${url}/events`, { headers: { authorization: `Bearer ${c}`, 'x-tv': '0'.repeat(32) }, signal: AbortSignal.timeout(20e3) }).then(x => { x.body?.cancel(); return x.status; })));
const lines = await Promise.all(Array.from({ length: N }, (_, i) => person(i))); await wait(2000);

const mid = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)], share = (a, b) => `${a} of ${b}`;
const okd = sent.filter(s => s.ok), right = okd.filter(s => { const g = got.filter(x => x.text === s.text); return g.length === 1 && g[0].me === s.to && g[0].room === s.room; }), toGhost = okd.filter(s => silent.has(s.to) && !right.includes(s)), stray = got.filter(g => !sent.some(s => s.text === g.text && s.to === g.me));
const trips = right.map(s => got.find(x => x.text === s.text).at - s.at);
// Two people were free since the later of: both looking, and one minute after they last met.
const slow = met.filter(m => m.me < m.other).map(m => { const b = met.find(x => x.room === m.room && x.me === m.other), last = byes.filter(x => pair(x.me, x.other) === pair(m.me, m.other) && x.at < m.at).at(-1)?.at ?? -Infinity; return b && m.at - Math.max(m.free, b.free, last + 60e3); }).filter(x => x !== undefined);
const again = [...reports].filter(p => met.filter(m => m.me < m.other && pair(m.me, m.other) === p).length > 1);
const haunt = met.filter(m => silent.has(m.other) && m.at > silent.get(m.other) + 90e3), stuck = met.filter(m => silent.has(m.other) && m.at <= silent.get(m.other) + 90e3).filter(m => !byes.some(b => b.me === m.me && b.room === m.room && b.at <= silent.get(m.other) + 90e3) && !sent.some(s => s.me === m.me && s.room > m.room) && END > silent.get(m.other) + 90e3);
const marks = [
  ['every accepted message arrives once, at the right person', right.length + toGhost.length === okd.length && !stray.length, `${share(right.length, okd.length)}, ${toGhost.length} more went to a closed laptop, ${stray.length} strays`],
  ['95% of the meetings within 3 s', slow.filter(x => x <= 3000).length >= .95 * slow.length, `${share(slow.filter(x => x <= 3000).length, slow.length)}, slowest ${Math.max(...slow)} ms`],
  ['no secret from channel 1 seen', !leaks.length, `${leaks.length} seen, ${TVS} TVs with secrets had ${met.filter(m => Number(m.me.slice(3)) >= N - TVS).length} meetings`],
  ['a closed laptop is gone after 90 s', !haunt.length && !stuck.length && silent.size === GHOSTS, `${silent.size} closed, ${haunt.length} met later, ${stuck.length} partners left hanging`],
  ['a wrong code never gets in', wrong.every(s => s === 403), wrong.join(' ')],
  ['message trip under 1 s in the middle', mid(trips) < 1000, `middle ${mid(trips)} ms, slowest ${Math.max(...trips)} ms`],
  ['after a report the two never meet again', !again.length && reports.size > 0, `${reports.size} reports, ${again.length} met again`],
];
console.log(`${N} bots, ${seconds} s, seed ${seed}: ${met.length / 2} meetings, ${okd.length} of ${sent.length} messages accepted (the rest: the chat had just ended)`);
for (const [what, good, detail] of marks) console.log(good ? 'PASS' : 'FAIL', '|', what, '|', detail);
for (const l of lines) l.close(); process.exit(marks.every(m => m[1]) ? 0 : 1);
