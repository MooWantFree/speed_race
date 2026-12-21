'use strict';

const $ = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const main = $('main');
// The standalone build streams the embedded media with the document.
const media = typeof gameParts === 'undefined' ? {} : JSON.parse(gameParts.join(''));
if (typeof gameParts !== 'undefined') gameParts.length = 0;
const styleImages = ['mainmenu_bg','mainmenu_single','mainmenu_multi','mainmenu_exit',
  'setting_bg','police','thief','car','bike','start','cancel','input','blue'];
for (const name of styleImages) {
  if (media[name]) main.style.setProperty('--img-' + name, 'url("' + media[name] + '")');
}
const imageUrl = name => media[name] || 'assets/' + name + '.png';
const soundUrl = name => media[name] || 'assets/audio/' + name + '.wav';

function resize() {
  const max = document.fullscreenElement ? Infinity : 1.6;
  main.style.transform = 'scale(' + Math.min(innerWidth / 800, innerHeight / 600, max) + ')';
}
window.addEventListener('resize', resize);
resize();
function fullscreenControls() {
  for (const button of all('.fullscreen')) {
    button.hidden = !document.fullscreenEnabled;
    button.textContent = document.fullscreenElement ? '退出全屏' : '全屏';
  }
  resize();
}
fullscreenControls();
document.addEventListener('fullscreenchange', () => {
  fullscreenControls();
  if (!document.fullscreenElement && screen === 'race') pause();
});
all('.fullscreen').forEach(button => button.onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    button.textContent = '全屏不可用';
  }
});
if (matchMedia('(pointer: coarse)').matches) {
  $('#keyboardTip').textContent = '本游戏需要实体键盘，建议使用电脑游玩';
}

function readJSON(key) {
  try { return JSON.parse(localStorage.getItem('speed-race.' + key)) || {}; }
  catch { return {}; }
}
function saveJSON(key, data) {
  try {
    localStorage.setItem('speed-race.' + key, JSON.stringify(data));
    return true;
  } catch { return false; }
}
const prefs = readJSON('settings');
let screen = 'loading', role = prefs.role === 1 ? 1 : 0;
let game, sound = prefs.sound !== false, lastTime = 0, finishAt = 0, revealTimer, frameId;
const tools = [1, 0].map((fallback,i) => [0,1].includes(prefs.tools?.[i]) ? prefs.tools[i] : fallback);
$('#scope').value = prefs.scope === 'full' ? 'full' : 'classic';
function remember() {
  saveJSON('settings', { role, tools, title, sound, scope: $('#scope').value });
}
const ctx = $('#race > canvas').getContext('2d');
const line = $('#line').getContext('2d');
const music = new Audio();
music.loop = true;
music.volume = .42;
const effects = {};
function play(name) {
  if (!sound || !effects[name]) return;
  const clip = effects[name];
  clip.currentTime = 0;
  clip.volume = name === 'type' ? .46 : .52;
  clip.play().catch(() => {});
}
function syncMusic() {
  if (sound && screen === 'race') {
    music.play().catch(() => {});
  } else {
    music.pause();
  }
  if (!sound) Object.values(effects).forEach(clip => clip.pause());
}
function show(id) {
  cancelAnimationFrame(frameId);
  clearTimeout(revealTimer);
  screen = id;
  $('#race').classList.remove('showControls');
  const parent = { manual: 'menu', historyPanel: 'menu', paused: 'race', editor: 'settings' }[id];
  const page = parent || id;
  for (const el of all('section')) {
    el.hidden = el.id !== page;
    el.inert = !!parent;
  }
  $('#overlay').hidden = !parent;
  for (const panel of all('#overlay > .panel')) panel.hidden = panel.id !== id;
  document.activeElement.blur();
  syncMusic();
  if (id === 'race') frameId = requestAnimationFrame(tick);
}
function select(group, index) {
  all(group + ' button').forEach((el, i) => el.setAttribute('aria-pressed', String(i === index)));
}
function settings() {
  show('settings');
  $('#library [aria-pressed=true]').scrollIntoView({ block: 'nearest' });
}
const storageKey = 'speed-race.customText';
let customText = '';
let stored = true;
try {
  customText = localStorage.getItem(storageKey) || '';
} catch {
  stored = false;
}
const dependenciesReady = typeof articles !== 'undefined' && typeof firstLineLengths !== 'undefined'
  && typeof pursuit !== 'undefined' && !!$('#gameStyle')?.sheet;
