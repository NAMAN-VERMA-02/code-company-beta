// The line from one TV window to the online room. Only the fields named here go out, so nothing from channel 1 can.
const OUT = { join: ['line', 'lang', 'free'], next: ['room'], stop: [], say: ['room', 'text'], report: ['room'], again: ['room'] };
const ALIVE_MS = 15e3, SILENT_MS = 60e3;

/** The same calls as a lobby, for one window. It comes back by itself when the line breaks, and joins again. */
export function createLink({ url, code, tv, working, send }) {
  let who = '', joined = null, closed = false, heard = 0, line = null;
  const headers = { authorization: `Bearer ${code}`, 'content-type': 'application/json', 'x-tv': tv };
  const post = (what, data) => fetch(`${url}/lobby/${what}`, { method: 'POST', headers, body: JSON.stringify({ ...data, who }), signal: AbortSignal.timeout(15e3) }).then(r => r.ok, () => false);
  const alive = () => who && post('alive', { working });

  async function listen() {
    line = new AbortController(); heard = Date.now() + 60e3; // a room that sleeps needs up to a minute to wake up
    const res = await fetch(`${url}/events`, { headers, signal: line.signal });
    if (res.status === 403) return 'code';
    if (!res.ok) throw new Error(`room says ${res.status}`);
    let text = '';
    for await (const part of res.body.pipeThrough(new TextDecoderStream())) {
      heard = Date.now(); text += part;
      const all = text.split('\n\n'); text = all.pop();
      for (const m of all) {
        const [, name, data] = /^event: (\w+)\ndata: (.*)$/.exec(m) ?? [];
        const said = data && JSON.parse(data);
        if (name === 'lobby' && said.state !== 'off') send(said); // "off" is only the moment before we join
        if (name === 'you') { who = said; await alive(); if (joined) post('join', joined); }
      }
    }
  }
  const beat = setInterval(alive, ALIVE_MS), watch = setInterval(() => { if (Date.now() - heard > SILENT_MS) line?.abort(); }, 5e3);
  const close = () => { closed = true; clearInterval(beat); clearInterval(watch); line?.abort(); };
  (async () => {
    for (let pause = 1000; !closed; pause = Math.min(pause * 2, 20e3)) {
      send({ type: 'link', problem: 'away' });
      if (await listen().catch(() => '') === 'code') { close(); send({ type: 'link', problem: 'code' }); }
      if (who) pause = 1000;
      who = '';
      if (!closed) await new Promise(r => setTimeout(r, pause));
    }
  })();

  return {
    async act(id, what, data) {
      if (!Object.hasOwn(OUT, what)) return false;
      const out = Object.fromEntries(OUT[what].map(k => [k, data[k]]));
      if (what === 'join') joined = out;
      return who ? post(what, out) : what === 'join';
    },
    setWorking(id, on) { if (working !== on) { working = on; alive(); } },
    close,
  };
}
