/* eslint-env browser */
import applyStyle from './apply-style.js';
import {
  getFullscreenElement,
  ignoreRefusal,
  isElementFullscreenEnabled,
  isIOS,
  isLandscape
} from './environment.js';
import turn, {isInside} from './turn.js';

const STYLE = {
  'position': 'fixed',
  'top': '0',
  'left': '0',
  'right': 'auto',
  'bottom': 'auto',
  'width': '100%',
  'height': '100%',
  'max-width': 'none',
  'max-height': 'none',
  'margin': '0',
  'border-radius': '0',
  'transform': 'none',
  'z-index': '2147483647'
};

// Safari shows the page's background around the player, next to the status bar.
const PAGE_STYLE = {
  'background-color': '#000',
  'background-image': 'none'
};

// What browsers style differently once an element is a popover.
const POPOVER_STYLE = ['border-style', 'border-width', 'color', 'overflow', 'padding'];

// Long enough for the player to have responded to a tap, and short enough for
// the browser to still allow what follows from it.
const AFTER_TAP = 100;

/**
 * Whether anything else on the page lies over an element that is to cover the
 * window, or keeps it from doing so. That is up to the elements around it: with
 * a `transform`, `filter` or `z-index` of their own, they hold it back.
 *
 * @param  {HTMLElement} element
 *         The element.
 *
 * @return {boolean}
 *         True if the element does not cover the window.
 */
const isHeldBack = (element) => {
  const root = element.getRootNode();
  const right = window.innerWidth - 2;
  const bottom = window.innerHeight - 2;

  return [[2, 2], [right, 2], [2, bottom], [right, bottom], [right / 2, bottom / 2]]
    .some(([x, y]) => !isInside(element, root.elementFromPoint(x, y)));
};

/**
 * Keep the page behind the player from moving, or have it do so where that is of
 * use: a browser without fullscreen, such as Safari on iPhone, still hides its
 * toolbars when the viewer swipes up on a page that scrolls.
 *
 * @param  {HTMLElement} element
 *         The player's element.
 *
 * @return {Function}
 *         Puts the page back, scrolled to where it was.
 */
const holdPage = (element) => {
  const page = window.document.documentElement;

  // Scrolling within an iframe leaves the toolbars alone.
  if (isElementFullscreenEnabled() || window.parent !== window) {
    return applyStyle(page, {'overflow-x': 'hidden', 'overflow-y': 'hidden'});
  }

  const {innerHeight, innerWidth, pageXOffset, pageYOffset} = window;
  const wasLandscape = isLandscape();
  const undoStyle = applyStyle(page, {
    'overflow-x': 'hidden',
    'overflow-y': 'auto',
    'scroll-behavior': 'auto',
    // Leaves enough to scroll, on a short page and at the end of a long one.
    'min-height': `${pageYOffset + 2 * Math.max(innerHeight, innerWidth)}px`
  });

  return () => {
    if (isLandscape() === wasLandscape) {
      window.scrollTo(pageXOffset, pageYOffset);
    } else {
      // The same position is another part of the page now.
      element.scrollIntoView({block: 'center'});
    }

    undoStyle();
  };
};

/**
 * Show a player over the whole window, as close to the browser's own fullscreen
 * as the browser allows:
 *
 * - In portrait the player is turned to landscape.
 * - The browser is asked to go fullscreen with the page, on which the player
 *   lies. The player itself cannot be turned while it is the fullscreen element.
 *   If the browser wants a tap for that, the next tap on the player will do.
 * - Where the browser has no fullscreen, a swipe up hides its toolbars.
 *
 * @param  {HTMLElement} element
 *         The player's element.
 *
 * @param  {Object} settings
 *         The plugin's `fullscreen` options.
 *
 * @param  {Function} leave
 *         Called when the viewer leaves the browser's fullscreen. This has to
 *         call the returned function.
 *
 * @return {Function}
 *         Puts the player back into the page.
 */
