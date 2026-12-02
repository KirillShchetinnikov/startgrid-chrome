import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { bootstrap } from './bootstrap';

describe('snow behind translucent tiles', () => {
  let browser, page;

  async function readBrightness(points) {
    const screenshot = await page.screenshot({ encoding: 'base64' });
    return page.evaluate(async({ screenshot, points }) => {
      const png = Uint8Array.from(atob(screenshot), character => character.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([png], { type: 'image/png' }));
      const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
      context.drawImage(bitmap, 0, 0);
      return points.map(([x, y]) => context.getImageData(x, y, 1, 1).data[0]);
    }, { screenshot, points });
  }

  async function setTileOpacity(value, background) {
    await page.$eval('#quick_dial_background_opacity', (control, value) => {
      control.value = value;
      control.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
    await page.waitForFunction(background => (
      getComputedStyle(document.querySelector('.bookmark')).backgroundColor === background
    ), {}, background);
  }

  beforeAll(async() => {
    const setup = await bootstrap();
    ({ browser, extPage: page } = setup);
    await page.waitForSelector('#add');
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    await setup.worker.evaluate(async() => {
      const folder = await chrome.bookmarks.create({ parentId: '1', title: 'Snow tiles' });
      await chrome.bookmarks.create({ parentId: folder.id, title: 'Test tile', url: 'https://example.com' });
      const { settings } = await chrome.storage.local.get('settings');
      await chrome.storage.local.set({ settings: {
        ...settings, enable_sync: false, default_folder_id: folder.id, performance_mode: 'full',
        snow_mode: 'always', snow_behind_interface: true, page_cascade_enabled: false,
        dial_background_color: '#000000', dial_background_opacity: 50, dial_background_blur: false, dial_shadow: 0
      } });
    });
    await page.reload();
    await page.waitForSelector('body.page-ready.snow-behind-interface .bookmark');
    await page.waitForFunction(() => window.snowInstance?.image);
  });

  afterAll(async() => { await browser?.close(); });

  it('shows snow through a tile according to its opacity and keeps the foreground mode visible', async() => {
    const points = await page.evaluate(() => {
      const tile = document.querySelector('.bookmark');
      const snow = window.snowInstance;
      const size = 24;
      const image = new OffscreenCanvas(size, size);
      const context = image.getContext('2d');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, size, size);
      snow.image = image;
      document.body.style.background = '#000';
      tile.style.animation = 'none';
      tile.style.transition = 'none';
      tile.style.transform = 'none';
      for (const child of tile.children) child.style.visibility = 'hidden';

      const rect = tile.getBoundingClientRect();
      const center = [Math.floor(rect.left + rect.width / 2), Math.floor(rect.top + rect.height / 2)];
      const gap = [Math.floor(rect.left) - 16, center[1]];
      const points = [center, gap];
      cancelAnimationFrame(snow.raf);
      snow.rotate = 0;
      snow.flakes = points.map(([x, y]) => ({ x: x - size / 2, y: y - size / 2, s: size, d: 0 }));
      snow.options.total = points.length;
      snow.draw();
      cancelAnimationFrame(snow.raf);
      return points;
    });

    const [translucent, gap] = await readBrightness(points);
    expect(translucent).toBeGreaterThanOrEqual(126);
    expect(translucent).toBeLessThanOrEqual(129);
    expect(gap).toBe(255);

    await setTileOpacity('0', 'rgba(0, 0, 0, 0)');
    expect(await readBrightness(points)).toEqual([255, 255]);

    await setTileOpacity('50', 'rgba(0, 0, 0, 0.5)');
    await page.$eval('#quick_dial_background_blur', control => {
      control.checked = true;
      control.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.bookmark')).backdropFilter !== 'none');
    const [blurred] = await readBrightness(points);
    expect(blurred).toBeGreaterThan(0);
    expect(blurred).toBeLessThanOrEqual(translucent);

    await setTileOpacity('100', 'rgb(0, 0, 0)');
    expect(await readBrightness(points)).toEqual([0, 255]);

    await page.evaluate(async() => {
      const { settings } = await chrome.storage.local.get('settings');
      await chrome.storage.local.set({ settings: { ...settings, snow_behind_interface: false } });
    });
    await page.waitForFunction(() => !document.body.classList.contains('snow-behind-interface'));
    expect(await readBrightness(points)).toEqual([255, 255]);
  });
});
