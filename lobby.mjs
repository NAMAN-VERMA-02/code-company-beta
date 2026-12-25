// Channel 2: who is waiting, who meets whom. It knows only what people typed into the lobby form or the chat.
// It has no way to reach Claude and no way to read the feed, on purpose (test/walls.test.mjs checks that).
const CLOSING_MS = 10e3, NOT_AGAIN_MS = 60e3;
const FILLER = new Set('a an and app build building for from in it make making me my new of on or our project simple small some something that the this tool to using website with working'.split(' '));

export const topics = line => new Set((line.toLowerCase().match(/[\p{L}\p{M}\p{N}+#]{2,}/gu) ?? []).filter(w => !FILLER.has(w)).map(w => w.length > 3 ? w.replace(/s$/, '') : w));
// shortcut: same words only, so "game" does not meet "jogo"; upgrade when people from two languages rarely match.
export const inCommon = (a, b) => { const B = topics(b); return [...topics(a)].filter(w => B.has(w)); };

// shortcut: a person is one TV and all of this is forgotten on restart; upgrade when there is a login.
export function createLobby({ send, now = Date.now }) {
  const people = new Map(), blocked = new Set(), friends = new Set(); let rooms = 0;
  const pair = (a, b) => [a, b].sort().join(' ');
  const here = p => p.free || p.working;
  const open = () => [...people.values()].filter(p => p.looking && !p.room && here(p)).sort((a, b) => a.since - b.since);

  function tell(p) {
    if (p.room) return;
    const state = !p.looking ? 'off' : here(p) ? 'looking' : 'resting', others = open().filter(o => o !== p && !blocked.has(pair(o.tv, p.tv))).length;
    if (p.told !== `${state} ${others}`) { p.told = `${state} ${others}`; send(p.id, { type: 'state', state, others }); }
  }
  const tellAll = () => people.forEach(tell);

  /** A reported person only hears that the other one left. */
  function end(room, why, by) {
    for (const p of [room.a, room.b]) { p.room = null; p.told = ''; p.since = now(); send(p.id, { type: 'bye', why: why === 'report' && p !== by ? 'stop' : why, you: p === by }); }
  }
  /** The two who have most in common first, then those who waited longest. Nobody is kept waiting for a better match. */
  function match() {
    const score = (a, b) => (friends.has(pair(a.tv, b.tv)) ? 100 : 0) + inCommon(a.line, b.line).length;
    const may = (a, b) => !blocked.has(pair(a.tv, b.tv)) && !(now() - (a.skipped.get(b.tv) ?? -Infinity) < NOT_AGAIN_MS);
    for (;;) {
      // shortcut: compares everybody with everybody; upgrade when hundreds wait at once.
      const wait = open(), pairs = wait.flatMap((a, i) => wait.slice(i + 1).filter(b => may(a, b)).map(b => [a, b, score(a, b)]));
      if (!pairs.length) break;
      const [a, b] = pairs.sort((x, y) => y[2] - x[2])[0]; // sort is stable, and "wait" starts with the longest wait
      const room = { id: ++rooms, a, b, closeAt: 0 };
      for (const [me, other] of [[a, b], [b, a]]) {
        me.room = room; me.met = other.id; me.metIn = room.id; me.past.set(room.id, other.tv);
        send(me.id, { type: 'met', room: room.id, line: other.line, lang: other.lang, why: other.working ? 'claude' : 'free', same: inCommon(me.line, other.line), again: friends.has(pair(a.tv, b.tv)) });
      }
    }
    tellAll();
  }
  const part = (p, why) => {
    if (!p.room) return;
    const { a, b } = p.room;
    a.skipped.set(b.tv, now()); b.skipped.set(a.tv, now());
    end(p.room, why, p);
  };

  // These are about one person. A click or a message meant for the last one must not reach the next one.
  const ABOUT = new Set(['next', 'say', 'again']);
  const does = {
    join(p, { line, lang, free }) {
      if (typeof line !== 'string' || !line.trim() || !/^[a-z]{2,3}$/.test(lang)) return false;
      if (!p.room) Object.assign(p, { line: line.trim().slice(0, 120), lang, free: free === true, looking: true, since: now() });
    },
    next(p) { part(p, 'next'); },
    stop(p) { p.looking = false; part(p, 'stop'); },
    say(p, { text }) {
      if (!p.room || typeof text !== 'string' || !text.trim()) return false;
      const other = p.room.a === p ? p.room.b : p.room.a, clean = text.trim().slice(0, 500);
      send(other.id, { type: 'said', text: clean }); send(p.id, { type: 'said', text: clean, you: true });
    },
    /** About any chat of this window: the other one may have left first, and the next person may already be here. */
    report(p, { room }) {
      const other = p.past.get(room); if (!other) return false;
      blocked.add(pair(p.tv, other)); friends.delete(pair(p.tv, other)); if (p.room?.id === room) part(p, 'report');
    },
    again(p) {
      const tv = p.past.get(p.metIn), key = pair(p.tv, tv), other = people.get(p.met);
      if (!tv || blocked.has(key)) return false;
      p.wants.add(tv);
      if (other?.wants.has(p.tv)) { friends.add(key); for (const x of [p, other]) send(x.id, { type: 'again' }); }
    },
  };

  return {
    /** tv: stays the same when a window comes back, so a report outlives a lost line. */
    enter(id, working, tv = id) { people.set(id, { id, tv, working, looking: false, free: false, line: '', lang: 'en', since: 0, room: null, met: null, metIn: 0, past: new Map(), skipped: new Map(), wants: new Set() }); tell(people.get(id)); },
    leave(id) { const p = people.get(id); if (!p) return; people.delete(id); p.looking = false; part(p, 'stop'); match(); },
    act(id, what, data = {}) {
      const p = people.get(id);
      if (!p || !Object.hasOwn(does, what) || (ABOUT.has(what) && data.room !== p.metIn) || does[what](p, data) === false) return false;
      if (what !== 'say') match();
      return true;
    },
    setWorking(id, on) { const p = people.get(id); if (p && p.working !== on) { p.working = on; this.tick(); } },
    tick() {
      for (const room of new Set([...people.values()].map(p => p.room).filter(Boolean))) {
        const gone = [room.a, room.b].find(p => !here(p));
        if (!gone && room.closeAt) { room.closeAt = 0; for (const p of [room.a, room.b]) send(p.id, { type: 'stay' }); }
        else if (gone && !room.closeAt) { room.closeAt = now() + CLOSING_MS; for (const p of [room.a, room.b]) send(p.id, { type: 'closing', seconds: CLOSING_MS / 1000, you: p === gone }); }
        else if (gone && now() >= room.closeAt) end(room, 'done', gone);
      }
      match();
    },
  };
}
