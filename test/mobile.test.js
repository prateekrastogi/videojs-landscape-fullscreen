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
// The plugin leaves `getClientRects()` alone, so it tells what is on the screen.
const expectToFillWindow = (page) => expect.poll(() => page.evaluate(() => {
  const [box] = window.players[0].box().getClientRects();

  return [box.left, box.top, box.width - window.innerWidth, box.height - window.innerHeight].map(Math.round);
})).toEqual([0, 0, 0, 0]);

// Safari on iPad has a button of its own where the player would have its controls.
const isClockwise = () => test.info().project.name !== 'ipad';

// Whether the player is upright for someone who holds the device in landscape.
const expectTurned = (page, expected) => expect.poll(() => page.evaluate((transform) => {
  const box = window.players[0].box();

  return window.innerHeight > window.innerWidth && box.offsetWidth === window.innerHeight &&
    box.offsetHeight === window.innerWidth && window.getComputedStyle(box).transform === transform;
}, isClockwise() ? 'matrix(0, 1, -1, 0, 0, 0)' : 'matrix(0, -1, 1, 0, 0, 0)')).toBe(expected);

const isPageFullscreen = (page) => page.evaluate(() => document.fullscreenElement === document.documentElement);

const showControls = (page, version) => page.evaluate((v) => {
  const {player} = window.players[0];

  if (v === 10) {
    player.store.requestControlsLock();
  } else {
    player.userActive(true);
  }
}, version);

// Where something is on the screen, as a point between its corners.
const pointOn = (page, selector, x, y) => page.locator(selector).first().evaluate((element, [fromLeft, fromTop]) => {
  const [box] = element.getClientRects();

  return [box.left + box.width * fromLeft, box.top + box.height * fromTop];
}, [x, y]);

const touch = (page, [x, y]) => test.info().project.use.hasTouch ?
  page.touchscreen.tap(x, y) :
  page.mouse.click(x, y);