const titles = dependenciesReady ? Object.keys(articles) : [];
let title = titles.includes(prefs.title) ? prefs.title : titles[0];
if (dependenciesReady && prefs.title === null && pursuit.practiceText(customText)) title = null;
function passage() {
  if (title === null) return pursuit.practiceText(customText);
  return $('#scope').value === 'classic' ? articles[title].slice(0, firstLineLengths[title]) : articles[title];
}
function describe() {
  select('#roles', role);
  tools.forEach((tool, i) => select('#tools > div:nth-child(' + (i+1) + ')', 1-tool));
  $('#scopeLabel').hidden = title === null;
  $('#customLabel').hidden = title !== null;
  $('#customLabel').textContent = stored ? '自定义文本 · 全文' : '自定义文本 · 仅本次有效';
  $('#count').textContent = '共 ' + passage().length + ' 个字符';
}
function changed() {
  describe();
  remember();
}
$('#scope').onchange = changed;
titles.forEach((name, i) => {
  const button = document.createElement('button');
  button.textContent = button.title = name;
  button.onclick = () => { title = name; select('#library', i); changed(); };
  $('#articles').append(button);
});
select('#library', title === null ? titles.length : titles.indexOf(title));
const draft = $('#draft');
function updateDraft() {
  const raw = draft.value;
  const clean = pursuit.keyboardText(raw);
  if (raw !== clean) {
    const caret = pursuit.keyboardText(raw.slice(0,draft.selectionStart)).length;
    const removed = [...raw].length - clean.length;
    draft.value = clean;
    draft.setSelectionRange(caret, caret);
    if (removed) $('#filterNote').textContent = '已过滤 ' + removed + ' 个不支持的字符';
  }
  const length = pursuit.practiceText(clean).length;
  $('#draftCount').textContent = length + ' 个字符';
  $('#saveEdit').disabled = !length;
}
// A single multiline insertion can fire several input events in Chrome.
draft.onbeforeinput = () => { $('#filterNote').textContent = ''; };
draft.oninput = event => {
  if (!event.isComposing) updateDraft();
};
draft.addEventListener('compositionend', updateDraft);
$('#custom').onclick = () => {
  $('#filterNote').textContent = '';
  draft.value = customText;
  $('#storageNote').textContent = stored ? '文本保存在当前浏览器中。' : '浏览器存储不可用，刷新后将丢失文本。';
  updateDraft();
  show('editor');
  draft.focus();
};
function cancelEdit() {
  show('settings');
  $('#custom').focus({preventScroll:true});
}
$('#cancelEdit').onclick = cancelEdit;
$('#saveEdit').onclick = () => {
  updateDraft();
  if ($('#saveEdit').disabled) return;
  customText = draft.value;
  try {
    localStorage.setItem(storageKey,customText);
    stored = true;
  } catch {
    stored = false;
  }
  title = null;
  select('#library', titles.length);
  changed();
  settings();
  $('#start').focus({preventScroll:true});
};
all('#roles button').forEach((el, i) => el.onclick = () => { role = i; changed(); });
all('#tools button').forEach((el, i) => el.onclick = () => {
  tools[Math.floor(i/2)] = 1-i%2;
  changed();
});
$('#single').onclick = settings;
$('#exit').onclick = () => show('closed');
$('#result').onclick = () => { $('#result .panel').hidden = false; };
let hideControls;
$('#race').onpointermove = () => {
  $('#race').classList.add('showControls');
  clearTimeout(hideControls);
  hideControls = setTimeout(() => $('#race').classList.remove('showControls'), 1400);
};
$('#help').onclick = () => show('manual');
$('#start').onclick = start;
$('#pause').onclick = pause;
$('#resume').onclick = resume;
all('.back').forEach(el => el.onclick = () => show('menu'));
all('.choose').forEach(el => el.onclick = settings);
all('.retry').forEach(el => el.onclick = start);
function audioLabels() {
  all('.audio').forEach(button => button.textContent = sound ? '声音开启' : '声音关闭');
}
audioLabels();
all('.audio').forEach(el => el.onclick = () => {
  sound = !sound;
  audioLabels();
  remember();
  syncMusic();
});
document.addEventListener('click', e => { if (e.target.closest('button')) play('btn_click'); });

