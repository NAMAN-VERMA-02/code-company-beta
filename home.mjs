// Where the server and the hook find each other: one small file with the port and a random key.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = process.env.CODE_COMPANY_HOME ?? path.join(os.homedir(), '.code-company');
const file = path.join(dir, 'state.json');

export const readState = () => JSON.parse(fs.readFileSync(file, 'utf8'));

export function ensureState(port) {
  let key;
  try { key = readState().key; } catch { /* first run */ }
  key ??= crypto.randomBytes(24).toString('hex');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ port, key }), { mode: 0o600 });
  return { port, key };
}
