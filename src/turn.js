/* eslint-env browser */
import applyStyle from './apply-style.js';

const EVENTS = [
  'pointerdown', 'pointermove', 'pointerup', 'pointercancel',
  'touchstart', 'touchmove', 'touchend', 'touchcancel',
  'mousedown', 'mousemove', 'mouseup', 'mouseover', 'mouseout',
  'click', 'dblclick', 'contextmenu'
];

const TOUCHES = ['touches', 'targetTouches', 'changedTouches'];

// The element that is turned, which way, and the size of the area it covers.
let turned = null;
let isPatched = false;

/**
 * Whether a node is an element or shown inside of it, across shadow roots.
 *
 * @param  {HTMLElement} element
 *         The outer element.
 *
 * @param  {Node|null} node
 *         The node to look for.
 *
 * @return {boolean}
 *         True if the element contains the node.
 */
export const isInside = (element, node) => {
  while (node && node !== element) {
    node = node.assignedSlot || node.parentNode || node.host;
  }

  return Boolean(node);
};

/**
 * Where a point on the screen is for a player that considers itself upright.
 *
 * @param  {MouseEvent|Touch} point
 *         Anything with a position.
 *
 * @return {Object}
 *         The position, by the names that events have for it.
 */
const getTurnedPosition = (point) => {
  const x = turned.clockwise ? point.clientY : turned.height - point.clientY;
  const y = turned.clockwise ? turned.width - point.clientX : point.clientX;

  return {
    x,
    y,
    clientX: x,
    clientY: y,
    pageX: x + window.pageXOffset,
    pageY: y + window.pageYOffset
  };
};

/**
 * Make an event tell its position the way a turned player understands it.
 *
 * @param {Event} event
 *        A mouse, pointer or touch event that no other listener has seen yet.
 */
const turnEvent = (event) => {
  if (!isInside(turned.element, event.composedPath ? event.composedPath()[0] : event.target)) {
    return;
  }

  const values = event.touches ? {} : getTurnedPosition(event);

  if (event.touches) {
    TOUCHES.forEach((name) => {
      values[name] = [].map.call(event[name], (touch) => ({
        identifier: touch.identifier,
        target: touch.target,
        ...getTurnedPosition(touch)
      }));
    });
  }

  Object.keys(values).forEach((name) => {
    Object.defineProperty(event, name, {configurable: true, enumerable: true, value: values[name]});
  });
};

/**
 * Teach the browser to answer a turned player's questions as if it were upright.
 * This happens once, and changes nothing outside of a turned player.
 */
const patchBrowser = () => {
  const elementPrototype = window.Element.prototype;
  const htmlPrototype = window.HTMLElement.prototype;
  const {getBoundingClientRect} = elementPrototype;
  const {hidePopover, showPopover} = htmlPrototype;

  elementPrototype.getBoundingClientRect = function() {
    const rect = getBoundingClientRect.call(this);
    // Video.js 10 keeps its menus within the document.
    const isDocument = turned && this === window.document.documentElement;

    if (!isDocument && !(turned && isInside(turned.element, this))) {
      return rect;
    }

    const {clockwise} = turned;
    const width = isDocument ? turned.height : rect.height;
    const height = isDocument ? turned.width : rect.width;
    let left = 0;
    let top = 0;

    if (!isDocument) {
      left = clockwise ? rect.top : turned.height - rect.bottom;
      top = clockwise ? turned.width - rect.right : rect.left;
    }

    return {x: left, y: top, left, top, width, height, right: left + width, bottom: top + height};
  };

  if (showPopover) {
    // The browser shows a popover outside of the player, where it would not be
    // turned. Without the attribute it is shown in its own place, which is how
    // Video.js 10 shows its menus in browsers that have no popovers.
    const shown = [];

    htmlPrototype.showPopover = function(...args) {
      if (!turned || this === turned.element || !isInside(turned.element, this)) {
        return showPopover.apply(this, args);
      }

      if (this.hasAttribute('popover')) {
        shown.push({element: this, type: this.getAttribute('popover')});
        this.removeAttribute('popover');
      }
    };

    htmlPrototype.hidePopover = function(...args) {
      const index = shown.map(({element}) => element).indexOf(this);

      if (index === -1) {
        return hidePopover.apply(this, args);
      }

      this.setAttribute('popover', shown.splice(index, 1)[0].type);
    };
  }

  isPatched = true;
};

/**
 * Turn an element that covers the window by 90 degrees, so that it is upright
 * for someone who holds the device in landscape.
 *
 * The browser goes on reporting every position as it is on the screen. For the
 * player to be usable, with a time slider that now runs from top to bottom,
 * positions inside of it are reported as if the player were upright.
 *
 * @param  {HTMLElement} element
 *         The element, already covering the window.
 *
 * @param  {boolean} clockwise
 *         Which way to turn it.
 *
 * @return {Function}
 *         Turns the element back.
 */
const turn = (element, clockwise) => {
  const {width, height} = element.getBoundingClientRect();
  // Turning around this point keeps the top left corner of the element's layout
  // where it is, and leaves no offset in the transform. Video.js 7 and 8 count
  // on both.
  const center = `${(clockwise ? width : height) / 2}px`;
  const undoStyle = applyStyle(element, {
    'width': `${height}px`,
    'height': `${width}px`,
    'transform': `rotate(${clockwise ? 90 : -90}deg)`,
    'transform-origin': `${center} ${center}`
  });

  if (!isPatched) {
    patchBrowser();
  }

  turned = {element, clockwise, width, height};
  EVENTS.forEach((type) => window.addEventListener(type, turnEvent, true));

  return () => {
    turned = null;
    EVENTS.forEach((type) => window.removeEventListener(type, turnEvent, true));
    undoStyle();
  };
};

export default turn;
