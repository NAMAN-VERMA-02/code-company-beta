// A server for this computer only. Any website can try to call 127.0.0.1, so every call needs the key, our Host and our Origin.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createFeed } from './feed.mjs';
import { createLink } from './link.mjs';
import { createLobby } from './lobby.mjs';
import { events, HEADERS, listen, readJson, reply, sameAs, serve } from './web.mjs';

const FILES = { '/': ['index.html', 'text/html'], '/page.js': ['page.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'] };
const ROOM = 'https://code-company-room.onrender.com';

/** aloneMs: switch off after this long without an open TV window. */
export function startServer({ port, key, aloneMs = Infinity, room = process.env.CODE_COMPANY_ROOM ?? ROOM }) {
  let alone = 0; // counted in ticks, not by the clock: a sleeping laptop does not count
  const windows = new Map(); // who -> sends an event to that window
  const links = new Map(); // who -> its line to the online room. Without an invite code a window stays in the lobby on this computer
  const push = (who, name, data) => windows.get(who)?.(name, data);
  const lobby = createLobby({ send: (who, message) => push(who, 'lobby', message) });
  const feed = createFeed({ changed() {
    for (const who of windows.keys()) push(who, 'feed', feed.view());
    for (const who of windows.keys()) (links.get(who) ?? lobby).setWorking(who, feed.working());
  } });
  const sameKey = sameAs(key), tv = crypto.createHash('sha256').update(`room ${key}`).digest('hex').slice(0, 32); // stays the same, and does not give the key away

  function unlink(who) { links.get(who)?.close(); if (links.delete(who) && windows.has(who)) lobby.enter(who, feed.working()); }
  function link(who, code) {
    unlink(who); lobby.leave(who);
    links.set(who, createLink({ url: room, code, tv, working: feed.working(), send(m) { push(who, 'lobby', m); if (m.problem === 'code') unlink(who); } }));
  }

  const server = serve(async (req, res) => {
    const own = `127.0.0.1:${server.address().port}`, url = new URL(req.url, `http://${own}`);
    const answer = code => reply(res, code);
    if (req.headers.host !== own) return answer(403);
    if (req.headers.origin && req.headers.origin !== `http://${own}`) return answer(403);

    if (req.method === 'GET' && FILES[url.pathname]) {
      const [name, type] = FILES[url.pathname]; // these files hold no key and no data
      return res.writeHead(200, { ...HEADERS, 'content-type': `${type}; charset=utf-8` }).end(fs.readFileSync(new URL(`public/${name}`, import.meta.url)));
    }
    if (url.pathname === '/favicon.ico') return res.writeHead(204, HEADERS).end();
    if (!sameKey(req.headers['x-key'] ?? url.searchParams.get('key'))) return answer(403);

    if (req.method === 'GET' && url.pathname === '/events') {
      const who = crypto.randomUUID();
      windows.set(who, events(res));
      push(who, 'you', who); push(who, 'feed', feed.view());
      lobby.enter(who, feed.working());
      return req.on('close', () => { windows.delete(who); unlink(who); lobby.leave(who); });
    }
    if (req.method !== 'POST') return answer(404);

    const data = await readJson(req, 300e3), { who, code } = data, what = url.pathname.slice(7);
    if (url.pathname === '/hook') { feed.event(data); return answer(200); }
    if (!url.pathname.startsWith('/lobby/')) return answer(404);
    if (what === 'join' && windows.has(who)) {
      if (code && !/^[\w-]{12,64}$/.test(code)) { push(who, 'lobby', { type: 'link', problem: 'code' }); return answer(409); }
      if (code) link(who, code); else unlink(who);
    }
    const ok = await (links.get(who) ?? lobby).act(who, what, data);
    if (what === 'stop') unlink(who);
    answer(ok ? 200 : 409);
  });

  const beat = setInterval(() => {
    feed.check(); lobby.tick();
    alone = windows.size ? 0 : alone + 1000;
    if (alone > aloneMs) server.close();
  }, 1000);
  const off = () => clearInterval(beat); // or a second start, that finds the port taken, never ends
  server.on('close', () => { off(); for (const l of links.values()) l.close(); }).on('error', off);
  return listen(server, port, '127.0.0.1');
}
