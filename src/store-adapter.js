/* eslint-env browser */
import {
  canFillWindow,
  canLockLandscape,
  ignoreRefusal,
  isElementFullscreenEnabled,
  isIOS,
  isLandscape
} from './environment.js';
import fillWindow from './fill-window.js';
import followOrientation from './follow-orientation.js';

/**
 * Lets a Video.js 10 player fill the browser window where the browser does not
 * let it go fullscreen. Video.js 10 has no such mode of its own.
 *
 * The player takes part through the presentation mode API of Safari's video
 * element, which it uses wherever it finds it. Answering for the media there
 * keeps the player's state and its fullscreen button correct.
 *
 * @param  {Object} store
 *         The player's store.
 *
 * @param  {Object} settings
 *         The plugin's `fullscreen` options.
 *
 * @return {Object}
 *         `enter()`, `isActive()`, `sync()` for when the player may have been
 *         given another element or other media, and `destroy()`.
 */
const createFullWindow = (store, settings) => {
  // On iPhone the player asks for the native fullscreen of the video element.
  const replaceNative = isIOS() && settings.iOS && !isElementFullscreenEnabled();
  let media = null;
  let container = null;
  let restore = null;

  const notifyPlayer = () => {
    window.document.dispatchEvent(new window.Event('webkitfullscreenchange'));
  };

  const exit = () => {
    if (!restore) {
      return;
    }

    restore();
    restore = null;
    delete media.webkitPresentationMode;

    if (!replaceNative) {
      delete media.webkitSetPresentationMode;
    }

    notifyPlayer();
  };

  const enter = () => {
    if (restore || !store.target) {
      return;
    }

    restore = fillWindow(store.target.container || store.target.media, settings, exit);

    answerForMedia();
    Object.defineProperty(media, 'webkitPresentationMode', {
      configurable: true,
      value: 'fullscreen'
    });
    notifyPlayer();
  };

  /**
   * Handle the player's requests to change the presentation of its media.
   */
  function answerForMedia() {
    media = store.target.media;

    Object.defineProperty(media, 'webkitSetPresentationMode', {
      configurable: true,
      value(mode) {
        if (mode === 'fullscreen') {
          enter();
          return;
        }

        const wasFullWindow = Boolean(restore);

        exit();

        // `this` is the media itself, where `media` can be the player's proxy.
        const native = Object.getPrototypeOf(this).webkitSetPresentationMode;

        if (native && !(wasFullWindow && mode === 'inline')) {
          native.call(this, mode);
        }
      }
    });
  }

  /**
   * Fill the window when the player asks for fullscreen in portrait and the
   * browser cannot turn the screen. The player can only be turned outside of the
   * browser's own fullscreen.
   */
  const answerForContainer = () => {
    const requestNative = container.requestFullscreen || container.webkitRequestFullscreen;

    container.requestFullscreen = (...args) => {
      if (isLandscape() || canLockLandscape()) {
        return requestNative.apply(container, args);
      }

      enter();

      return window.Promise.resolve();
    };
  };

  const destroy = () => {
    exit();

    if (media) {
      delete media.webkitSetPresentationMode;
      media = null;
    }

    if (container) {
      delete container.requestFullscreen;
      container = null;
    }
  };

  const sync = () => {
    const target = store.target || {};

    if ((media && media !== target.media) || (container && container !== target.container)) {
      destroy();
    }

    if (replaceNative && target.media && !media) {
      media = target.media;
      answerForMedia();

      if (media.setAttribute) {
        media.setAttribute('playsinline', '');
      }
    }

    if (settings.alwaysInLandscapeMode && isElementFullscreenEnabled() && target.container && !container) {
      container = target.container;
      answerForContainer();
    }
  };

  return {enter, isActive: () => Boolean(restore), sync, destroy};
};

/**
 * Connect a player of Video.js 10.
 *
 * @param  {HTMLElement|Object} player
 *         The player element, such as `<video-player>`, or its store, which is
 *         what `usePlayer()` returns in React.
 *
 * @param  {Object} settings
 *         The plugin's `fullscreen` options.
 *
 * @return {Function}
 *         Disconnects the player.
 */
const connectStore = (player, settings) => {
  const store = player && (player.store || player);

  if (!store || typeof store.subscribe !== 'function') {
    throw new TypeError('videojs-landscape-fullscreen: expected a Video.js player. ' +
      'If this is a Video.js 10 element, wait for customElements.whenDefined() first.');
  }

  const options = {
    ...settings,
    // A player with Video.js 10's own orientation lock is left to that.
    alwaysInLandscapeMode: settings.alwaysInLandscapeMode && !('orientationLockType' in store)
  };
  const fullWindow = createFullWindow(store, options);

  const stopFollowing = followOrientation({
    isPlaying: () => store.paused === false,
    isFullscreen: () => store.isFullscreen,
    isFullWindow: fullWindow.isActive,
    enterFullscreen: () => {
      store.requestFullscreen().then(null, () => {
        if (canFillWindow() && (settings.iOS || !isIOS())) {
          fullWindow.enter();
        }
      });
    },
    exitFullscreen: () => ignoreRefusal(store.exitFullscreen()),
    switchToFullWindow: () => {
      store.exitFullscreen().then(fullWindow.enter, () => {});
    },
    onChange: (listener) => store.subscribe(listener)
  }, options);

  const stopSyncing = store.subscribe(fullWindow.sync);

  fullWindow.sync();

  return () => {
    stopFollowing();
    stopSyncing();
    fullWindow.destroy();
  };
};

export default connectStore;
