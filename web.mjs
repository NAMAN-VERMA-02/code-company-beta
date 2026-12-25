// What the TV's own server and the online room have in common.
import crypto from 'node:crypto';
import http from 'node:http';

export const HEADERS = {
  'content-security-policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store',
};
export const reply = (res, code, body = {}) => res.writeHead(code, { ...HEADERS, 'content-type': 'application/json' }).end(JSON.stringify(body));
/** Compares without telling, by the time it takes, how much was right. */
export function sameAs(secret) {
  const right = Buffer.from(secret);
  return given => { const g = Buffer.from(given ?? ''); return g.length === right.length && crypto.timingSafeEqual(g, right); };
}
export async function readJson(req, max) {
  let text = '';
  req.setEncoding('utf8');
  for await (const part of req) if ((text += part).length > max) throw Object.assign(new Error('too long'), { code: 413 });
  const data = JSON.parse(text);
  if (data === null || typeof data !== 'object') throw new Error('not an object');
  return data;
}
/** An open stream of events to one window. */
export function events(res) {
  res.writeHead(200, { ...HEADERS, 'content-type': 'text/event-stream' });
  return (name, data) => res.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
}
/** One odd request, also one without the key, must never switch the server off. */
export const serve = handle => http.createServer((req, res) => handle(req, res).catch(e => { if (res.headersSent) res.destroy(); else reply(res, e.code === 413 ? 413 : 400); }));
export const listen = (server, port, host) => new Promise((done, fail) => server.on('error', fail).listen(port, host, () => done(server)));
