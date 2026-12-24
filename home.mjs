// Where the server and the hook find each other: one small file with the port, a random key and the server's process id.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = process.env.CODE_COMPANY_HOME ?? path.join(os.homedir(), '.code-company');
const file = path.join(dir, 'state.json');

/** The key stays the same from start to start, so an open TV window finds its way back. */
export function getKey() {
  try { const { key } = JSON.parse(fs.readFileSync(file, 'utf8')); if (/^[0-9a-f]{48}$/.test(key)) return key; } catch { /* first run */ }
  return crypto.randomBytes(24).toString('hex');
}
/** Only once the port is ours: the hook sends pieces of code there. The process id tells it when the TV is off. */
export function saveState(port, key) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ port, key, pid: process.pid }), { mode: 0o600 });
}
