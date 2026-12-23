/* eslint-env browser, node */
const {test, expect} = require('@playwright/test');
const openPlayer = require('./open-player');

for (const version of [5, 6, 7, 8, 10]) {
  test(`leaves Video.js ${version} alone in desktop browsers`, async ({page}) => {
    const {errors} = await openPlayer(page, 'desktop', version);

    await page.setViewportSize({width: 600, height: 900});
    await page.setViewportSize({width: 900, height: 600});
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.players[0].isFullscreen())).toBe(false);
    expect(errors).toEqual([]);
  });
}
