/* eslint-env browser */
import {ignoreRefusal, isElementFullscreenEnabled, isIOS} from './environment.js';
import followOrientation from './follow-orientation.js';

const FULL_WINDOW_STYLE = {
  'position': 'fixed',
  'top': '0',
  'left': '0',
  'width': '100%',
  'height': '100%',
  'max-width': 'none',
  'max-height': 'none',
  'margin': '0',
  'border-radius': '0',
  'z-index': '2147483647'
};

/**
 * Set inline styles on an element.
 *
 * @param  {HTMLElement} element
 *         The element to style.
 *
 * @param  {Object} style
 *         Values by property name.
 *
 * @return {Function}
 *         Puts back the element's own values.
 */
const applyStyle = (element, style) => {
  const undo = Object.keys(style).map((property) => {
    const value = element.style.getPropertyValue(property);
    const priority = element.style.getPropertyPriority(property);

    element.style.setProperty(property, style[property], 'important');

    return () => element.style.setProperty(property, value, priority);
  });

  return () => undo.forEach((undoProperty) => undoProperty());
};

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
 * @param  {boolean} replaceNative
 *         Whether to also fill the window when the player asks for the native
 *         fullscreen of the video element, as it does on iPhone.
 *
 * @return {Object}
 *         `enter()`, `syncMedia()` for when the player may have been given
 *         other media, and `destroy()`.
 */
const createFullWindow = (store, replaceNative) => {
  let media = null;
  let restoreStyle = null;

  const notifyPlayer = () => {
    window.document.dispatchEvent(new window.Event('webkitfullscreenchange'));
  };

  const exit = () => {
    if (!restoreStyle) {
      return;
    }

    restoreStyle();
    restoreStyle = null;
    delete media.webkitPresentationMode;

    if (!replaceNative) {
      delete media.webkitSetPresentationMode;
    }

    notifyPlayer();
  };

  const enter = () => {
    if (restoreStyle || !store.target) {
      return;
    }

    const restorePlayer = applyStyle(store.target.container || store.target.media, FULL_WINDOW_STYLE);
    const restorePage = applyStyle(window.document.documentElement, {overflow: 'hidden'});

    restoreStyle = () => {
      restorePlayer();
      restorePage();
    };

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

        const wasFullWindow = Boolean(restoreStyle);

        exit();

        // `this` is the media itself, where `media` can be the player's proxy.
        const native = Object.getPrototypeOf(this).webkitSetPresentationMode;

        if (native && !(wasFullWindow && mode === 'inline')) {
          native.call(this, mode);
        }
      }
    });
  }

  const destroy = () => {
    exit();

    if (media) {
      delete media.webkitSetPresentationMode;
      media = null;
    }
  };

  const syncMedia = () => {
    const current = store.target && store.target.media;

    if (media && media !== current) {
      destroy();
    }

    if (replaceNative && current && !media) {
      answerForMedia();

      if (media.setAttribute) {
        media.setAttribute('playsinline', '');
      }
    }
  };

  return {enter, syncMedia, destroy};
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

  const elementFullscreen = isElementFullscreenEnabled();
  const allowFullWindow = settings.iOS || !isIOS();
  const fullWindow = createFullWindow(store, isIOS() && settings.iOS && !elementFullscreen);

  const stopFollowing = followOrientation({
    isPlaying: () => store.paused === false,
    isFullscreen: () => store.isFullscreen,
    enterFullscreen: () => {
      store.requestFullscreen().then(null, () => {
        if (elementFullscreen && allowFullWindow) {
          fullWindow.enter();
        }
      });
    },
    exitFullscreen: () => ignoreRefusal(store.exitFullscreen()),
    onChange: (listener) => store.subscribe(listener)
  }, Object.assign({}, settings, {
    // A player with Video.js 10's own orientation lock is left to that.
    alwaysInLandscapeMode: settings.alwaysInLandscapeMode && !('orientationLockType' in store)
  }));

  const stopSyncing = store.subscribe(fullWindow.syncMedia);

  fullWindow.syncMedia();

  return () => {
    stopFollowing();
    stopSyncing();
    fullWindow.destroy();
  };
};

export default connectStore;
