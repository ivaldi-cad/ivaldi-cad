#!/usr/bin/env node
// Dave's rule: never an em dash, anywhere. This hook enforces it, because a
// written rule alone gets missed. Plain Node, no dependencies, safe on Windows.
//
//   node no-em-dash.mjs post   PostToolUse on Write/Edit/MultiEdit/NotebookEdit
//   node no-em-dash.mjs bash   PreToolUse on Bash (commit messages, echo into files)
//   node no-em-dash.mjs stop   Stop (Claude's own reply to Dave)
//
// To test for an em dash in code, build it from its code point, String.fromCharCode(0x2014), never the
// character or an escape: tests/repo-rules.test.mjs refuses every spelling of it in a project file.

import { readFileSync } from 'node:fs';

// The character and the ways HTML and XML spell it, each split so this file does not match itself.
const DASH = new RegExp([String.fromCharCode(0x2014), '&' + 'mdash;', '&#' + '8212;', '&#x' + '2014;'].join('|'), 'i');
const FIX = 'Dave\'s rule: never use an em dash, anywhere. Use a comma, a colon, a full stop or brackets. ' +
  'If code must detect one, build it from its code point: String.fromCharCode(0x2014).';

function input() {
  try { return JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { return {}; }
}

function texts(ti) {
  if (!ti || typeof ti !== 'object') return [];
  const out = [];
  for (const k of ['content', 'new_string', 'new_source', 'command']) if (typeof ti[k] === 'string') out.push(ti[k]);
  if (Array.isArray(ti.edits)) for (const e of ti.edits) if (e && typeof e.new_string === 'string') out.push(e.new_string);
  return out;
}

function lastReply(path) {
  let lines;
  try { lines = readFileSync(path, 'utf8').split('\n'); } catch { return ''; }
  for (let i = lines.length - 1; i >= 0; i--) {
    let e;
    try { e = JSON.parse(lines[i]); } catch { continue; }
    const m = e.message || e;
    if ((e.type || m.role) !== 'assistant') continue;
    const c = m.content;
    if (typeof c === 'string') return c;
    if (Array.isArray(c)) {
      const t = c.filter(b => b && b.type === 'text').map(b => b.text).join('\n');
      if (t) return t;
    }
  }
  return '';
}

const mode = process.argv[2];
const ev = input();

if (mode === 'post' || mode === 'bash') {
  if (texts(ev.tool_input).some(t => DASH.test(t))) {
    const where = ev.tool_input?.file_path || ev.tool_input?.notebook_path || 'the command';
    const what = mode === 'bash' ? 'That command contains an em dash, so it was not run.'
      : `An em dash was written to ${where}. Take it out now.`;
    process.stderr.write(`${what} ${FIX}\n`);
    process.exit(2);
  }
  process.exit(0);
}

if (mode === 'stop') {
  if (ev.stop_hook_active) process.exit(0); // never loop
  const reply = typeof ev.last_assistant_message === 'string' ? ev.last_assistant_message : lastReply(ev.transcript_path);
  if (DASH.test(reply)) {
    process.stdout.write(JSON.stringify({ decision: 'block', reason: `Your last reply to Dave has an em dash in it. Send it again without any. ${FIX}` }));
  }
  process.exit(0);
}

process.exit(0);
