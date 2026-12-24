/* eslint-env browser, node */
const {test, expect} = require('@playwright/test');
const openPlayer = require('./open-player');
const {version: packageVersion} = require('../package.json');

// Long enough for a fullscreen request to have been made and answered.
const settle = (page) => page.waitForTimeout(500);

const landscapes = new WeakSet();

const rotate = async (page, {resize = true} = {}) => {
  const {name} = test.info().project;
  const {width, height} = test.info().project.use.viewport;
  const landscape = !landscapes.has(page);
  const size = landscape ? {width: height, height: width} : {width, height};

  landscapes[landscape ? 'add' : 'delete'](page);

  if (name === 'android-chrome') {
    // Playwright cannot resize Chromium while it is fullscreen, but its emulated
    // device can be turned, with the event that a real device has.
    const session = await page.context().newCDPSession(page);

    await session.send('Emulation.setDeviceMetricsOverride', {
      ...size,
      mobile: true,
      deviceScaleFactor: 1,
      screenOrientation: landscape ?
        {type: 'landscapePrimary', angle: 90} :
        {type: 'portraitPrimary', angle: 0}
    });
  } else {
    if (resize) {
      await page.setViewportSize(size);
    }

    if (name !== 'iphone') {
      await page.emulateMedia({colorScheme: landscape ? 'dark' : 'light'});
    }
  }

  // Let the page respond before the test looks at it, which counts as a tap.
  await settle(page);
};

const isFullscreen = (page, index = 0) =>
  page.evaluate((i) => window.players[i].isFullscreen(), index);

const expectFullscreen = (page, expected, index = 0) =>
  expect.poll(() => isFullscreen(page, index)).toBe(expected);

// Compares with the window, since fullscreen can be larger than the viewport.
const expectToFillWindow = (page) => expect.poll(() => page.evaluate(() => {
  const box = window.players[0].box().getBoundingClientRect();

  return [box.left, box.top, box.width - window.innerWidth, box.height - window.innerHeight].map(Math.round);
})).toEqual([0, 0, 0, 0]);

const tapFullscreen = async (page, version) => {
  if (version === 10) {
    await page.evaluate(() => {
      window.players[0].player.store.requestControlsLock();
    });
    await page.locator('media-fullscreen-button').first().click();
  } else {
    await page.evaluate(() => window.players[0].player.userActive(true));
    await page.locator('.vjs-fullscreen-control').first().click();
  }
};

