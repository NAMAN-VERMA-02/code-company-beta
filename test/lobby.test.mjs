import assert from 'node:assert/strict';
import test from 'node:test';
import { createLobby, inCommon } from '../lobby.mjs';

function room(...names) {
  let time = 1e6; const got = {}, real = createLobby({ now: () => time, send: (id, m) => (got[id] ??= []).push(m) });
  // Like the page: every call says which chat it is about, the one you are in or the last one.
  const lobby = { ...real, act: (id, what, data) => real.act(id, what, { room: last(id, 'met')?.room, ...data }) };
  for (const n of names) lobby.enter(n, false);
  const last = (id, type) => (got[id] ?? []).filter(m => m.type === type).at(-1), count = (id, type) => (got[id] ?? []).filter(m => m.type === type).length;
  const join = (id, line, more) => lobby.act(id, 'join', { line, lang: 'en', free: true, ...more });
  return { lobby, got, last, count, join, pass: ms => { time += ms; lobby.tick(); } };
}

test('people who build alike meet first', () => {
  assert.deepEqual(inCommon('A React game for kids', 'my game, in react'), ['react', 'game']);
  assert.deepEqual(inCommon('making a simple app', 'a simple app that works'), []);
  assert.deepEqual(inCommon('हिंदी कीबोर्ड', 'नया कीबोर्ड'), ['कीबोर्ड']);
  // Three wait while nobody is available, then all of them are: the two alike go together, not the two oldest.
  const r = room('a', 'b', 'c');
  r.join('a', 'rust compiler', { free: false }); r.join('b', 'a shop in php', { free: false }); r.join('c', 'tiny compiler', { free: false });
  assert.equal(r.last('a', 'state').state, 'resting');
  r.lobby.act('b', 'stop'); r.lobby.setWorking('b', true); r.lobby.setWorking('c', true); r.join('b', 'a shop in php', { free: false }); 
  assert.equal(r.count('c', 'met'), 1, 'nobody waits for a better match');
});
test('the best match wins over the longest wait', () => {
  const r = room('a', 'b', 'c', 'd'); r.join('a', 'php shop'); r.join('b', 'music player'); // a and b meet
  r.join('c', 'rust compiler'); r.lobby.act('a', 'next'); // a is taken by c, b waits
  assert.equal(r.last('a', 'met').line, 'rust compiler');
  r.lobby.act('a', 'stop'); assert.equal(r.last('c', 'met').line, 'music player');
  r.lobby.act('b', 'next'); r.join('d', 'compiler for rust');
  assert.deepEqual([r.last('d', 'met').line, r.last('c', 'met').same], ['rust compiler', ['rust', 'compiler']]);
});
test('Next does not bring the same person straight back, Stop leaves the lobby', () => {
  const r = room('a', 'b'); r.join('a', 'x1'); r.join('b', 'y1'); r.lobby.act('a', 'next');
  assert.deepEqual(r.last('b', 'bye'), { type: 'bye', why: 'next', you: false }); assert.equal(r.count('a', 'met'), 1);
  r.pass(61e3); assert.equal(r.count('a', 'met'), 2);
  r.lobby.act('a', 'stop'); r.pass(999e3); assert.equal(r.count('a', 'met'), 2); assert.equal(r.last('a', 'state').state, 'off'); assert.equal(r.last('b', 'state').state, 'looking');
});
test('Report ends the chat and the two never meet again', () => {
  const r = room('a', 'b'); r.join('a', 'x1'); r.join('b', 'y1'); r.lobby.act('a', 'again'); r.lobby.act('b', 'again'); r.lobby.act('a', 'report');
  assert.equal(r.last('b', 'bye').why, 'stop', 'the other one is not told');
  r.pass(1e9); r.pass(1e9); assert.equal(r.count('a', 'met'), 1); assert.equal(r.lobby.act('b', 'again'), false);
});
test('only people whose Claude works, or who said they are free, can be met', () => {
  const r = room('a', 'b'); r.join('a', 'x1', { free: false }); r.join('b', 'y1'); assert.equal(r.count('b', 'met'), 0);
  r.lobby.setWorking('a', true); assert.equal(r.last('b', 'met').why, 'claude');
});
test('ten seconds to say goodbye when a Claude is done, unless it starts again', () => {
  const r = room('a', 'b'); r.lobby.setWorking('a', true); r.join('a', 'x1', { free: false }); r.join('b', 'y1');
  r.lobby.setWorking('a', false); assert.deepEqual(r.last('b', 'closing'), { type: 'closing', seconds: 10, you: false }); r.pass(5e3); assert.equal(r.count('b', 'bye'), 0);
  r.lobby.setWorking('a', true); assert.equal(r.count('b', 'stay'), 1); r.pass(20e3); assert.equal(r.count('b', 'bye'), 0);
  r.lobby.setWorking('a', false); r.pass(10e3); assert.equal(r.last('b', 'bye').why, 'done'); assert.equal(r.last('a', 'state').state, 'resting');
});
test('"meet again" needs a yes from both, and one yes is not told to the other', () => {
  const r = room('a', 'b'); r.join('a', 'x1'); r.join('b', 'y1'); r.lobby.act('a', 'again'); assert.equal(r.count('b', 'again'), 0);
  r.lobby.act('b', 'next'); r.lobby.act('b', 'again'); assert.equal(r.count('a', 'again') + r.count('b', 'again'), 2); r.pass(61e3); assert.equal(r.last('a', 'met').again, true);
});
test('odd calls are refused', () => {
  const r = room('a'); for (const [what, data] of [['join', { line: ' ', lang: 'en' }], ['join', { line: 'x', lang: '<b>' }], ['say', { text: 'x' }], ['report'], ['constructor'], ['nope']]) assert.equal(r.lobby.act('a', what, data), false, what);
  assert.equal(r.lobby.act('ghost', 'stop'), false);
});
test('what was meant for the last person does not reach the next one', () => {
  const r = room('a', 'b', 'c'); r.join('a', 'x1'); r.join('b', 'y1'); const old = r.last('a', 'met').room; r.join('c', 'z1'); r.lobby.act('b', 'stop');
  assert.equal(r.last('a', 'met').line, 'z1');
  for (const what of ['say', 'next', 'again']) assert.equal(r.lobby.act('a', what, { text: 'my phone is 98765', room: old }), false, what);
  assert.equal(r.lobby.act('a', 'report', { room: old }), true); assert.equal(r.lobby.act('a', 'report', { room: 99 }), false);
  assert.equal(r.count('c', 'said') + r.count('c', 'bye'), 0); assert.equal(r.lobby.act('a', 'say', { text: 'hi' }), true); assert.equal(r.last('c', 'said').text, 'hi');
  r.join('b', 'y1'); r.lobby.act('c', 'stop'); r.pass(1e9); assert.equal(r.count('b', 'met'), 1, 'a and b do not meet again, although a reported b during the next chat');
});
test('Report also works after the other one left, and a reported person is not counted as "others are here"', () => {
  const r = room('a', 'b'); r.join('a', 'x1'); r.join('b', 'y1'); r.lobby.act('b', 'next'); assert.equal(r.lobby.act('a', 'report'), true);
  r.pass(1e9); assert.equal(r.count('a', 'met'), 1); assert.equal(r.last('a', 'state').others, 0);
});
test('long lines and messages are cut, and closing the window ends the chat', () => {
  const r = room('a', 'b'); r.join('a', 'x'.repeat(999)); r.join('b', 'y1'); assert.equal(r.last('b', 'met').line.length, 120);
  r.lobby.act('a', 'say', { text: 'm'.repeat(9999) }); assert.equal(r.last('b', 'said').text.length, 500);
  r.lobby.leave('a'); assert.equal(r.last('b', 'bye').why, 'stop'); assert.equal(r.last('b', 'state').state, 'looking');
});
