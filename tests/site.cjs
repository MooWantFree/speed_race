// Optional browser checks. Run after building dist with Playwright available to Node.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { gzipSync } = require('node:zlib');
const { chromium } = require('playwright');

const site = path.resolve(__dirname, '../dist');
const requests = [], errors = [];
const standalone = path.join(site, 'index.html');
const compressed = gzipSync(fs.readFileSync(standalone));
const server = http.createServer((req, res) => {
  requests.push(req.url);
  if (req.url !== '/play/') {
    errors.push(req.url);
    return res.writeHead(404).end();
  }
  res.setHeader('Content-Type','text/html; charset=utf-8');
  res.setHeader('Cache-Control','no-cache');
  res.setHeader('Content-Encoding','gzip');
  res.end(compressed);
});

// Compare the rendered cells against the original pixels. Only the police
// idle shadow in 0_0_0 legitimately reaches the penultimate column.
function checkSprites() {
  const frames = [[9,8,17,11],[11,8,8,8]];
  const canvas = document.createElement('canvas');
  const target = canvas.getContext('2d', { willReadFrequently: true });
  let checked = 0;
  for (const name of imageNames.filter(n => /^[01]_[0-3]_[0-3]$/.test(n))) {
    const [id, action] = name.split('_').map(Number);
    const sheet = images.get(name);
    const rows = sheetRows[id][action];
    const w = canvas.width = sheet.width / 3;
    const h = canvas.height = sheet.height / rows;
    for (let i = 0; i < frames[id][action]; i++) {
      target.clearRect(0, 0, w, h);
      target.drawImage(sheet, -(i % 3) * w, -Math.floor(i / 3) * h);
      const source = target.getImageData(0, 0, w, h).data;
      target.clearRect(0, 0, w, h);
      drawSprite(target, name, rows, i, 0, 0);
      const actual = target.getImageData(0, 0, w, h).data;
      const width = w - (name === '0_0_0' ? 1 : 2);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const offset = (y * w + x) * 4;
          for (let c = offset; c < offset + 4; c++) {
            const expected = x < width && y < h - 1 ? source[c] : 0;
            if (actual[c] !== expected) throw new Error(`${name} frame ${i}, pixel ${x},${y}`);
          }
        }
      }
      checked++;
    }
  }
  return checked;
}

async function run() {
  const browser = await chromium.launch({channel: process.argv[2] || 'chrome', headless: true});
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const url = 'http://127.0.0.1:' + server.address().port + '/play/';
    async function open(target) {
      const page = await browser.newPage({viewport:{width:800,height:600}});
      page.setDefaultTimeout(10000);
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', msg => {
        if (msg.type() === 'error') errors.push(msg.text().slice(0,150));
      });
      page.on('request', request => {
        if (request.url() !== target && !request.url().startsWith('data:')) {
          errors.push(request.url().slice(0,100));
        }
      });
      if (target.startsWith('file:')) await page.context().setOffline(true);
      await page.goto(target);
      await page.waitForSelector('#menu');
      return page;
    }

    assert.deepEqual(fs.readdirSync(site),['index.html']);
    const p = await open(url);
    console.log('Menu:',requests.length,'requests,',compressed.length,'gzip bytes');
    assert.ok(compressed.length < 6000000);
    assert.deepEqual(requests,['/play/']);
    assert.equal(await p.evaluate(() => images.size),50);
    assert.equal(await p.evaluate(checkSprites),320);
    console.log('PASS: 320 sprite frames, including shadows and transparent edges');
    const github = p.locator('.utilities > a:first-child');
    assert.equal(await github.getAttribute('href'), 'https://github.com/MooWantFree/speed_race');
    assert.equal(await github.getAttribute('target'), '_blank');
    assert.ok(await github.locator('svg').isVisible());
    assert.ok(await p.evaluate(() => document.querySelector('.utilities').getBoundingClientRect().right <
      document.querySelector('#keyboardTip').getBoundingClientRect().left));
    assert.ok(await p.evaluate(() => getComputedStyle(document.querySelector('#menu')).backgroundImage.includes('data:image/')));
    await p.context().setOffline(true);
    await p.click('#menu .audio');
    await p.click('#menu .fullscreen');
    await p.waitForFunction(() => document.fullscreenElement !== null);
    await p.click('#menu .fullscreen');
    await p.waitForFunction(() => document.fullscreenElement === null);
    await p.click('#single');
    await p.click('#roles button:last-child');
    await p.click('#tools > div:nth-child(2) button:first-child');
    await p.selectOption('#scope','full');
    await p.click('#custom');
    await p.fill('#draft','abc中文，😄\nDEF\t123!?');
    assert.equal(await p.inputValue('#draft'),'abc\nDEF 123!?');
    await p.click('#saveEdit');
    await p.click('#start');
    await p.waitForSelector('#race');
    await p.keyboard.type('abc');
    await p.keyboard.press('Escape');
    await p.click('#resume');
    await p.keyboard.type(' DEF 123!?');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#result');
    assert.equal(await p.evaluate(() => game.winner),1);
    assert.deepEqual(requests,['/play/']);
    await p.context().setOffline(false);
    await p.reload();
    await p.click('#records');
    assert.equal(await p.locator('tbody tr').count(),1);
    await p.click('#historyPanel .back');
    await p.context().setOffline(true);
    await p.click('#single');
    await p.waitForSelector('#settings');
    assert.deepEqual(await p.evaluate(() => [role,...tools,sound,title,document.querySelector('#scope').value,passage()]),
      [1,1,1,false,null,'full','abc DEF 123!?']);
    await p.click('#start');
    await p.waitForSelector('#race');
    await p.keyboard.press('Escape');
    await p.click('#paused .audio');
    await p.click('#resume');
    await p.waitForFunction(() => music.currentTime > 0);
    await p.close();

    assert.deepEqual(requests,['/play/', '/play/']);
    const file = await open(require('node:url').pathToFileURL(standalone).href);
    await file.click('#single');
    await file.click('#start');
    await file.waitForSelector('#race');
    await file.waitForFunction(() => music.currentTime > 0);
    assert.ok(await file.evaluate(() => !game.elapsed && !game.correct &&
      imageNames.every(n => images.get(n).naturalWidth > 0)));
    await file.close();
    assert.deepEqual(errors,[]);
    console.log('PASS: single HTTP request, offline file, fullscreen, typing, settings, history, audio');
  } finally {
    await browser.close();
    server.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
