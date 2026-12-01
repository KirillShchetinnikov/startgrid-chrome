import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { bootstrap } from './bootstrap';

describe('snow behind translucent tiles', () => {
  let browser, page;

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
        dial_background_opacity: 25, dial_background_blur: true, dial_radius: 24
      } });
    });
    await page.reload();
    await page.waitForSelector('body.page-ready.snow-behind-interface .bookmark');
    await page.waitForFunction(() => window.snowInstance?.image);
  });

  afterAll(async() => { await browser?.close(); });

  it('clears snow on the tile surface and leaves flakes at its rounded corner and in the gap', async() => {
    const result = await page.evaluate(async() => {
      const tile = document.querySelector('.bookmark');
      const snow = window.snowInstance;
      const image = document.createElement('canvas');
      image.width = image.height = 8;
      image.getContext('2d').fillRect(0, 0, 8, 8);
      snow.image = image;
      tile.style.animation = 'none';
      tile.style.transition = 'none';
      tile.style.transform = 'none';
      const { backgroundColor, backdropFilter } = getComputedStyle(tile);

      function drawAt(points) {
        cancelAnimationFrame(snow.raf);
        snow.rotate = 0;
        snow.flakes = points.map(([x, y]) => ({ x: x - 4, y: y - 4, s: 8, d: 0 }));
        snow.options.total = points.length;
        snow.draw();
        cancelAnimationFrame(snow.raf);
        return points.map(([x, y]) => snow.context.getImageData(x, y, 1, 1).data[3]);
      }

      const rect = tile.getBoundingClientRect();
      const center = [Math.floor(rect.left + rect.width / 2), Math.floor(rect.top + rect.height / 2)];
      const corner = [Math.ceil(rect.left) + 2, Math.ceil(rect.top) + 2];
      const gap = [Math.floor(rect.left) - 8, center[1]];
      const inside = drawAt([center, corner, gap]);

      tile.dataset.titlePosition = 'outside';
      const surface = tile.querySelector('.bookmark__img').getBoundingClientRect();
      const caption = tile.querySelector('.bookmark__caption').getBoundingClientRect();
      const imageCenter = [center[0], Math.floor(surface.top + surface.height / 2)];
      const captionCenter = [center[0], Math.floor(caption.top + caption.height / 2)];
      const outside = drawAt([imageCenter, captionCenter]);

      const { settings } = await chrome.storage.local.get('settings');
      await chrome.storage.local.set({ settings: { ...settings, snow_behind_interface: false } });
      return { backgroundColor, backdropFilter, inside, outside };
    });

    expect(result).toEqual({
      backgroundColor: expect.stringMatching(/^rgba\(.+, 0\.25\)$/),
      backdropFilter: 'blur(10px)',
      inside: [0, 255, 255],
      outside: [0, 255]
    });
    await page.waitForFunction(() => !document.body.classList.contains('snow-behind-interface'));
    const foreground = await page.evaluate(() => {
      const snow = window.snowInstance;
      const rect = document.querySelector('.bookmark__img').getBoundingClientRect();
      const x = Math.floor(rect.left + rect.width / 2);
      const y = Math.floor(rect.top + rect.height / 2);
      snow.flakes = [{ x: x - 4, y: y - 4, s: 8, d: 0 }];
      snow.options.total = 1;
      snow.rotate = 0;
      snow.draw();
      cancelAnimationFrame(snow.raf);
      return snow.context.getImageData(x, y, 1, 1).data[3];
    });
    expect(foreground).toBe(255);
  });
});