function position(r) {
  const dir = pursuit.directions[r.segment];
  return { ...r, dir: game.direction === 1 ? dir : 3-dir };
}
const imageNames = [...styleImages,'background','lost_0','lost_1','win_0','win_1'];
for (const id of [0,1]) for (const action of [0,1,2,3]) for (const dir of [0,1,2,3]) {
  imageNames.push([id,action,dir].join('_'));
}
const audioNames = [
  'lamister_bg','btn_click','pt_police_catch','pt_police_entry',
  'pt_thief_away','pt_thief_brake','pt_thief_turn','type'
];
const images = new Map();
const timeoutMs = 120000;
async function loadImage(name) {
  if (images.has(name)) return;
  const image = new Image();
  const timer = setTimeout(() => image.removeAttribute('src'),timeoutMs);
  try {
    image.src = imageUrl(name);
    await image.decode();
    images.set(name,image);
  } finally {
    clearTimeout(timer);
  }
}
async function loadAudio(name) {
  const clip = name === 'lamister_bg' ? music : (effects[name] ??= new Audio());
  if (clip.src) return;
  clip.preload = 'auto';
  const url = soundUrl(name);
  if (url.startsWith('data:')) {
    clip.src = url;
    return;
  }
  // file:// cannot fetch sibling files. Let the native audio loader read them.
  if (location.protocol === 'file:') {
    await new Promise((resolve,reject) => {
      const timer = setTimeout(failed,timeoutMs);
      function finish() {
        clearTimeout(timer);
        clip.oncanplay = clip.onerror = null;
      }
      function failed() {
        finish();
        clip.removeAttribute('src');
        reject(new Error(name));
      }
      clip.oncanplay = () => { finish(); resolve(); };
      clip.onerror = failed;
      clip.src = url;
    });
    return;
  }
  // Download the complete file before entering the menu, even on browsers
  // that only buffer the beginning of an HTML audio element.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(),timeoutMs);
  try {
    const response = await fetch(url,{signal:controller.signal});
    if (!response.ok) throw new Error(name);
    const data = await response.blob();
    if (!data.size || data.type.startsWith('text/')) throw new Error(name);
    clip.src = URL.createObjectURL(data);
  } finally {
    clearTimeout(timer);
  }
}
async function preload() {
  const retry = $('#loadRetry'), progress = $('#loadProgress'), note = $('#loadNote');
  $('#loadTitle').textContent = '正在加载游戏资源';
  retry.hidden = true;
  retry.onclick = preload;
  const total = imageNames.length + audioNames.length;
  const initial = typeof gameParts === 'undefined' ? 0 : 0.95;
  let count = 0;
  progress.value = initial;
  note.textContent = '正在准备画面、音乐和音效';
  const tasks = [...imageNames.map(loadImage), ...audioNames.map(loadAudio)];
  const results = await Promise.allSettled(tasks.map(async task => {
    await task;
    count++;
    progress.value = initial + (1 - initial) * count / total;
    note.textContent = '已就绪  ' + count + ' / ' + total;
  }));
  const failed = results.filter(r => r.status === 'rejected').length;
  if (failed) {
    $('#loadTitle').textContent = '有 ' + failed + ' 个资源加载失败';
    note.textContent = '请检查网络后重试，已加载的资源会保留。';
    retry.hidden = false;
    retry.focus();
    return;
  }
  show('menu');
}
const sheetRows = [[3,3,6,4],[4,3,4,4]];
// These zero-based frames have stray pixels one column inside the usual
// right gutter. Keep the full cell stride and the shadow on intact frames.
const extraGutter = {
  '0_0_1': [2,5], '0_0_2': [2,3,4,5],
  '0_1_0': [2,3,5], '0_1_2': [2,5], '0_1_3': [2,5],
  '0_2_2': [2],
  '1_0_1': [2,5,7,8], '1_0_2': [2,5,8],
  '1_1_0': [2,5], '1_1_1': [2,5], '1_1_2': [2,5], '1_1_3': [2,5],
  '1_2_3': [2],
  '1_3_0': [2,5], '1_3_1': [0,1,3,4], '1_3_3': [2]
};
const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
function drawSprite(target, name, rows, frame, x, y) {
  const sheet = images.get(name);
  const stride = sheet.width / 3, h = sheet.height / rows;
  const width = stride - (extraGutter[name]?.includes(frame) ? 2 : 1);
  target.drawImage(sheet, frame % 3 * stride, Math.floor(frame / 3) * h,
    width, h - 1, x, y, width, h - 1);
}
function draw() {
  const racers = game.racers.map(position);
  const playerPos = racers[role];
  const left = Math.round(clamp(playerPos.x - 400, 0, 800));
  const top = Math.round(clamp(playerPos.y - 300, 0, 600));
  ctx.drawImage(images.get('background'), -left, -top);
  for (const {x,y,dir,id,action,frame} of racers) {
    drawSprite(ctx, [id,action,dir].join('_'), sheetRows[id][action], frame,
      Math.round(x-left), Math.round(y-top));
  }
}