const tapFullscreen = async (page, version) => {
  await showControls(page, version);
  await page.locator(version === 10 ? 'media-fullscreen-button' : '.vjs-fullscreen-control').first().click();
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

    test.beforeEach(() => {
      result = {errors: []};
    });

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
      const canTurnScreen = project.name.startsWith('android');

      await open(page);
      await tapFullscreen(page, version);
      await expectFullscreen(page, true);
      await expectToFillWindow(page);
      await expectTurned(page, !canTurnScreen);
      await expect.poll(() => page.evaluate(() => window.locks)).toEqual(canTurnScreen ? ['landscape'] : []);
      await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(project.name !== 'iphone');

      await tapFullscreen(page, version);
      await expectFullscreen(page, false);
      await expectTurned(page, false);
      await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
      await expect.poll(() => page.evaluate(() => window.players[0].box().getBoundingClientRect().width)).toBe(300);
    });

    test('turns the player where the screen does not follow the lock', async ({page}, {project}) => {
      test.skip(project.name !== 'android-chrome');
      await open(page, {html: '<script>screen.orientation.lock = () => new Promise(() => {});</script>'});
      await tapFullscreen(page, version);
      await expectFullscreen(page, true);
      await expectTurned(page, true);
      await expectFullscreen(page, true);
    });

    test('turns the player where the browser fails to turn the screen', async ({page}, {project}) => {
      test.skip(!project.name.startsWith('android'));
      await open(page, {html: `<script>
        screen.orientation.lock = () => Promise.reject(new DOMException('', 'NotSupportedError'));
      </script>`});
      await tapFullscreen(page, version);
      await settle(page);
      await expectFullscreen(page, true);
      await expectToFillWindow(page);

      // The desktop build that stands for Firefox grows to the size of a desktop
      // screen in fullscreen, where nothing needs to be turned.
      if (await page.evaluate(() => window.innerHeight > window.innerWidth)) {
        await expectTurned(page, true);
      }

      await page.mouse.click(300, 100);
      await expect.poll(() => isPageFullscreen(page)).toBe(true);
      await expectFullscreen(page, true);

      await tapFullscreen(page, version);
      await expectFullscreen(page, false);
      await settle(page);

      // Now that this is known, the browser's own fullscreen is an option again.
      await tapFullscreen(page, version);
      await expect.poll(() => isPageFullscreen(page)).toBe(true);
      await expectFullscreen(page, true);
      await expectToFillWindow(page);
    });

    test('fills the window in an app without fullscreen', async ({page}, {project}) => {
      test.skip(!project.name.startsWith('android'));
      await open(page, {html: `<script>
        Object.defineProperty(document, 'fullscreenEnabled', {value: false});
        Element.prototype.requestFullscreen = () => {
          setTimeout(() => document.dispatchEvent(new Event('fullscreenerror')));

          return Promise.reject(new TypeError('fullscreen request denied'));
        };
      </script>`});
      await rotate(page);
      await expectFullscreen(page, true);
      await expectToFillWindow(page);
      await rotate(page);
      await expectFullscreen(page, false);
    });

    test('lets the page scroll behind it, which hides the toolbars on iPhone', async ({page}, {project}) => {
      test.skip(project.name !== 'iphone');
      const scroll = (distance) => page.evaluate((y) => window.scrollBy(0, y), distance);
      const getPage = () => page.evaluate(() => {
        const {documentElement} = document;
        const {overflowY} = window.getComputedStyle(documentElement);

        return {overflowY, room: documentElement.scrollHeight - window.innerHeight > 300, top: window.pageYOffset};
      });

      await open(page, {html: '<style>body { height: 0 !important; }</style>'});
      expect(await getPage()).toEqual({overflowY: 'visible', room: false, top: 0});

      await tapFullscreen(page, version);
      await expectTurned(page, true);
      expect(await getPage()).toEqual({overflowY: 'auto', room: true, top: 0});
      await scroll(300);
      expect(await getPage()).toEqual({overflowY: 'auto', room: true, top: 300});
      await expectTurned(page, true);

      await tapFullscreen(page, version);
      await expectFullscreen(page, false);
      expect(await getPage()).toEqual({overflowY: 'visible', room: false, top: 0});
    });

    test('is in view when it leaves after the page scrolled', async ({page}, {project}) => {
      test.skip(project.name !== 'iphone');
      await open(page, {html: '<div style="height: 1500px"></div>'});
      await page.evaluate(() => window.players[0].box().scrollIntoView());
      await rotate(page);
      await expectFullscreen(page, true);
      await page.evaluate(() => window.scrollBy(0, 1200));
      await rotate(page);
      await expectFullscreen(page, false);
      expect(await page.evaluate(() => {
        const {top, bottom} = window.players[0].box().getBoundingClientRect();

        return top >= 0 && bottom <= window.innerHeight;
      })).toBe(true);
    });

    test('has nothing but black around it', async ({page}, {project}) => {
      test.skip(project.name === 'android-chrome');
      await open(page, {html: '<style>html { background: #fff; } body { background: linear-gradient(red, blue); }</style>'});
      const getBackgrounds = () => page.evaluate(() => [document.documentElement, document.body].map((element) => {
        const {backgroundColor, backgroundImage} = window.getComputedStyle(element);

        return `${backgroundColor} ${backgroundImage}`;
      }));

      await rotate(page);
      await expectFullscreen(page, true);
      expect(await getBackgrounds()).toEqual(['rgb(0, 0, 0) none', 'rgb(0, 0, 0) none']);
      await rotate(page);
      await expectFullscreen(page, false);
      expect(await getBackgrounds()).toEqual([
        'rgb(255, 255, 255) none',
        'rgba(0, 0, 0, 0) linear-gradient(rgb(255, 0, 0), rgb(0, 0, 255))'
      ]);
    });

    test('is upright again when the device follows', async ({page}, {project}) => {
      test.skip(project.name.startsWith('android'));
      await open(page);
      await tapFullscreen(page, version);
      await expectTurned(page, true);

      await rotate(page);
      await expectToFillWindow(page);
      await expectFullscreen(page, true);
      expect(await page.evaluate(() => window.getComputedStyle(window.players[0].box()).transform)).toBe('none');

      await rotate(page);
      await expectFullscreen(page, false);
      await expectTurned(page, false);
    });

    test('seeks to where it is touched while turned', async ({page}, {project}) => {
      test.skip(project.name.startsWith('android'));

      const slider = version === 10 ? 'media-time-slider' : '.vjs-progress-holder';
      // On the screen, the slider runs from top to bottom or the other way around.
      const pointAt = (part) => pointOn(page, slider, 0.5, isClockwise() ? part : 1 - part);
      const expectTime = (seconds) => expect.poll(() => page.evaluate((expected) =>
        Math.abs(window.players[0].media().currentTime - expected), seconds)).toBeLessThan(0.3);

      await open(page);
      await page.evaluate(() => window.players[0].media().pause());
      await tapFullscreen(page, version);
      await expectTurned(page, true);
      await showControls(page, version);

      await touch(page, await pointAt(0.75));
      await expectTime(7.5);

      await page.mouse.move(...await pointAt(0.75));
      await page.mouse.down();
      await page.mouse.move(...await pointAt(0.5));
      await page.mouse.move(...await pointAt(0.2));
      await page.mouse.up();
      await expectTime(2);
    });

    test('goes truly fullscreen on the first tap after rotating', async ({page}, {project}) => {
      test.skip(project.name !== 'ipad' && project.name !== 'android-firefox');
      await open(page);
      await rotate(page);
      await expectFullscreen(page, true);

      await page.mouse.click(300, 100);
      await expect.poll(() => isPageFullscreen(page)).toBe(true);
      await expectFullscreen(page, true);
      await expectToFillWindow(page);

      // As with a swipe or the back button.
      await page.evaluate(() => document.exitFullscreen());
      await expectFullscreen(page, false);
      await settle(page);
      expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe('');
    });

    test('leaves with the browser, however soon that is', async ({page}, {project}) => {
      test.skip(project.name !== 'ipad' && project.name !== 'android-firefox');
      await open(page, {html: `<script>
        const request = Element.prototype.requestFullscreen;

        // Leaves before the page hears that it is fullscreen.
        Element.prototype.requestFullscreen = function() {
          const result = request.call(this);

          if (this === document.documentElement) {
            window.addEventListener('fullscreenchange', (event) => {
              if (document.fullscreenElement) {
                event.stopImmediatePropagation();
                document.exitFullscreen();
              }
            }, {capture: true, once: true});
          }

          return result.then(() => new Promise((resolve) => setTimeout(resolve, 200)));
        };
      </script>`});
      await rotate(page);
      await expectFullscreen(page, true);
      await page.mouse.click(300, 100);
      await expectFullscreen(page, false);
    });

    test('needs no other tap if there just was one before rotating', async ({page}, {project}) => {
      test.skip(project.name === 'iphone');
      await open(page);
      await page.mouse.click(350, 700);
      await rotate(page);
      expect(await page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
      await expectFullscreen(page, true);
      await rotate(page);
      await expectFullscreen(page, false);
    });

    test('gets out of the elements that would hold it back', async ({page}) => {
      await open(page, {html: `
        <div id="header" style="position: fixed; top: 0; width: 100%; height: 56px; z-index: 10"></div>
        <div style="position: relative; z-index: 1; transform: translateY(80px); width: 320px; height: 200px; overflow: hidden">`});
      await rotate(page);
      await expectFullscreen(page, true);
      await expectToFillWindow(page);
      expect(await page.evaluate(() => document.elementFromPoint(100, 20).id)).not.toBe('header');

      await rotate(page);
      await expectFullscreen(page, false);
      await expect.poll(() => page.evaluate(() => {
        const box = window.players[0].box();

        return [box.getBoundingClientRect().width, box.hasAttribute('popover'), box.style.position];
      })).toEqual([300, false, '']);

      await settle(page);
      await tapFullscreen(page, version);
      await expectFullscreen(page, true);
      await expectToFillWindow(page);
    });

    test('does not turn the screen when alwaysInLandscapeMode is off', async ({page}) => {
      await open(page, {options: {fullscreen: {alwaysInLandscapeMode: false}}});
      await tapFullscreen(page, version);
      await expectFullscreen(page, true);
      await settle(page);
      expect(await page.evaluate(() => window.locks)).toEqual([]);
      await expectTurned(page, false);
    });

    if (version === 10) {
      test('turns its menus as well', async ({page}, {project}) => {
        test.skip(project.name.startsWith('android'));
        await open(page);
        await tapFullscreen(page, version);
        await expectTurned(page, true);
        await showControls(page, version);

        const button = 'media-menu-trigger, button[aria-haspopup="menu"]';

        await touch(page, await pointOn(page, button, 0.5, 0.5));

        const menu = page.locator('media-menu').first();
        const item = menu.locator('media-menu-item:visible').first();

        await expect(menu).toBeVisible();
        await page.waitForTimeout(500);

        // Above its button, which for the turned player is to the side.
        const [box, [left], [right]] = await Promise.all([
          menu.evaluate((element) => element.getClientRects()[0].toJSON()),
          pointOn(page, button, 0, 0),
          pointOn(page, button, 1, 0)
        ]);

        expect(isClockwise() ? box.left - right : left - box.right).toBeGreaterThanOrEqual(0);
        expect(box.left).toBeGreaterThanOrEqual(0);
        expect(box.right).toBeLessThanOrEqual(page.viewportSize().width);
        expect(box.top).toBeGreaterThanOrEqual(0);
        expect(box.bottom).toBeLessThanOrEqual(page.viewportSize().height);

        await touch(page, await pointOn(page, 'media-menu media-menu-item:visible', 0.5, 0.5));
        await expect(menu.locator('media-menu-radio-item:visible').first()).toBeVisible();
        await touch(page, [250, 200]);
        await expect(menu).toBeHidden();
        await expect(item).toBeHidden();
        await expectFullscreen(page, true);
      });
    }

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