for (const version of [5, 6, 7, 8, 10]) {
  test.describe(`Video.js ${version}`, () => {
    let result;

    const open = async (page, options, {tap = true} = {}) => {
      result = await openPlayer(page, test.info().project.name, version, options);

      // Chromium only takes a rotation for a reason to go fullscreen if the
      // device really turned. A tap elsewhere on the page stands in for that.
      if (tap && test.info().project.name === 'android-chrome') {
        await page.touchscreen.tap(350, 800);
      }
    };

    test.afterEach(() => {
      // Video.js 5 and 6 themselves leave refused requests and their own
      // listeners on a disposed player unhandled.
      const errors = version > 6 ? result.errors : result.errors.filter(({message, stack}) =>
        !(/request denied|not granted|user gesture|transient activation/i).test(message) &&
        (/landscape-fullscreen/).test(stack));

      expect(errors).toEqual([]);
    });

    test('enters fullscreen on rotating to landscape and leaves it on rotating back', async ({page}) => {
      await open(page);
      await rotate(page);
      await expectFullscreen(page, true);
      await expectToFillWindow(page);

      await rotate(page);
      await expectFullscreen(page, false);
      await expect.poll(() => page.evaluate(() => window.players[0].box().getBoundingClientRect().width)).toBe(300);
      expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe('');

      await rotate(page);
      await expectFullscreen(page, true);
    });

    test('leaves fullscreen with the button after rotating', async ({page}) => {
      await open(page);
      await rotate(page);
      await expectFullscreen(page, true);
      await tapFullscreen(page, version);
      await expectFullscreen(page, false);
      await settle(page);

      await tapFullscreen(page, version);
      await expectFullscreen(page, true);
      await expectToFillWindow(page);
    });

    test('uses the native fullscreen where a rotation may start it, and else the whole window', async ({page}, {project}) => {
      await open(page);
      await rotate(page);
      await expectFullscreen(page, true);
      expect(await page.evaluate(() => Boolean(document.fullscreenElement)))
        .toBe(project.name === 'android-chrome');
    });

    test('fills the window if the browser refuses fullscreen', async ({page}) => {
      await open(page, {}, {tap: false});
      await rotate(page);
      await expectFullscreen(page, true);
      await expectToFillWindow(page);
      await tapFullscreen(page, version);
      await expectFullscreen(page, false);
    });

    test('lies over the rest of the page', async ({page}) => {
      await open(page, {html: `
        <div id="header" style="position: fixed; top: 0; width: 100%; height: 56px; z-index: 1030"></div>`});

      const isHeaderOnTop = () => page.evaluate(() => document.elementFromPoint(100, 20).id === 'header');

      await rotate(page);
      await expectFullscreen(page, true);
      expect(await isHeaderOnTop()).toBe(false);

      await rotate(page);
      await expectFullscreen(page, false);
      await expect.poll(isHeaderOnTop).toBe(true);
    });

    if (version < 8) {
      test('works in browsers without Object.assign', async ({page}) => {
        await open(page, {html: '<script>delete Object.assign;</script>'});
        await rotate(page);
        await expectFullscreen(page, true);
      });
    }

    test('stays as it is while paused', async ({page}) => {
      await open(page, {play: []});
      await rotate(page);
      expect(await isFullscreen(page)).toBe(false);
    });

    test('follows the enterOnRotate and exitOnRotate options', async ({page}) => {
      await open(page, {options: {fullscreen: {enterOnRotate: false, exitOnRotate: false}}});
      await rotate(page);
      expect(await isFullscreen(page)).toBe(false);

      await rotate(page);
      await tapFullscreen(page, version);
      await expectFullscreen(page, true);
      await rotate(page, {resize: false});
      await rotate(page, {resize: false});
      expect(await isFullscreen(page)).toBe(true);
    });

    test('works for each of several players', async ({page}) => {
      await open(page, {count: 2, play: [0]});
      await rotate(page);
      await expectFullscreen(page, true, 0);
      expect(await isFullscreen(page, 1)).toBe(false);
    });

    test('shows fullscreen in landscape when it is entered in portrait', async ({page}, {project}) => {
      await open(page);
      await tapFullscreen(page, version);
      await expectFullscreen(page, true);
      await settle(page);
      expect(await page.evaluate(() => window.locks))
        .toEqual(project.name.startsWith('android') ? ['landscape'] : []);
    });

    test('does not turn the screen when alwaysInLandscapeMode is off', async ({page}) => {
      await open(page, {options: {fullscreen: {alwaysInLandscapeMode: false}}});
      await tapFullscreen(page, version);
      await expectFullscreen(page, true);
      await settle(page);
      expect(await page.evaluate(() => window.locks)).toEqual([]);
    });

    test('cleans up when the player is removed', async ({page}) => {
      await open(page);
      await rotate(page);
      await expectFullscreen(page, true);
      await page.evaluate(() => window.players[0].remove());
      await expect.poll(() => page.evaluate(() => document.documentElement.style.overflow)).toBe('');
      await rotate(page);
      await rotate(page);
    });

    test('reports its use once', async ({page}) => {
      await open(page);
      expect(result.tracked).toEqual([
        `https://cdn.jsdelivr.net/npm/videojs-landscape-fullscreen@${packageVersion}/src/plugin.min.js`
      ]);
    });
  });
}
