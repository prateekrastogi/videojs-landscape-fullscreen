/* eslint-env browser */
import videojs from 'video.js';
import packageJson from '../package.json';
import connectPlayer from './player-adapter.js';
import connectStore from './store-adapter.js';
import {isIOS, isMobile} from './environment.js';

const VERSION = packageJson.version;

// Default options for the plugin.
const defaults = {
  fullscreen: {
    enterOnRotate: true,
    exitOnRotate: true,
    alwaysInLandscapeMode: true,
    iOS: true
  }
};

/**
 * Enter fullscreen when the device is rotated to landscape, leave it when the
 * device is rotated back, and show fullscreen in landscape.
 *
 * With Video.js 5 to 8 this is a plugin: `player.landscapeFullscreen(options)`.
 * Video.js 10 has no plugins, so there the player is passed in:
 * `landscapeFullscreen(player, options)`.
 *
 * @function landscapeFullscreen
 * @param    {Player|HTMLElement|Object} player
 *           A Video.js player, or the player element or store of Video.js 10.
 *           Left out when called as a plugin.
 *
 * @param    {Object} [options={}]
 *           A plain object containing options for the plugin.
 *
 * @return   {Function}
 *           Disconnects the plugin from the player.
 */
const landscapeFullscreen = function(...args) {
  const isPlugin = Boolean(this && this.requestFullscreen);
  const player = isPlugin ? this : args[0];
  const options = isPlugin ? args[0] : args[1];

  if (!isMobile()) {
    return () => {};
  }

  const settings = {...defaults.fullscreen, ...(options && options.fullscreen)};

  if (isIOS() && !settings.iOS) {
    // What turns the player there is the replacement for the system's player.
    settings.alwaysInLandscapeMode = false;
  }

  const connect = player && player.ready ? connectPlayer : connectStore;

  return connect(player, settings);
};

// Include the version number.
landscapeFullscreen.VERSION = VERSION;

// Register the plugin with Video.js 5 to 8. The `video.js` package of version 10
// only has stand-ins that throw, and with its CDN build there is no `videojs`.
if (videojs && videojs.VERSION) {
  const registerPlugin = videojs.registerPlugin || videojs.plugin;

  registerPlugin('landscapeFullscreen', landscapeFullscreen);
}

// Lets the maintainer track usage of each version through jsDelivr's statistics.
if (typeof window !== 'undefined' && window.fetch) {
  window.fetch(`https://cdn.jsdelivr.net/npm/videojs-landscape-fullscreen@${VERSION}/src/plugin.min.js`)
    .catch(() => {});
}

export default landscapeFullscreen;
