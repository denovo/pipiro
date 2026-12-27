// Run alongside npm run dev with Playwright installed outside the game:
// BASE_URL=http://localhost:5173 PLAYWRIGHT=/path/to/playwright/index.mjs node src/zen/browser.mjs
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const { chromium, webkit, devices } = await import(process.env.PLAYWRIGHT || 'playwright');
const base = process.env.BASE_URL || 'http://localhost:5173';
const output = process.env.SCREENSHOTS;
if (output) await mkdir(output, { recursive: true });

async function exercise(engine, device, width, height) {
  const browser = await engine.launch(engine === webkit ? { executablePath: process.env.WEBKIT } : {});
  const errors = [];
  try {
    const page = await browser.newPage({
      ...devices[device], viewport: { width, height }, reducedMotion: 'reduce', deviceScaleFactor: 2,
    });
    page.setDefaultTimeout(5000);
    page.on('pageerror', error => errors.push(error));
    await page.addInitScript(() => {
      localStorage.setItem('pipiro-sound', 'off');
      localStorage.setItem('pipiro-music', 'off');
      localStorage.setItem('pipiro-ambient-motion', 'off');
    });
    const text = id => page.locator(`#${id}`).textContent();
    const wait = value => page.getByText(value, { exact: true }).first().waitFor();
    const click = selector => page.locator(selector).click();
    const ready = () => page.waitForSelector('#flip:not(:disabled)');
    const boardRect = () => page.locator('#board').boundingBox();
    const key = async name => {
      await page.keyboard.press(name);
      await ready();
    };
    const capture = async name => {
      if (output && engine === webkit && (name === 'compact' ? width === 320 : width === 390)) {
        await page.screenshot({ path: `${output}/${name}.png` });
      }
    };
    async function layout() {
      const clipped = await page.evaluate(() => {
        const problems = [];
        const root = document.documentElement;
        if (root.scrollWidth > innerWidth || root.scrollHeight > innerHeight || scrollX || scrollY) problems.push('page');
        for (const item of document.querySelectorAll('button,select,#play-status,#zen-count,#board')) {
          const { left, right, top, bottom, width } = item.getBoundingClientRect();
          if (width && (left < -1 || right > innerWidth + 1 || top < -1 || bottom > innerHeight + 1)) {
            problems.push([item.id || item.innerText, left, right, top, bottom]);
          }
        }
        return problems;
      });
      assert.deepEqual(clipped, [], `${device} ${width}: ${JSON.stringify(clipped)}`);
    }
    await page.goto(base);
    await wait('Practice · 1/5');
    await layout();
    await capture('first');
    assert.equal(await page.locator('.zen-move').count(), 4);
    const target = page.locator('[data-cell="25"] .board-cell');
    const start = await text('board-state');
    for (const control of [target, page.locator('[data-direction=right]')]) {
      await control.hover();
      await page.mouse.down();
      await page.waitForFunction(() => document.querySelector('#face-status').textContent.startsWith('Roll right:'));
      await page.mouse.up();
      assert.equal(await text('board-state'), start);
      assert.equal(await page.evaluate(() => Boolean(document.fullscreenElement)), false);
    }
    if (device) await target.tap();
    else await target.click();
    await wait('Practice · 2/5');
    await page.reload();
    await wait('Practice · 2/5');
    const practiceRect = await boardRect();
    await key('ArrowLeft');
    await wait('Try from the glowing square');
    assert.deepEqual(await boardRect(), practiceRect, 'Practice actions must not move the board');
    await key('ArrowDown');
    await key('ArrowRight');
    await wait('Put Gold on top. Try from the glowing square');
    await layout();
    await capture('recovery');
    await click('#reset-step');
    await wait('Bring the star to the top.');
    await key('s');
    await key('a');
    await key('ArrowDown');
    await key('d');
    await wait('Iris is underneath. Tap the cube to flip it up.');
    await layout();
    await page.keyboard.press('f');
    await wait('Ready for Zen · Match 10 to change worlds');
    assert.deepEqual(await boardRect(), practiceRect, 'Practice completion must not move the board');
    assert.equal(await page.evaluate(() => localStorage.getItem('pipiro-collection-v1')), null);
    await click('#play-zen');
    await wait('Sunset · 0/10 matches');
    await wait('Gold underneath + striped Iris = Moonstone');
    assert.equal(await text('flip-count'), '3/3');
    assert.equal(await text('board-state'), start);
    await layout();
    for (const direction of ['a', 'w', 'w', 'd']) await key(direction);
    await wait('Gold underneath + striped Iris = Moonstone');
    await capture('stripe');
    await key('w');
    assert.match(await text('board-state'), /Row 1/);
    await layout();
    await click('#new-board');
    await click('#open-settings');
    assert.equal(await page.locator('.zen-move').count(), 0);
    await page.selectOption('#zen-hints', 'scoring');
    await click('#settings .close-dialog');
    assert.equal(await page.locator('.zen-move').count(), 2);
    const zenRect = await boardRect();
    await key('ArrowRight');
    assert.equal(await text('score'), '0100');
    assert.deepEqual(await boardRect(), zenRect, 'Starting Flow must not resize the board');
    await layout();
    await capture('compact');
    await page.addStyleTag({ content: 'html { font-size: 200%; }' }).then(async style => {
      assert.ok(await page.evaluate(() => {
        const controls = document.querySelector('.game-controls').getBoundingClientRect();
        const arena = document.querySelector('.arena').getBoundingClientRect();
        const hud = document.querySelector('.game-hud').getBoundingClientRect();
        return document.documentElement.scrollWidth === innerWidth && controls.top >= hud.bottom - 1 &&
          (controls.left >= arena.right - 1 || controls.top >= arena.bottom - 1);
      }), `200% text at ${width}`);
      await style.evaluate(el => el.remove());
    });
    await key('ArrowLeft');
    await key('ArrowUp');
    assert.equal(await text('score'), '0550');
    assert.deepEqual(await boardRect(), zenRect, 'Combo feedback must not resize the board');
    assert.match(await text('play-status'), /\+450/);
    assert.equal(await text('zen-count'), 'Sunset · 1/10 matches');
    const snapshot = () => page.evaluate(() => [
      ...['score', 'board-state', 'flip-count', 'combo-meter', 'zen-count'].map(id => document.getElementById(id).innerText),
      localStorage.getItem('pipiro-collection-v1'),
      ...Array.from(document.querySelectorAll('#board [data-cell]'), el => JSON.stringify(el.__data__)),
      ...Array.from(document.querySelectorAll('[data-direction]'), el => el.title),
    ]);
    const prior = await snapshot();
    await click('#open-help');
    await click('#practice-replay');
    await key('f');
    await click('#skip-practice');
    assert.deepEqual(await snapshot(), prior);
    await click('#open-settings');
    await page.selectOption('#zen-hints', 'off');
    await click('#settings .close-dialog');
    await page.reload();
    await wait('Sunset · 0/10 matches');
    assert.equal(await page.locator('.zen-move').count(), 0);
    assert.equal(await page.locator('.board-cell[data-reward]').count(), 2);
    for (const mode of ['Rush', 'Puzzle']) {
      await page.selectOption('#solo-mode', mode);
      assert.ok(await page.locator('#zen-goal').isHidden());
      assert.ok(await page.locator('#practice-help').isHidden());
    }
    await click('#open-help');
    await click('#tour-restart');
    await wait('One swipe, one roll');
    await click('#tour-skip');
    await page.goto(`${base}/?room=ABC234`);
    await page.waitForSelector('#lobby[open]');
    assert.ok(await page.locator('#zen-goal').isHidden());
    assert.deepEqual(errors, []);
    console.log('PASS', engine.name(), device || 'keyboard', width, height);
  } finally {
    await browser.close();
  }
}

