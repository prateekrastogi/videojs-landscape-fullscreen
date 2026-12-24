# Changelog

## 13.0.4

### Fixed

- In Safari 26 and older, a player inside an element with a CSS `transform` or `filter` kept the size of that element instead of covering the window.

## 13.0.3

### Added

- The fullscreen button shows the video in landscape on iPhone and iPad as well when the device is held in portrait. iOS does not let a page turn the screen, so the plugin turns the player, along with its touch controls and menus. The same goes for Android where the screen does not turn: on tablets where Android 16 or later ignores the request, in Firefox before version 144, and in many apps that open links by themselves. `alwaysInLandscapeMode: false` turns this off.
- After rotating to landscape on iPad and in Firefox for Android, where the player could only fill the browser window, a tap on the player now makes it truly fullscreen.
- On iPhone, which has no fullscreen for web pages, a swipe up on the player hides Safari's toolbars, so that it covers the screen.
- Rotating to landscape works in Android apps that show web pages without letting them go fullscreen.

### Fixed

- A player inside an element with a CSS `transform`, `filter`, `overflow` or `z-index` could not cover the window, or had parts of the page lying over it.

## 13.0.1

### Fixed

- With Video.js 5 to 8, a page's header could stay on top of a player that fills the window, as it does on iPhone.
- Starting the plugin threw an error in browsers without `Object.assign`, such as Chrome 44 and Safari 8. This was new in 13.0.0.

## 13.0.0

### Added

- Support for Video.js 10, for its HTML player elements, React player and CDN build. Video.js 10 has no plugin system, so pass the player to the plugin instead: `landscapeFullscreen(player, options)`.
- Rotating to landscape now also works where the browser only allows fullscreen after a tap, such as Safari on iPad and Firefox for Android. The player fills the browser window there.
- iPads that identify themselves as a Mac, which is the default, are recognized with every Video.js version, and so are Android tablets that request the desktop site.
- Type definitions.
- The plugin returns a function that disconnects it from the player.

### Fixed

- Opening fullscreen in portrait threw an error in Safari 16.4 and later, which cannot lock the screen.
- With several players on a page, rotating only worked for the last one.
- The plugin replaced the page's own `screen.orientation.onchange` handler, and on Android never stopped listening after the player was disposed.
- Tablets that are built to be held in landscape entered and left fullscreen the wrong way around.
- Requests that the browser refuses no longer end up as unhandled errors.
- Disposing a player that fills the window no longer leaves the page unable to scroll.
- The iOS option kept working only until the player loaded a source that needs another tech.
- Importing the package in Node.js, for example for server-side rendering, threw an error.
- `require('videojs-landscape-fullscreen')` works again.
- The deprecation warning of Video.js 8 about `videojs.mergeOptions`.

### Changed

- The package has separate builds for `import`, `require()` and `<script>`, instead of pointing at its source code. The files in `src` and `dist/videojs-landscape-fullscreen.min.js` are still where they were.
- There are no dependencies left; `global` was the only one.
- The undocumented `screen.lockOrientationUniversal()` is gone.
