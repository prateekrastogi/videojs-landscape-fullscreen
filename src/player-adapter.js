/* eslint-env browser */
import videojs from 'video.js';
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

const ERROR_EVENTS = ['fullscreenerror', 'webkitfullscreenerror', 'mozfullscreenerror'];

/**
 * Run a change of the player's fullscreen state, making sure that it is
 * announced once. Whether the player does so itself depends on its version and
 * on whether the browser's fullscreen API is prefixed.
 *
 * @param {Player} player
 *        A Video.js player object.
 *
 * @param {Function} change
 *        Changes the fullscreen state.
 */
const announceChange = (player, change) => {
  let announced = false;
  const onChange = () => {
    announced = true;
  };

  player.on('fullscreenchange', onChange);
  change();
  player.off('fullscreenchange', onChange);

  if (!announced) {
    player.trigger('fullscreenchange');
  }
};

/**
 * Fill the browser window with a player in a browser that does have a
 * fullscreen API, but does not let the player use it in the way that is needed.
 *
 * @param {Player} player
 *        A Video.js player object.
 */
const enterFullWindow = (player) => {
  // 5.x and 6.x leave this to the caller.
  player.isFullscreen(true);

  announceChange(player, () => {
    player.enterFullWindow();

    // Until it leaves the full window, the player would otherwise follow the
    // document, which is not fullscreen, and ask the browser to leave a
    // fullscreen it never entered.
    player.isFullscreen = (value) => value === undefined ? true : undefined;
    player.exitFullscreen = () => {
      player.exitFullWindow();

      return window.Promise && window.Promise.resolve();
    };
  });

  player.one('exitFullWindow', () => {
    delete player.isFullscreen;
    delete player.exitFullscreen;
    announceChange(player, () => player.isFullscreen(false));
  });
};

/**
 * Request fullscreen and find out if the browser refuses.
 *
 * @param {Player} player
 *        A Video.js player object.
 *
 * @param {Function} onRefused
 *        Called if the browser refuses.
 */
const requestFullscreen = (player, onRefused) => {
  let request;

  try {
    request = player.requestFullscreen();
  } catch (e) {
    onRefused();
    return;
  }

  if (request && typeof request.then === 'function') {
    request.then(null, onRefused);
    return;
  }

  // Older versions do not return a promise, but the browser still reports the
  // refusal.
  const doc = window.document;
  const onOutcome = (event) => {
    ERROR_EVENTS.forEach((type) => doc.removeEventListener(type, onOutcome));
    player.off('fullscreenchange', onOutcome);

    if (event.type !== 'fullscreenchange') {
      onRefused();
    }
  };

  ERROR_EVENTS.forEach((type) => doc.addEventListener(type, onOutcome));
  player.on('fullscreenchange', onOutcome);
};

/**
 * Make the player fill the window on iPhone instead of handing the video to the
 * system's own fullscreen player.
 *
 * @param {Player} player
 *        A Video.js player object.
 */
const useFullWindowOnIOS = (player) => {
  // iOS 9 and older cannot play inline.
  if (videojs.browser.IOS_VERSION && videojs.browser.IOS_VERSION < 10) {
    return;
  }

  // The Brightcove iframe embed deals with this itself.
  if (player.el().ownerDocument.querySelector('.bc-iframe')) {
    return;
  }

  const setUpTech = () => {
    player.tech_.el_.setAttribute('playsinline', 'playsinline');
    player.tech_.supportsFullScreen = () => false;
  };

  setUpTech();

  // A new source can come with a new tech.
  player.on('loadstart', setUpTech);
};

/**
 * Show the player over the whole window whenever it goes into Video.js' own full
 * window mode, which by itself goes no higher than many a page's header.
 *
 * @param  {Player} player
 *         A Video.js player object.
 *
 * @param  {Object} settings
 *         The plugin's `fullscreen` options.
 *
 * @return {Function}
 *         Stops doing so.
 */
const improveFullWindow = (player, settings) => {
  let restore = () => {};
  const onEnter = () => {
    // Here the player has just made the page unable to scroll, and it will undo
    // that before `onExit`.
    window.document.documentElement.style.overflow = player.docOrigOverflow;
    restore = fillWindow(player.el(), settings, () => player.exitFullscreen());
  };
  const stop = () => {
    restore();
    restore = () => {};
  };
  const onExit = () => {
    // 5.x and 6.x do this later, which leaves the player too large to tell where
    // on the page it is.
    player.removeClass('vjs-fullscreen');
    stop();
  };

  player.on('enterFullWindow', onEnter);
  player.on('exitFullWindow', onExit);

  return () => {
    player.off('enterFullWindow', onEnter);
    player.off('exitFullWindow', onExit);
    stop();
  };
};

/**
 * Make the player fill the window when it is asked to go fullscreen in portrait
 * and the browser cannot turn the screen, because the player can only be turned
 * outside of the browser's own fullscreen.
 *
 * @param  {Player} player
 *         A Video.js player object.
 *
 * @return {Function}
 *         Stops doing so.
 */
const replacePortraitFullscreen = (player) => {
  const {requestFullscreen: requestNative} = player;

  player.requestFullscreen = (...args) => {
    if (isLandscape() || canLockLandscape() || !isElementFullscreenEnabled()) {
      return requestNative.apply(player, args);
    }

    if (player.isInPictureInPicture && player.isInPictureInPicture()) {
      ignoreRefusal(player.exitPictureInPicture());
    }

    if (!player.isFullWindow) {
      enterFullWindow(player);
    }

    return window.Promise && window.Promise.resolve();
  };

  return () => {
    player.requestFullscreen = requestNative;
  };
};

/**
 * Connect a player of Video.js 5 to 8.
 *
 * @param  {Player} player
 *         A Video.js player object.
 *
 * @param  {Object} settings
 *         The plugin's `fullscreen` options.
 *
 * @return {Function}
 *         Disconnects the player.
 */
const connectPlayer = (player, settings) => {
  let stop = () => {};
  let stopped = false;

  player.ready(() => {
    if (stopped) {
      return;
    }

    player.addClass('vjs-landscape-fullscreen');

    if (settings.iOS && isIOS()) {
      useFullWindowOnIOS(player);
    }

    const stopImproving = improveFullWindow(player, settings);
    const stopReplacing = settings.alwaysInLandscapeMode ?
      replacePortraitFullscreen(player) :
      () => {};
    const stopFollowing = followOrientation({
      isPlaying: () => !player.paused(),
      isFullscreen: () => player.isFullscreen(),
      isFullWindow: () => Boolean(player.isFullWindow),
      enterFullscreen: () => requestFullscreen(player, () => {
        // Older versions consider themselves fullscreen as soon as they ask.
        player.isFullscreen(false);

        if (canFillWindow() && (settings.iOS || !isIOS())) {
          enterFullWindow(player);
        }
      }),
      exitFullscreen: () => ignoreRefusal(player.exitFullscreen()),
      switchToFullWindow: () => {
        player.one('fullscreenchange', () => enterFullWindow(player));
        ignoreRefusal(player.exitFullscreen());
      },
      onChange: (listener) => {
        player.on('fullscreenchange', listener);

        return () => player.off('fullscreenchange', listener);
      }
    }, settings);

    stop = () => {
      stopImproving();
      stopReplacing();
      stopFollowing();
    };
  });

  const disconnect = () => {
    stopped = true;
    stop();
  };

  player.on('dispose', () => {
    disconnect();

    // The player leaves the page unable to scroll if it is disposed like this.
    if (player.isFullWindow) {
      player.exitFullWindow();
    }
  });

  return disconnect;
};

export default connectPlayer;
