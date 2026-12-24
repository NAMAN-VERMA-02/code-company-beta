// A server for this computer only. Any website can try to call 127.0.0.1, so every call needs the key, our Host and our Origin.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { createFeed } from './feed.mjs';
import { createLobby } from './lobby.mjs';

const FILES = { '/': ['index.html', 'text/html'], '/page.js': ['page.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'] };
const HEADERS = {
  'content-security-policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store',
};

/** aloneMs: switch off after this long without an open TV window. */
export function startServer({ port, key, aloneMs = Infinity }) {
  let alone = 0; // counted in ticks, not by the clock: a sleeping laptop does not count
  const windows = new Map(); // who -> open event stream
  const push = (who, name, data) => windows.get(who)?.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
  const lobby = createLobby({ send: (who, message) => push(who, 'lobby', message) });
  const feed = createFeed({ changed() {
    for (const who of windows.keys()) push(who, 'feed', feed.view());
    for (const who of windows.keys()) lobby.setWorking(who, feed.working());
  } });
  const right = Buffer.from(key), sameKey = given => { const g = Buffer.from(given ?? ''); return g.length === right.length && crypto.timingSafeEqual(g, right); };

  // One odd request, also one without the key, must never switch the TV off.
  const server = http.createServer((req, res) => handle(req, res).catch(() => { if (res.headersSent) res.destroy(); else res.writeHead(400, HEADERS).end(); }));
  async function handle(req, res) {
    const own = `127.0.0.1:${server.address().port}`, url = new URL(req.url, `http://${own}`);
    const answer = (code, body = {}) => res.writeHead(code, { ...HEADERS, 'content-type': 'application/json' }).end(JSON.stringify(body));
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
      res.writeHead(200, { ...HEADERS, 'content-type': 'text/event-stream' });
      windows.set(who, res);
      push(who, 'you', who); push(who, 'feed', feed.view());
      lobby.enter(who, feed.working());
      return req.on('close', () => { windows.delete(who); lobby.leave(who); });
    }
    if (req.method !== 'POST') return answer(404);

    let data, text = '';
    req.setEncoding('utf8');
    try { for await (const part of req) if ((text += part).length > 300e3) return answer(413); data = JSON.parse(text); } catch { return answer(400); }
    if (data === null || typeof data !== 'object') return answer(400);
    if (url.pathname === '/hook') { feed.event(data); return answer(200); }
    if (url.pathname.startsWith('/lobby/')) return answer(lobby.act(data.who, url.pathname.slice(7), data) ? 200 : 409);
    answer(404);
  }

  const beat = setInterval(() => {
    feed.check(); lobby.tick();
    alone = windows.size ? 0 : alone + 1000;
    if (alone > aloneMs) server.close();
  }, 1000);
  const off = () => clearInterval(beat); // or a second start, that finds the port taken, never ends
  server.on('close', off).on('error', off);
  return new Promise((done, fail) => server.on('error', fail).listen(port, '127.0.0.1', () => done(server)));
}