async function interruptions() {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ ...devices['Pixel 5'] });
    const errors = [];
    page.on('pageerror', error => errors.push(error));
    page.setDefaultTimeout(5000);
    await page.addInitScript(() => {
      if (location.search === '?blocked') {
        Object.defineProperty(window, 'localStorage', { get() { throw new Error('Storage unavailable'); } });
      } else {
        localStorage.setItem('pipiro-sound', 'off');
        localStorage.setItem('pipiro-music', 'off');
      }
    });
    await page.goto(base);
    await page.click('#splash button');
    await page.waitForSelector('.teaching');
    const tile = await page.locator('[data-cell="25"] .board-cell').boundingBox();
    await page.mouse.move(tile.x, tile.y);
    await page.mouse.down();
    await page.mouse.move(tile.x + 55, tile.y + 14, { steps: 3 });
    await page.mouse.up();
    await page.getByText('Practice · 2/5').waitFor();
    assert.match(await page.innerText('#board-state'), /Row 4, column 5/);
    await page.click('#open-settings');
    await page.uncheck('#zen-pad');
    await page.click('#settings .close-dialog');
    assert.ok(await page.locator('.direction-pad').isHidden());
    await page.click('#open-settings');
    await page.check('#zen-pad');
    await page.click('#settings .close-dialog');
    assert.ok(await page.locator('.direction-pad').isVisible());
    await page.keyboard.press('f');
    await page.click('#new-board');
    await page.click('#new-board');
    await page.getByText('Sunset · 0/10 matches').waitFor();
    await page.keyboard.press('f');
    await page.click('#open-help');
    assert.ok(await page.locator('#practice-replay').isDisabled());
    await page.waitForSelector('#practice-replay:enabled');
    await page.click('#practice-replay');
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('f');
      await page.waitForSelector('#reset-step:enabled');
    }
    assert.equal(await page.innerText('#flip-count'), '0/3');
    await page.click('#reset-step');
    assert.equal(await page.innerText('#flip-count'), '3/3');
    await page.selectOption('#solo-mode', 'Rush');
    await page.selectOption('#solo-mode', 'Zen');
    assert.equal(await page.innerText('#flip-count'), '2/3');
    await page.goto(`${base}/?zen=off`);
    await page.click('#splash button');
    assert.ok(await page.locator('#zen-goal').isHidden());
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (let step = 0; step < 5; step++) {
      await page.evaluate(i => {
        localStorage.removeItem('pipiro-zen-intro-v1');
        localStorage.setItem('pipiro-zen-step-v1', String(i));
      }, step);
      await page.goto(base);
      await page.getByText(`Practice · ${step + 1}/5`).waitFor();
      if (step === 1) {
        await page.click('#open-help');
        await page.waitForTimeout(4100);
        assert.equal(await page.textContent('#play-status'), 'Bring the star to the top.');
        await page.click('#help .close-dialog');
        await page.getByText('Roll down to put Gold on top.').waitFor();
      }
      await page.click('#skip-practice');
      await page.getByText('Sunset · 0/10 matches').waitFor();
      assert.equal(await page.evaluate(() => localStorage.getItem('pipiro-zen-intro-v1')), 'skipped');
    }
    await page.goto(`${base}/?blocked`);
    await page.click('#skip-practice');
    await page.getByText('Sunset · 0/10 matches').waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS splash, swipe, restart, replay guard, charge recovery, mode switch, rollback and blocked storage');
  } finally {
    await browser.close();
  }
}

await interruptions();
for (const [engine, device] of [[webkit, 'iPhone 13'], [chromium, 'Pixel 5']]) {
  for (const [width, height] of [[320, 568], [390, 844], [844, 390]]) await exercise(engine, device, width, height);
}
await exercise(chromium, null, 1280, 800);
