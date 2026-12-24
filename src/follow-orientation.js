import {isLandscape, lockLandscape, onRotate} from './environment.js';

/**
 * Keep a player's fullscreen state and the device's orientation in step.
 *
 * @param  {Object} player
 *         What is needed from a player, whichever Video.js version it is from:
 *         `isPlaying()`, `isFullscreen()`, `isFullWindow()`, `enterFullscreen()`,
 *         `exitFullscreen()`, `switchToFullWindow()` and `onChange(listener)`,
 *         which calls the listener at least when fullscreen changes and returns a
 *         function that stops it.
 *
 * @param  {Object} settings
 *         The plugin's `fullscreen` options.
 *
 * @return {Function}
 *         Stops following the orientation.
 */
const followOrientation = (player, settings) => {
  const stopRotate = onRotate(() => {
    if (isLandscape()) {
      if (settings.enterOnRotate && player.isPlaying() && !player.isFullscreen()) {
        player.enterFullscreen();
      }
    } else if (settings.exitOnRotate && player.isFullscreen()) {
      player.exitFullscreen();
    }
  });

  let wasFullscreen = player.isFullscreen();

  const needsTurn = () => player.isFullscreen() && !player.isFullWindow() && !isLandscape();

  // Only portrait needs the lock. Locking a device that is already held in
  // landscape would hide its rotation back to portrait, which is what
  // `exitOnRotate` waits for. A player that fills the window turns by itself.
  const stopChange = player.onChange(() => {
    const isFullscreen = player.isFullscreen();

    if (!wasFullscreen && settings.alwaysInLandscapeMode && needsTurn()) {
      lockLandscape(() => {
        if (needsTurn()) {
          player.switchToFullWindow();
        }
      });
    }

    wasFullscreen = isFullscreen;
  });

  return () => {
    stopRotate();
    stopChange();
  };
};

export default followOrientation;
