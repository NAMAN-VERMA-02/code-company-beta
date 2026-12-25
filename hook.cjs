// Claude Code runs this on its events. It tells the TV what happened. It never prints: what a hook prints, Claude reads.
// It must never break or slow Claude: any problem ends in silence and exit code 0.
// CommonJS on purpose: importing node:http from an ES module took about 95 ms more on every tool call.
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const LIMIT_MS = 800;
const FIELDS = ['file_path', 'notebook_path', 'path', 'pattern', 'command', 'old_string', 'new_string', 'content', 'url', 'query', 'description'];
setTimeout(() => process.exit(0), LIMIT_MS + 200).unref();

try {
  const input = JSON.parse(fs.readFileSync(0, 'utf8'));
  // Our own command stops before Claude sees it, so no job starts. An editor can put the open file on a line before it.
  if (/^\/code-company:/m.test(input.prompt)) process.exit(0);
  // The same file home.mjs writes.
  const { port, key, pid } = JSON.parse(fs.readFileSync(path.join(process.env.CODE_COMPANY_HOME ?? path.join(os.homedir(), '.code-company'), 'state.json'), 'utf8'));
  process.kill(pid, 0); // sends nothing, but throws when the TV is off: another program may have its port by now
  // Only pieces travel, and only to this computer. Never the prompt, never what a file or a command returned.
  const tool = {};
  for (const f of FIELDS) if (typeof input.tool_input?.[f] === 'string') tool[f] = input.tool_input[f].slice(0, 20000);
  const body = JSON.stringify({
    event: input.hook_event_name, session: input.session_id, cwd: input.cwd, transcript: input.transcript_path,
    agent: !!input.agent_id, name: input.tool_name, id: input.tool_use_id, tool,
  });
  const req = http.request({ host: '127.0.0.1', port, path: '/hook', method: 'POST', agent: false, timeout: LIMIT_MS, headers: { 'x-key': key, 'content-type': 'application/json' } }, res => res.resume());
  req.on('timeout', () => req.destroy()).on('error', () => {});
  req.end(body);
} catch { /* TV is off, or input we do not know */ }
