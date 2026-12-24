/* eslint-env browser, node */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const plugin = '/dist/videojs-landscape-fullscreen.min.js';
const types = {'.js': 'text/javascript', '.css': 'text/css'};

// Ten seconds of silence, which every browser can play without extra codecs.
const silence = () => {
  const rate = 8000;
  const samples = Buffer.alloc(rate * 10, 128);
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + samples.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate, 28);
  header.writeUInt16LE(1, 32);
  header.writeUInt16LE(8, 34);
  header.write('data', 36);
  header.writeUInt32LE(samples.length, 40);

  return `data:audio/wav;base64,${Buffer.concat([header, samples]).toString('base64')}`;
};

const src = silence();

// Each page gives the tests the same view of its players, as `window.players`.
const pages = {
  legacy: (version, count, options) => `
    <link rel="stylesheet" href="/node_modules/videojs${version}/dist/video-js.css">
    ${Array.from({length: count}, () => `
    <video class="video-js" controls muted loop playsinline width="300" height="170" src="${src}"></video>`).join('')}
    <script src="/node_modules/videojs${version}/dist/video.js"></script>
    <script src="${plugin}"></script>
    <script>
      window.players = [].map.call(document.querySelectorAll('video'), function(video) {
        var player = videojs(video);

        player.landscapeFullscreen(${options});

        return {
          player: player,
          media: function() { return player.tech_.el_; },
          box: function() { return player.el(); },
          isFullscreen: function() { return player.isFullscreen(); },
          remove: function() { player.dispose(); }
        };
      });
    </script>`,

  v10: (version, count, options) => `
    <script type="module" src="/node_modules/@videojs/cdn/video.js"></script>
    ${Array.from({length: count}, () => `
    <video-player>
      <video-skin style="display: block; width: 300px; height: 170px">
        <video muted loop playsinline src="${src}"></video>
      </video-skin>
    </video-player>`).join('')}
    <script src="${plugin}"></script>
    <script type="module">
      await customElements.whenDefined('video-player');

      window.players = [...document.querySelectorAll('video-player')].map((player) => {
        const disconnect = window.videojsLandscapeFullscreen(player, ${options});

        return {
          player,
          disconnect,
          media: () => player.querySelector('video'),
          box: () => player.store.target.container,
          isFullscreen: () => player.store.isFullscreen,
          remove: () => { disconnect(); player.remove(); }
        };
      });
    </script>`
};

// Runs in the page before anything else, to make the browser what it stands for.
const setUpBrowser = (device) => {
  window.locks = [];

  let isLocked = false;
  let onLock = () => {};

  // Turns the screen for as long as the page is fullscreen.
  const lock = (type) => {
    window.locks.push(type);
    isLocked = true;
    onLock();

    return Promise.resolve();
  };

  document.addEventListener('fullscreenchange', () => {
    if (isLocked && !document.fullscreenElement) {
      isLocked = false;
      onLock();
    }
  });

  if (device === 'android-chrome') {
    // The desktop build that runs the tests refuses to lock.
    const {prototype} = window.ScreenOrientation;
    const {get} = Object.getOwnPropertyDescriptor(prototype, 'type');

    prototype.lock = lock;
    Object.defineProperty(prototype, 'type', {
      get() {
        return isLocked ? 'landscape-primary' : get.call(this);
      }
    });
    onLock = () => window.screen.orientation.dispatchEvent(new Event('change'));
  }

  if (device === 'android-firefox' || device === 'ipad') {
    // These run as desktop browsers, whose screen does not turn. The tests turn
    // it by emulating a dark color scheme, which stands for landscape.
    const landscape = window.matchMedia('(prefers-color-scheme: dark)');
    const screenOrientation = Object.assign(new EventTarget(), {lock});
    const update = () => {
      const isLandscape = landscape.matches || isLocked;

      window.orientation = isLandscape ? 90 : 0;
      screenOrientation.type = isLandscape ? 'landscape-primary' : 'portrait-primary';
    };

    update();
    Object.defineProperty(window.screen, 'orientation', {value: screenOrientation});
    onLock = () => {
      update();
      screenOrientation.dispatchEvent(new Event('change'));
      window.dispatchEvent(new Event('orientationchange'));
    };
    landscape.addEventListener('change', onLock);
  }

  if (device === 'iphone' && !window.HTMLVideoElement.prototype.webkitSetPresentationMode) {
    // Every iPhone can show a video in the system's player, but not every build
    // of WebKit that runs the tests can, such as the one for Linux. Video.js 10
    // hides its fullscreen button there.
    window.HTMLVideoElement.prototype.webkitSetPresentationMode = () => {};
  }

  if (device === 'ipad') {
    Object.defineProperty(window.navigator, 'maxTouchPoints', {value: 5});
  }

  if (device === 'iphone' || device === 'ipad') {
    // Safari has `screen.orientation`, but cannot lock it.
    delete window.ScreenOrientation.prototype.lock;
    delete window.screen.orientation.lock;
  }
};

// Opens a page with players that are playing, unless told otherwise.
//
// Nothing here evaluates script in the page after it has loaded: Playwright
// does so as if the user had just tapped, and browsers then allow the
// fullscreen requests that they refuse on a mere rotation.
module.exports = async (page, device, version, {count = 1, play = [0], options = {}, html = ''} = {}) => {
  const errors = [];
  const tracked = [];

  page.on('pageerror', (error) => errors.push(error));
  await page.addInitScript(setUpBrowser, device);
  await page.route('https://cdn.jsdelivr.net/**', (route) => {
    tracked.push(route.request().url());

    return route.fulfill({body: ''});
  });
  await page.route('http://localhost/**', (route) => {
    const {pathname} = new URL(route.request().url());

    if (pathname === '/') {
      const body = (version === 10 ? pages.v10 : pages.legacy)(version, count, JSON.stringify(options));

      return route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html>
          <meta name="viewport" content="width=device-width">
          <body style="margin: 0; height: 3000px">${html}${body}
          <script type="module">
            const playing = ${JSON.stringify(play)}.map((index) => {
              const media = window.players[index].media();

              return media.play().then(() => new Promise((resolve) => setTimeout(resolve, 100)));
            });

            Promise.all(playing).then(() => console.log('ready'));
          </script>`
      });
    }

    const file = path.join(root, pathname);

    if (!fs.existsSync(file)) {
      return route.fulfill({status: 404});
    }

    return route.fulfill({
      contentType: types[path.extname(file)] || 'application/octet-stream',
      body: fs.readFileSync(file)
    });
  });

  const ready = page.waitForEvent('console', (message) => message.text() === 'ready');

  await page.goto('/');
  await ready;

  return {errors, tracked};
};
