const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
function load(file, expr) {
  return vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8') + ';' + expr);
}
const { create, advance, type, gap, stepMs } = load('pursuit.js', 'pursuit');
const { articles, firstLineLengths } = load('assets/articles.js', '({ articles, firstLineLengths })');

test('custom passages keep the entire printable ASCII range and reject other characters', () => {
  const { keyboardText, practiceText } = load('pursuit.js', 'pursuit');
  const keys = Array.from({length:95},(_,i)=>String.fromCharCode(i+32)).join('');
  assert.equal(keyboardText(keys),keys);
  assert.equal(practiceText('  Go中文！\r\nA🙂\t“B”\u200b—é\u0000\u007f  '),'Go A B');
  assert.throws(()=>create(1,[0,1],'中文！🙂\t '),/不能为空/);
  const s = create(1,[0,1],'Go你好!');
  for (const key of '中🙂，') type(s,key);
  assert.equal(s.correct+s.errors,0);
  for (const key of 'Go!') type(s,key);
  assert.equal(s.winner,1);
});

test('replay the recorded thief run with both cars, including the four reversals', () => {
  // Successful input times (ms), estimated from the caret, progress marker
  // and typing audio of 62243496-1-192.mp4. The recording is not needed.
  const times = require('./matches-timing.json');
  const title = 'a girl selling matches';
  const text = articles[title].slice(0, firstLineLengths[title]);
  const s = create(1,[1,1],text);
  assert.equal(times.length,990);
  assert.equal(text.length,times.length);
  const turns = [];
  for (let i=0; i<times.length; i++) {
    advance(s,times[i] - (times[i-1] ?? times[0]));
    if (s.turns > turns.length) turns.push(times[0] + s.elapsed);
    assert.equal(s.winner,null);
    type(s,text[i]);
  }
  assert.equal(s.winner,1);
  assert.equal(turns.length,4);
  const recorded = [48660,75140,99700,130120];
  turns.forEach((ms,i) => assert.ok(Math.abs(ms-recorded[i]) < 300, 'turn ' + (i+1) + ' at ' + ms));
});

test('each passage requires the last character, with no extra space or repeated text', () => {
  assert.equal(Object.keys(articles).length, 50);
  for (const [title, full] of Object.entries(articles)) {
    assert.ok(firstLineLengths[title] > 0 && firstLineLengths[title] <= 1024);
    for (const text of [full, full.slice(0, firstLineLengths[title])]) {
      assert.match(text, /^[ -~]+$/);
      for (const role of [0, 1]) {
        const s = create(role, [1,0], text);
        for (const key of text.slice(0,-1)) type(s,key);
        type(s,'#');
        assert.equal(s.winner,null);
        assert.equal(s.correct, text.length-1);
        type(s,text.at(-1));
        assert.equal(s.winner,1);
        assert.equal(s.correct,text.length);
      }
    }
  }
});

test('wrong keys give no impulse and do not start the computer', () => {
  const s = create(1,[0,1],'Test');
  type(s,'t');
  advance(s,120000);
  assert.equal(s.elapsed,0);
  assert.equal(gap(s),128);
  type(s,'T');
  type(s,'E');
  assert.equal(s.correct,1);
  assert.equal(s.racers[1].speed, Math.fround(.4));
  advance(s,stepMs);
  assert.equal(s.racers[1].speed, .375);
  assert.equal(s.racers[0].action,2);
  advance(s,4000);
  assert.equal(s.winner,0);
  type(s,'e');
  assert.equal(s.correct,1);
});

test('bike starts earlier than car, slowing down returns the player to foot', () => {
  for (const tool of [0,1]) {
    const s = create(0,[tool,1],'abcdef');
    type(s,'a');type(s,'b');advance(s,stepMs);
    assert.equal(s.racers[0].action,tool ? 1 : 2);
    type(s,'c');advance(s,stepMs);
    assert.equal(s.racers[0].action,tool+2);
    advance(s,1000);
    assert.equal(s.racers[0].action,0);
    assert.equal(s.racers[1].action,3);
  }
});

test('a long chase reverses on the loop, with no clock or lead victory', () => {
  const s = create(1,[0,1],'a'.repeat(1000));
  for (let i=0; i<999; i++) {
    type(s,'a');
    advance(s,150);
  }
  assert.ok(s.elapsed > 90000);
  assert.ok(s.turns >= 2);
  assert.equal(s.winner,null);
  type(s,'a');
  assert.equal(s.winner,1);
});

test('police can overtake a thief before the end, independently of display rate', () => {
  for (const frameMs of [10,25,100]) {
    const s = create(0,[1,0],'a'.repeat(150));
    for (let i=0; i<100 && s.winner===null; i++) {
      type(s,'a');
      for (let j=0; j<100; j+=frameMs) advance(s,frameMs);
    }
    assert.equal(s.winner,0);
    assert.ok(s.correct < 100);
  }
});
