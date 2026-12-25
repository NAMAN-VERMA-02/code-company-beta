// The online room: the lobby on a server of its own. It knows what lobby.mjs knows and nothing else, writes nothing down and logs nothing.
// ROOM_CODE=<the invite code> PORT=<port> node room.mjs
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createLobby } from './lobby.mjs';
import { events, listen, readJson, reply, sameAs, serve } from './web.mjs';

// shortcut: one code for everybody and no login; upgrade before strangers may come in.
const MAX_WINDOWS = 100, BURST = 20;

export function startRoom({ port, code, goneMs = 45e3, host = '0.0.0.0' }) {
  const windows = new Map(); // who -> { push, res, seen, left }
  const lobby = createLobby({ send: (who, message) => windows.get(who)?.push('lobby', message) });
  const invited = sameAs(`Bearer ${code}`);
  const server = serve(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://room');
    if (req.method === 'GET' && pathname === '/') return reply(res, 200, { name: 'Code Company room' });
    if (!invited(req.headers.authorization)) return reply(res, 403);
    const tv = req.headers['x-tv'];
    if (req.method === 'GET' && pathname === '/events') {
      if (!/^[0-9a-f]{32}$/.test(tv)) return reply(res, 400);
      if (windows.size >= MAX_WINDOWS) return reply(res, 503);
      const who = crypto.randomUUID(), push = events(res); // only this window ever learns its id
      windows.set(who, { push, res, seen: Date.now(), left: BURST });
      push('you', who); lobby.enter(who, false, tv);
      return req.on('close', () => { windows.delete(who); lobby.leave(who); });
    }
    if (req.method !== 'POST' || !pathname.startsWith('/lobby/')) return reply(res, 404);
    const data = await readJson(req, 8e3), what = pathname.slice(7), w = windows.get(data.who);
    if (!w) return reply(res, 410);
    w.seen = Date.now();
    if (w.left < 1) return reply(res, 429);
    w.left--;
    if (what === 'alive') { lobby.setWorking(data.who, data.working === true); return reply(res, 200); }
    reply(res, lobby.act(data.who, what, data) ? 200 : 409);
  });

  let tick = 0;
  const beat = setInterval(() => {
    lobby.tick(); tick++;
    for (const w of windows.values()) {
      w.left = Math.min(BURST, w.left + 1); // one action a second is plenty for a person
      if (tick % 20 === 0) w.res.write(':\n\n'); // so the other end knows the line is alive
      if (Date.now() - w.seen > goneMs) w.res.destroy(); // a sleeping laptop says no goodbye
    }
  }, 1000);
  const off = () => clearInterval(beat);
  server.on('close', off).on('error', off);
  return listen(server, port, host);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const code = process.env.ROOM_CODE ?? '';
  if (!/^[\w-]{12,64}$/.test(code)) { console.error('ROOM_CODE is missing or shorter than 12 letters.'); process.exit(1); }
  await startRoom({ port: Number(process.env.PORT ?? 8080), code });
  console.log('The room is open.');
}
