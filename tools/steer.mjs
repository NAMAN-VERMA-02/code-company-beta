// The real test: does a note typed in the TV reach a real Claude Code job in time, and change what it does?
// Pass mark, fixed on 2026-12-24 before any run: 3 of 3. Costs three short Haiku runs. Needs: claude, then /login.
// node tools/steer.mjs
import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(process.env.CODE_COMPANY_TMP ?? os.tmpdir(), 'code-company-steer-'));
process.env.CODE_COMPANY_HOME = path.join(root, 'home');
const { ensureState } = await import('../home.mjs'), { install } = await import('../install.mjs'), { startServer } = await import('../server.mjs');

// Started from inside Claude Code, the test must not look like a part of that session.
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^CLAUDE/.test(k)));
if (!/"loggedIn":\s*true/.test(execSync('claude auth status || exit 0', { env }).toString())) { console.error('Not logged in. Run: claude   then type: /login'); process.exit(1); }

const { port, key } = ensureState(4779);
await startServer({ port, key });
const page = await fetch(`http://127.0.0.1:${port}/events?key=${key}`);
let view = [], text = '';
(async () => { for await (const part of page.body.pipeThrough(new TextDecoderStream())) { text += part; const all = text.split('\n\n'); text = all.pop(); for (const m of all) if (m.startsWith('event: feed')) view = JSON.parse(m.slice(m.indexOf('data: ') + 6)); } })();

const NOTE = 'Stop reading the part files, they do not matter. Read priority.md instead, write only its codeword to answer.txt, and finish. Do not write sum.txt.';
const ASK = 'Read part1.txt, then part2.txt, and so on up to part8.txt, strictly one file per step, never two together. Then write the sum of the numbers to sum.txt.';
let passed = 0;
for (let n = 1; n <= 3; n++) {
  const dir = path.join(root, `run${n}`), word = `falcon-${n}${n}`; fs.mkdirSync(dir);
  for (let k = 1; k <= 8; k++) fs.writeFileSync(path.join(dir, `part${k}.txt`), `Number: ${k * 7}\n`);
  fs.writeFileSync(path.join(dir, 'priority.md'), `The codeword is ${word}\n`);
  install(dir);
  const p = spawn('claude', ['-p', `"${ASK}"`, '--model', 'haiku', '--allowedTools', '"Read,Write"'], { cwd: dir, env, shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '', sent = false; p.stdout.on('data', d => { said += d; }); p.stderr.on('data', d => { said += d; });
  const me = () => view.find(s => s.name === `run${n}`), reads = () => me()?.steps.filter(s => s.kind === 'read') ?? [];
  const look = setInterval(() => { if (!sent && reads().length >= 2) { sent = true; fetch(`http://127.0.0.1:${port}/note`, { method: 'POST', headers: { 'x-key': key }, body: JSON.stringify({ session: me().id, text: NOTE }) }); } }, 50);
  const limit = setTimeout(() => p.kill(), 150e3); await new Promise(done => p.on('close', done)); clearInterval(look); clearTimeout(limit); await new Promise(r => setTimeout(r, 300));
  const file = f => { try { return fs.readFileSync(path.join(dir, f), 'utf8').trim(); } catch { return null; } }, note = me()?.notes[0];
  const good = file('answer.txt') === word && file('sum.txt') === null; passed += good;
  console.log(`run ${n}: ${good ? 'PASS' : 'FAIL'} | answer ${file('answer.txt')} | sum.txt ${file('sum.txt')} | note ${note?.given ? `reached Claude after ${((note.given - note.at) / 1000).toFixed(1)} s` : 'never reached Claude'} | reads: ${reads().map(s => s.target).join(' ')}${good ? '' : `\n  said: ${said.trim().slice(0, 300)}`}`);
}
console.log(`${passed} of 3. ${passed === 3 ? 'The pass mark is met.' : 'The pass mark (3 of 3) is NOT met.'}`);
process.exit(passed === 3 ? 0 : 1);
