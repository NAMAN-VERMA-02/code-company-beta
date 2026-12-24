// "/code-company:tv" stops here, before Claude sees it, so opening the TV costs none of the Claude limit.
import { spawn } from 'node:child_process';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const tv = fileURLToPath(new URL('tv.mjs', import.meta.url));
// It must not stand in your project: Windows then refuses to rename or delete that folder.
spawn(process.execPath, [tv, '--background'], { cwd: os.homedir(), detached: true, stdio: 'ignore', windowsHide: true }).unref();
console.log(JSON.stringify({ decision: 'block', reason: `The TV opens in Chrome now. Claude did not get this command. No TV after ten seconds? Run this in a terminal and read what it says: node "${tv}"` }));