function start() {
  game = pursuit.create(role, tools, passage());
  lastTime = performance.now();
  finishAt = 0;
  if (music.src) music.currentTime = 0;
  show('race');
  play('pt_police_entry');
  renderText();
  draw();
  if (document.hidden) pause();
}
function pause() {
  if (screen !== 'race' || finishAt) return;
  advance(performance.now());
  if (screen === 'race') {
    $('#stats').textContent = scoreText();
    show('paused');
  }
}
function resume() {
  lastTime = performance.now();
  show('race');
}
window.addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
const accuracy = () => Math.round(100 * game.correct / (game.correct + game.errors || 1));
const speed = () => Math.round(game.correct * 60000 / Math.max(3000, game.elapsed));
// The original uses proportional glyphs with integer advances and keeps
// up to 35 characters on each side of the caret within a 70-character window.
line.font = 'bold 20px Arial, sans-serif';
line.textBaseline = 'alphabetic';
const widths = new Map();
function glyphWidth(c) {
  if (!widths.has(c)) widths.set(c, Math.round(line.measureText(c).width * .97));
  return widths.get(c);
}
function renderText() {
  const { correct, text, wrong } = game;
  const start = clamp(correct - 35, 0, Math.max(0, text.length - 70));
  const end = Math.min(start + 70,text.length);
  const chars = text.slice(start,end);
  const total = [...chars].reduce((sum,c) => sum + glyphWidth(c),0);
  const scale = Math.min(1,675/total);
  line.clearRect(0,0,687,32);
  line.save();
  line.translate(5,0);
  line.scale(scale,1);
  let pos = 0, cursor = 0;
  for (let i=start; i<end; i++) {
    line.fillStyle = i < correct ? '#0099ff' : '#000';
    line.fillText(text[i],pos,24);
    pos += glyphWidth(text[i]);
    if (i < correct) cursor = pos;
  }
  line.restore();
  line.fillStyle = wrong ? '#c3271e' : '#000';
  line.fillRect(4 + Math.round(cursor*scale),1,2,30);
  $('#line').setAttribute('aria-label', chars);
  $('#hint').textContent = wrong && text[correct] === ' ' ? '请按空格键' : '';
  $('#progress').style.transform = 'translateX(' + Math.round(680*correct/text.length) + 'px)';
  $('#progress').setAttribute('aria-valuenow',correct);
  $('#progress').setAttribute('aria-valuemax',text.length);
}
function scoreText() {
  return ['用时 ' + (game.elapsed/1000).toFixed(1) + ' 秒',
    '打对 ' + game.correct + ' / ' + game.text.length + ' 个字符',
    '速度 ' + speed() + ' 字符/分', '正确率 ' + accuracy() + '%'].join('\n');
}
const records = readJSON('records');
let recent = Array.isArray(records.recent) ? records.recent.filter(row => row && typeof row.title === 'string').slice(0,8) : [];
let bestSpeed = Number(records.bestSpeed) || 0, bestAccuracy = Number(records.bestAccuracy) || 0;
let recordsSaved = true;
function saveRecords() {
  recordsSaved = saveJSON('records',{recent,bestSpeed,bestAccuracy});
}
function recordResult(won) {
  recent.unshift({ title: title ?? '自定义文本', role, won, speed: speed(), accuracy: accuracy() });
  recent = recent.slice(0,8);
  bestSpeed = Math.max(bestSpeed,speed());
  bestAccuracy = Math.max(bestAccuracy,accuracy());
  saveRecords();
}
function showRecords() {
  const body = $('#historyPanel tbody');
  body.replaceChildren();
  for (const entry of recent) {
    const row = body.insertRow();
    for (const text of [entry.title, entry.role ? '小偷' : '警察', entry.won ? '胜' : '负', entry.speed, entry.accuracy + '%']) {
      row.insertCell().textContent = text;
    }
    row.cells[0].title = entry.title;
  }
  $('#personalBest').textContent = recent.length ?
    '最高速度 ' + bestSpeed + ' 字符/分　·　最高正确率 ' + bestAccuracy + '%' : '完成一局后，成绩会显示在这里。';
  $('#historyPanel table').hidden = $('#clearRecords').hidden = !recent.length;
  $('#historyNote').textContent = recordsSaved ? '仅在此浏览器保存个人最佳和最近 8 局成绩。' : '浏览器存储不可用，记录仅本次有效。';
  show('historyPanel');
  $('#historyPanel .back').focus();
}
$('#records').onclick = showRecords;
$('#clearRecords').onclick = () => {
  if (!confirm('清空本机的历史成绩和个人最佳记录？')) return;
  recent = [];
  bestSpeed = bestAccuracy = 0;
  saveRecords();
  showRecords();
};
function result() {
  const won = game.winner === role;
  recordResult(won);
  const scene = (won ? 'win_' : 'lost_') + role;
  $('#result').style.backgroundImage = 'url("' + imageUrl(scene) + '")';
  $('#result').classList.toggle('left', role === 1 && won);
  $('#verdict').textContent = role ? (won ? '成功脱身！' : '被抓住了') : (won ? '抓到小偷！' : '小偷逃走了');
  $('#score').textContent = scoreText();
  $('#result .panel').hidden = true;
  show('result');
  revealTimer = setTimeout(() => { $('#result .panel').hidden = false; },3000);
  play(game.winner === 0 ? 'pt_police_catch' : 'pt_thief_away');
}
function advance(now) {
  const turns = game.turns;
  pursuit.advance(game,Math.max(0,now-lastTime));
  lastTime = Math.max(now,lastTime);
  if (game.turns !== turns) {
    play('pt_thief_brake');
    play('pt_thief_turn');
  }
  if (game.winner === 0) result();
}
function type(key) {
  if (finishAt) return result();
  if (sound && music.paused) syncMusic();
  advance(performance.now());
  if (screen !== 'race') return;
  pursuit.type(game,key);
  play('type');
  renderText();
  // Keep the completed line visible, with the win locked at the last key.
  if (game.winner === 1) finishAt = performance.now()+1650;
}
document.addEventListener('keydown', event => {
  if (screen === 'loading') return;
  if (event.isComposing || event.keyCode === 229 || event.key === 'Process') {
    if (screen === 'race') $('#hint').textContent = '英文文章请切换到英文输入法';
    return;
  }
  if (screen === 'editor') {
    if (event.key === 'Escape') cancelEdit();
    return;
  }
  if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  if (event.key === 'Escape') {
    if (screen === 'race') finishAt ? result() : pause();
    else if (screen === 'result') settings();
    else if (screen === 'paused') resume();
    else show('menu');
  } else if (screen === 'race') {
    if (event.key === 'Enter' && finishAt) result();
    else if (/^[\x20-\x7e]$/.test(event.key)) {
      event.preventDefault();
      type(event.key);
    }
  } else if (event.key === 'Enter' && document.activeElement === document.body) {
    if (screen === 'menu') settings();
    else if (screen === 'paused') resume();
    else if (screen === 'result' || screen === 'settings') start();
  }
});
function tick(now) {
  if (screen !== 'race') return;
  if (!finishAt) advance(now);
  else if (now>=finishAt) result();
  if (screen === 'race') {
    draw();
    frameId = requestAnimationFrame(tick);
  }
}
if (dependenciesReady) {
  describe();
  preload();
} else {
  $('#loadTitle').textContent = '游戏文件加载失败';
  $('#loadProgress').hidden = true;
}
