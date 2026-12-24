// ---------- the key comes after the # so it never travels in a web address, then it leaves the address bar ----------
if (location.hash.length > 1) { sessionStorage.key = location.hash.slice(1); history.replaceState(null, '', '/'); }
const KEY = sessionStorage.key ?? '';

// The whole TV moves into the pop-up window, so parts are looked up once and kept.
const $ = Object.fromEntries([...document.querySelectorAll('[id]')].map(e => [e.id, e]));
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const post = (path, body) => fetch(path, { method: 'POST', headers: { 'x-key': KEY, 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.ok, () => false);

{ let d = 'M0 0H600V34', h = ''; for (let i = 0; i < 20; i++) { const x = 600 - i * 30; d += `Q${x - 15} 74 ${x - 30} 34`; h += `<circle cx="${x - 15}" cy="38" r="4"/><circle cx="${x - 15}" cy="22" r="2.4"/><circle cx="${x - 30}" cy="26" r="2"/>`; } $.lace.setAttribute('d', `${d}Z`); $.holes.innerHTML = h; }

const paint = $.noise.getContext('2d'); let snowEnd = 0;
function snow(ms) {
  if (calm) return;
  const running = snowEnd > performance.now(); snowEnd = performance.now() + ms; $.noise.className = 'on';
  if (!running) (function frame() {
    const im = paint.createImageData(150, 90); for (let i = 0; i < im.data.length; i += 4) { im.data[i] = im.data[i + 1] = im.data[i + 2] = Math.random() * 255; im.data[i + 3] = 255; }
    paint.putImageData(im, 0, 0);
    if (performance.now() < snowEnd) $.tv.ownerDocument.defaultView.requestAnimationFrame(frame); else $.noise.className = '';
  })();
}

// ---------- the line to the server ----------
let who = '', sessions = [], picked = '', online = false;
const events = new EventSource(`/events?key=${encodeURIComponent(KEY)}`);
events.addEventListener('you', e => { who = JSON.parse(e.data); online = true; lobbyState({ state: 'off', others: 0 }); });
events.addEventListener('feed', e => { sessions = JSON.parse(e.data); drawFeed(); });
events.addEventListener('lobby', e => { const m = JSON.parse(e.data); lobby[m.type]?.(m); });
events.onerror = () => { online = false; drawState(); };

// ---------- channel 1 ----------
const session = () => sessions.find(s => s.id === picked) ?? sessions[0];
const clock = ms => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
function drawState() {
  const s = session(), text = !online ? ['The TV is off. Start it again with node tv.mjs'] : s?.working ? ['Claude is working, ', el('b', { textContent: clock(Date.now() - s.since) })] : ['Claude is not working'];
  for (const box of $.tv.querySelectorAll('.state')) box.replaceChildren(...text.map(t => t.cloneNode?.(true) ?? t));
}
setInterval(drawState, 1000);

const drawn = new Map(); // id -> [what it was drawn from, element]
function stepRow(s) {
  const li = el('li', { className: `${s.kind} ${s.level}` }, el('span', { className: 'k', textContent: s.kind === 'other' ? 'USE' : s.kind.toUpperCase() }), el('span', { className: 't', textContent: s.target }));
  if ((s.kind === 'read' && s.level !== 'skip') || s.kind === 'edit') {
    const file = s.target.split(' in ').at(-1);
    li.append(el('button', { type: 'button', className: 'link', textContent: s.kind === 'read' ? 'This first' : 'Not this', onclick: () => tell(s.kind === 'read' ? `Look at ${file} first, it matters more.` : `Do not change ${file}. If you already did, undo that change.`) }));
  }
  const why = s.state === 'now' ? 'Doing it now.' : s.why;
  if (why) li.append(el('span', { className: 'why', textContent: why }));
  if (s.kind === 'edit' && s.level !== 'skip' && s.del.length + s.ins.length) li.append(el('pre', {}, ...s.del.map(t => el('del', { textContent: `- ${t}` })), ...s.ins.map(t => el('ins', { textContent: `+ ${t}` }))));
  return li;
}
const noteRow = n => el('li', { className: 'note' }, el('span', { className: 'k', textContent: 'YOU' }), el('span', { className: 't', textContent: n.text }),
  el('span', { className: 'why', textContent: n.given ? `Claude got this after ${((n.given - n.at) / 1000).toFixed(1)} s.` : n.missed ? 'Claude finished before it could read this.' : 'Claude gets this after the step it is on.' }));

function drawFeed() {
  const s = session();
  $.which.hidden = sessions.length < 2;
  $.which.replaceChildren(...sessions.map(x => el('option', { value: x.id, textContent: `${x.name}${x.working ? ', working' : ''}`, selected: x === s })));
  $.nothing.textContent = s ? '' : 'No Claude seen yet. Start a job with Claude Code in the project you hooked up.';
  $.note.disabled = !s?.working; $.note.placeholder = s?.working ? 'Tell Claude, without stopping it' : 'Claude is not working';
  const items = s ? [...s.steps, ...s.notes].sort((a, b) => a.at - b.at) : [], low = $.steps.scrollHeight - $.steps.scrollTop - $.steps.clientHeight < 40;
  for (const id of drawn.keys()) if (!items.some(i => i.id === id)) { drawn.get(id)[1].remove(); drawn.delete(id); }
  items.forEach((item, at) => {
    const from = JSON.stringify(item), old = drawn.get(item.id);
    if (old?.[0] !== from) { const row = item.kind ? stepRow(item) : noteRow(item); old ? old[1].replaceWith(row) : null; drawn.set(item.id, [from, row]); }
    const row = drawn.get(item.id)[1]; if ($.steps.children[at] !== row) $.steps.insertBefore(row, $.steps.children[at] ?? null);
  });
  if (low) $.steps.scrollTop = $.steps.scrollHeight;
  drawState();
}
async function tell(text) { $.told.textContent = await post('/note', { session: session()?.id, text }) ? '' : 'Not sent: Claude has already finished. Type it in Claude Code.'; }
$.tell.onsubmit = e => { e.preventDefault(); const t = $.note.value.trim(); if (t) { $.note.value = ''; tell(t); } };
$.which.onchange = () => { picked = $.which.value; drawFeed(); };
$.only.onclick = () => { const on = $.steps.classList.toggle('only'); $.only.ariaPressed = on; $.only.textContent = on ? 'Show everything' : 'Only what is worth a look'; };

// ---------- channel 2 ----------
const names = new Intl.DisplayNames(['en'], { type: 'language' });
const LANGS = 'en hi pt es fr de it ja ko zh ar bn ta te mr ur ru id tr vi sw'.split(' ');
const act = (what, more) => post(`/lobby/${what}`, { who, ...more });
let chat = null, closing = 0; // chat: { lang, foreign: [{ box, text }], engine, on }

$.mine.replaceChildren(...LANGS.map(l => el('option', { value: l, textContent: names.of(l) })));
$.mine.value = localStorage.lang ?? (LANGS.includes(navigator.language.slice(0, 2)) ? navigator.language.slice(0, 2) : 'en');
$.line.value = localStorage.line ?? '';
$.setup.onsubmit = e => { e.preventDefault(); localStorage.lang = $.mine.value; localStorage.line = $.line.value; act('join', { line: $.line.value, lang: $.mine.value, free: $.free.checked }); };
for (const b of [$.stop, $.stop1]) b.onclick = () => act('stop');
$.next.onclick = () => act('next');
$.say.onsubmit = e => { e.preventDefault(); const text = $.msg.value.trim(); if (text) { $.msg.value = ''; act('say', { text }); } };

let ended = '';
function lobbyState({ state, others }) {
  chat = null; clearInterval(closing); $.closing.hidden = true;
  $.room.hidden = true; $.setup.hidden = state !== 'off'; $.hold.hidden = state === 'off';
  if (state === 'off') ended = '';
  $.holdline.textContent = ended || (state === 'resting' ? 'Your Claude is not working' : 'Looking for someone');
  $.holdmore.textContent = state === 'resting' ? 'You are back in the lobby when Claude starts its next job. Or press Stop, tick "I am free now" and look again.'
    : others ? 'Others are here. You two just met, so this can take up to a minute.' : 'Nobody else is here right now. Keep watching Claude, this TV will tell you.';
}
const bye = { next: ['', 'They went to the next person.'], stop: ['', 'They left.'], report: ['Reported. You two will never meet again.'], done: ['Your Claude is done, so the chat closed.', 'Their Claude is done, so the chat closed.'] };
const lobby = {
  state: lobbyState,
  met({ line, lang, why, same, again }) {
    snow(600); $.ask.hidden = true; $.hold.hidden = $.setup.hidden = true; $.room.hidden = false; $.rate1.hidden = false;
    chat = { lang, foreign: [], engine: null, on: false }; $.job.replaceChildren();
    // Somebody new can be here before the goodbye was read.
    $.talk.replaceChildren(...(ended ? [el('li', { className: 'soft', textContent: `${ended} This is someone else.` })] : [])); ended = '';
    $.name.textContent = `Someone who writes ${names.of(lang)}`;
    $.same.textContent = again ? 'You both wanted to meet again.' : same.length ? `You both wrote: ${same.join(', ')}` : why === 'claude' ? 'Their Claude is working too.' : 'They are free right now.';
    face(); say($.job, line); translation(false);
    if ($.tv.ownerDocument.activeElement === $.note) $.told.textContent = 'Someone is here for you, on channel 2.'; // do not pull the screen away from a half-written note
    else { if (now !== 2) channel(2); $.msg.focus(); }
  },
  said({ text, you }) {
    const low = $.talk.scrollHeight - $.talk.scrollTop - $.talk.clientHeight < 60, li = el('li', { className: you ? 'me' : '' }, you ? 'You: ' : 'They: ');
    if (you) li.append(text); else { const box = el('span'); li.append(box); say(box, text); }
    $.talk.append(li); if (low) $.talk.scrollTop = $.talk.scrollHeight;
  },
  bye({ why, you }) { ended = bye[why][you ? 0 : 1] ?? ''; snow(400); },
  closing({ seconds, you }) {
    let left = seconds; const show = () => { $.closing.textContent = `${you ? 'Your' : 'Their'} Claude is done. This room closes in ${left}.`; };
    clearInterval(closing); $.closing.hidden = false; show(); closing = setInterval(() => { left = Math.max(0, left - 1); show(); }, 1000);
  },
  stay() { clearInterval(closing); $.closing.hidden = true; },
  again() { ask('You both want to meet again. You will be put together when you are both here.', pick(['Good', shut])); },
};
function face() {
  const g = $.face.getContext('2d'), color = ['#ffd94f', '#8fe6a8', '#ff9c8b'][Math.floor(Math.random() * 3)]; g.clearRect(0, 0, 14, 14); g.fillStyle = color;
  for (let y = 1; y < 13; y++) for (let x = 1; x < 7; x++) if (Math.random() < (y > 9 ? .85 : .5)) { g.fillRect(x, y, 1, 1); g.fillRect(13 - x, y, 1, 1); }
  g.fillStyle = '#0a1240'; g.fillRect(4, 5, 2, 2); g.fillRect(8, 5, 2, 2);
}

// ---------- translation: Chrome's own, on this computer, for what the other person writes ----------
function say(box, text) { const item = { box, text }; chat.foreign.push(item); draw(item); }
async function draw({ box, text }) {
  const { engine, on } = chat ?? {}, out = engine && on ? await engine.translate(text).catch(() => text) : null;
  if (out === null) return box.replaceChildren(text);
  const changed = out.trim().toLowerCase() !== text.trim().toLowerCase();
  if (changed) box.replaceChildren(out, el('small', { className: 'from', textContent: text }));
  else box.replaceChildren(text, ...(/\p{L}+\P{L}+\p{L}+/u.test(text) ? [el('small', { className: 'from', textContent: 'Chrome could not translate this.' })] : []));
}
/** Chrome only fetches a language after a click. When it is already here, translation starts by itself. */
async function translation(clicked) {
  const c = chat, from = c.lang, to = $.mine.value, label = names.of(from), told = (button, text) => { $.lang.hidden = !button; $.lang.textContent = button; $.langsay.hidden = !text; $.langsay.textContent = text; };
  if (from === to) return told('', '');
  if (!('Translator' in self)) return told('', `They write ${label}. This browser cannot translate, Chrome on a computer can.`);
  if (clicked && c.engine) { c.on = !c.on; c.foreign.forEach(draw); return told(c.on ? `Translating ${label} for you. Turn off` : 'Translation is off. Turn on', ''); }
  const pair = { sourceLanguage: from, targetLanguage: to }, can = await Translator.availability(pair).catch(() => 'unavailable');
  if (c !== chat) return;
  if (can === 'unavailable') return told('', `They write ${label}. Chrome cannot translate ${label} to ${names.of(to)} on this computer.`);
  if (can !== 'available' && !clicked) return told(`Translate ${label} for me`, 'The first time, Chrome fetches this language. That can take half a minute.');
  told('', `Getting ${label} ready...`);
  try {
    const engine = await Translator.create({ ...pair, monitor: m => m.addEventListener('downloadprogress', e => { if (c === chat) $.langsay.textContent = `Getting ${label} ready, ${Math.round(e.loaded * 100)}%`; }) });
    if (c !== chat) return;
    c.engine = engine; c.on = true; c.foreign.forEach(draw); told(`Translating ${label} for you. Turn off`, '');
  } catch (e) { if (c === chat) told(`Translate ${label} for me`, `That did not work (${e.name}). Try again.`); }
}
$.lang.onclick = () => translation(true);

// ---------- questions over the screen ----------
let back = null;
function ask(title, ...kids) { if ($.ask.hidden) back = $.tv.ownerDocument.activeElement; $.ask.replaceChildren(el('h2', { id: 'askt', textContent: title }), ...kids); $.ask.hidden = false; $.ask.querySelector('button')?.focus(); }
function shut() { $.ask.hidden = true; back?.focus?.(); }
const pick = (...L) => el('div', { className: 'choice' }, ...L.map(([textContent, onclick]) => el('button', { type: 'button', textContent, onclick })));
$.report.onclick = () => ask('Report this person? The chat ends and you two never meet again.', pick(['Report', () => { shut(); act('report'); }], ['Go back', shut]));
// The stars stay in this browser and go nowhere. Only "meet again" leaves, and only counts when both say it.
$.rate.onclick = $.rate1.onclick = () => {
  const stars = el('div', { id: 'stars' });
  for (let i = 1; i <= 5; i++) stars.append(el('button', { type: 'button', ariaLabel: `${i} of 5`, innerHTML: '<svg viewBox="0 0 24 24"><path d="m12 2.6 2.9 6 6.5.9-4.7 4.6 1.1 6.5-5.8-3.1-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9z"/></svg>', onclick() {
    [...stars.children].forEach((b, k) => { b.className = k < i ? 'full' : ''; });
    localStorage.ratings = JSON.stringify([...JSON.parse(localStorage.ratings ?? '[]'), { at: Date.now(), stars: i }].slice(-200));
    setTimeout(() => ask(i > 3 ? 'Want to meet them again?' : 'Saved. Only you can see this.', pick(...(i > 3 ? [['Yes, if they say yes too', () => { shut(); act('again'); }], ['No', shut]] : [['Back', shut]]))), 350);
  } }));
  ask('How was this chat? Only you see this.', stars, pick(['Skip', shut]));
};

const toEnd = () => { for (const list of [$.steps, $.talk]) list.scrollTop = list.scrollHeight; };

// ---------- the knob, the keys, the window on top ----------
let now = 0;
function channel(n) {
  now = n; snow(420); $.ask.hidden = true; $.home.hidden = n > 0; $.show.hidden = n === 0; $.show.classList.toggle('meet', n === 2);
  $.ch.textContent = n === 2 ? 'CH 02 MEET' : 'CH 01 WATCH'; $.chn.textContent = n; $.knob.firstElementChild.style.transform = `rotate(${n * 60 - 60}deg)`;
  $.steps.scrollTop = $.steps.scrollHeight;
}
$.knob.onclick = () => channel((now + 1) % 3); $.go1.onclick = () => channel(1); $.go2.onclick = () => channel(2);
function keys(e) { if (e.key === 'Escape') $.ask.hidden ? channel(0) : shut(); else if (!e.ctrlKey && !e.altKey && !e.metaKey && !e.target.closest?.('input,select') && $.ask.hidden && '012'.includes(e.key)) channel(Number(e.key)); }
addEventListener('keydown', keys);
$.second.href = `/#${KEY}`;

$.top.hidden = !('documentPictureInPicture' in window);
$.top.onclick = async () => {
  if (documentPictureInPicture.window) return documentPictureInPicture.window.close();
  const small = await documentPictureInPicture.requestWindow({ width: 440, height: 600 });
  small.document.documentElement.lang = 'en'; small.document.title = 'Code Company';
  small.document.head.append(el('meta', { charset: 'utf-8' }), el('link', { rel: 'stylesheet', href: new URL('/style.css', location) }));
  small.document.body.append($.tv); small.addEventListener('keydown', keys); $.away.hidden = false; $.top.textContent = 'Back to the tab'; toEnd();
  small.addEventListener('pagehide', () => { document.body.prepend($.tv); $.away.hidden = true; $.top.textContent = 'Keep on top'; toEnd(); });
};
channel(0); drawFeed();
