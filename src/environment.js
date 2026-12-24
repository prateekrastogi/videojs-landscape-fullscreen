/* eslint-env browser */
/**
 * What the plugin needs to know about the device and browser. Everything is
 * read on call rather than on import, so the module can be loaded on a server.
 */

/**
 * Whether this is an iPhone, iPad or iPod. iPadOS identifies itself as a Mac,
 * which is told apart by its touch screen.
 *
 * @return {boolean}
 *         True on iOS and iPadOS.
 */
export const isIOS = () => {
  const {userAgent, maxTouchPoints} = window.navigator;

  return (/iPad|iPhone|iPod/).test(userAgent) ||
    ((/Macintosh/).test(userAgent) && maxTouchPoints > 1);
};

/**
 * Whether this is a phone or tablet. Only mobile browsers expose
 * `onorientationchange`, including Android browsers that request the desktop
 * site and so do not mention Android in their user agent.
 *
 * @return {boolean}
 *         True on mobile devices.
 */
export const isMobile = () =>
  isIOS() || (/Android/i).test(window.navigator.userAgent) || 'onorientationchange' in window;

/**
 * Whether the page may show an element of its choice fullscreen. False on
 * iPhone, which only does so for the video itself, and in iframes without
 * `allow="fullscreen"`.
 *
 * @return {boolean}
 *         True when element fullscreen can be requested.
 */
export const isElementFullscreenEnabled = () => {
  const doc = window.document;

  return Boolean(doc.fullscreenEnabled || doc.webkitFullscreenEnabled || doc.mozFullScreenEnabled);
};

/**
 * What the browser shows fullscreen at the moment.
 *
 * @return {HTMLElement|null|undefined}
 *         The element, if there is one.
 */
export const getFullscreenElement = () => {
  const doc = window.document;

  return doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement;
};

/**
 * Whether it is of any use for a player to fill the window. In an iframe that
 * may not go fullscreen, all of that is but a part of the page. An app that
 * shows web pages without letting them go fullscreen is another matter.
 *
 * @return {boolean}
 *         True if filling the window makes up for not going fullscreen.
 */
export const canFillWindow = () =>
  isElementFullscreenEnabled() || window.parent === window;

/**
 * Whether the screen is in landscape.
 *
 * `screen.orientation.type` is preferred over the angle, because an angle of 0
 * is landscape on tablets that are built to be held that way. iOS is the
 * exception: `window.orientation` is what goes with its `orientationchange`.
 *
 * @return {boolean}
 *         True in landscape, false in portrait.
 */
export const isLandscape = () => {
  const {orientation} = window.screen;

  if (!isIOS() && orientation && orientation.type) {
    return orientation.type.indexOf('landscape') === 0;
  }

  return Math.abs(window.orientation) % 180 === 90;
};

/**
 * Listen for the device being rotated.
 *
 * Outside iOS this has to be the `change` event of `screen.orientation`: it is
 * the only event in which Chromium lets a page enter fullscreen without a tap.
 *
 * @param  {Function} listener
 *         Called after each rotation.
 *
 * @return {Function}
 *         Stops listening.
 */
export const onRotate = (listener) => {
  const {orientation} = window.screen;
  const useScreen = !isIOS() && orientation && orientation.addEventListener;
  const target = useScreen ? orientation : window;
  const type = useScreen ? 'change' : 'orientationchange';

  target.addEventListener(type, listener);

  return () => target.removeEventListener(type, listener);
};

/**
 * Ignore the outcome of a request that the browser is free to refuse.
 *
 * @param {Promise|undefined} result
 *        What the request returned; older browsers and players return nothing.
 */
export const ignoreRefusal = (result) => {
  if (result && typeof result.then === 'function') {
    result.then(null, () => {});
  }
};

// More than any device needs to turn its screen.
const LOCK_TIMEOUT = 1500;

// Set once the browser has turned out to have a `lock()` that does not work.
let isLockBroken = false;
let lockTimer;

/**
 * Whether the browser may be able to turn the screen. Safari has no `lock()`.
 *
 * @return {boolean}
 *         False if the player has to be turned instead.
 */
export const canLockLandscape = () => {
  const {orientation} = window.screen;

  return !isLockBroken && Boolean(orientation) && typeof orientation.lock === 'function';
};

/**
 * Turn the screen to landscape for as long as the page is fullscreen; browsers
 * release the lock when fullscreen ends.
 *
 * @param {Function} onRefused
 *        Called if the browser has a `lock()`, but it does not work. That is the
 *        case in many apps that open links by themselves, and in Firefox for
 *        Android 79 to 143. On large screens, Android 16 and later can ignore
 *        the lock, about which the browser says nothing.
 */
export const lockLandscape = (onRefused) => {
  const onError = (error) => {
    // Fullscreen ended meanwhile, or something else on the page locks the screen.
    if (isLockBroken || !getFullscreenElement() || (error && error.name === 'AbortError')) {
      return;
    }

    isLockBroken = true;
    onRefused();
  };

  if (!canLockLandscape()) {
    return;
  }

  window.clearTimeout(lockTimer);
  lockTimer = window.setTimeout(() => {
    if (!isLandscape()) {
      onError();
    }
  }, LOCK_TIMEOUT);

  try {
    const result = window.screen.orientation.lock('landscape');

    if (result && typeof result.then === 'function') {
      result.then(null, onError);
    }
  } catch (e) {
    onError(e);
  }
};