const fillWindow = (element, settings, leave) => {
  const doc = window.document;
  const page = doc.documentElement;
  const {backgroundColor} = window.getComputedStyle(element);
  const undo = [
    holdPage(element),
    applyStyle(page, PAGE_STYLE),
    applyStyle(doc.body, PAGE_STYLE),
    applyStyle(element, {
      ...STYLE,
      'background-color': (/, 0\)$/).test(backgroundColor) ? '#000' : backgroundColor
    })
  ];
  let mayTurn = settings.alwaysInLandscapeMode;
  let turnBack = null;
  let isPopover = false;
  let isPageFullscreen = false;
  let isDone = false;

  /**
   * Lift the element out of whatever holds it back.
   */
  const lift = () => {
    if (!element.showPopover || !isHeldBack(element)) {
      return;
    }

    if (isPopover) {
      // Something else got on top, such as the page by going fullscreen.
      element.hidePopover();
    } else if (!element.hasAttribute('popover')) {
      const computed = window.getComputedStyle(element);
      const style = {};

      POPOVER_STYLE.forEach((property) => {
        style[property] = computed.getPropertyValue(property);
      });
      undo.push(applyStyle(element, style), () => element.removeAttribute('popover'));
      element.setAttribute('popover', 'manual');
      isPopover = true;
    }

    element.showPopover();

    // Up to version 26, Safari leaves the player as large as what held it back,
    // unless its position changes.
    element.style.setProperty('position', 'absolute', 'important');
    element.getBoundingClientRect();
    element.style.setProperty('position', STYLE.position, 'important');
  };

  const update = () => {
    if (turnBack) {
      turnBack();
      turnBack = null;
    }

    lift();

    if (settings.exitOnRotate && isLandscape()) {
      // From here on, portrait means that the player is about to leave.
      mayTurn = false;
    }

    if (mayTurn && window.innerHeight > window.innerWidth) {
      // In fullscreen, Safari on iPad has a button to leave it in the top left
      // corner. Turned clockwise, the player would have its own button to play
      // there.
      turnBack = turn(element, !(isIOS() && isElementFullscreenEnabled()));
    }
  };

  const exitPageFullscreen = () => {
    if (getFullscreenElement() === page) {
      ignoreRefusal((doc.exitFullscreen || doc.webkitExitFullscreen).call(doc));
    }
  };

  const requestPageFullscreen = () => {
    if (isDone || getFullscreenElement()) {
      return;
    }

    const request = (page.requestFullscreen || page.webkitRequestFullscreen).call(page);

    if (request && request.then) {
      request.then(() => {
        if (isDone) {
          exitPageFullscreen();
        } else if (getFullscreenElement() === page) {
          // Known here already, in case the viewer leaves before the event.
          isPageFullscreen = true;
        } else {
          leave();
        }
      }, () => {});
    }
  };

  const onFullscreenChange = () => {
    if (getFullscreenElement() === page) {
      isPageFullscreen = true;
      update();
    } else if (isPageFullscreen) {
      leave();
    }
  };

  const onTap = (event) => {
    if (isInside(element, event.composedPath ? event.composedPath()[0] : event.target)) {
      window.setTimeout(requestPageFullscreen, AFTER_TAP);
    }
  };

  const listen = (target, type, listener) => {
    target.addEventListener(type, listener, true);
    undo.push(() => target.removeEventListener(type, listener, true));
  };

  update();
  listen(window, 'resize', update);

  if (isElementFullscreenEnabled()) {
    listen(doc, 'fullscreenchange', onFullscreenChange);
    listen(doc, 'webkitfullscreenchange', onFullscreenChange);
    listen(window, 'pointerup', onTap);
    requestPageFullscreen();
  }

  return () => {
    isDone = true;

    if (turnBack) {
      turnBack();
    }

    undo.reverse().forEach((undoStep) => undoStep());

    if (isPageFullscreen) {
      exitPageFullscreen();
    }
  };
};

export default fillWindow;
