# videojs-landscape-fullscreen

Fullscreen control for [Video.js](https://videojs.org) players on phones and tablets:

- Rotate to landscape to enter fullscreen, and back to portrait to leave it
- Always enter fullscreen in landscape mode, even if the device is in portrait mode

Works with Video.js 5, 6, 7, 8 and 10. The plugin does nothing in desktop browsers.

## Installation

```sh
npm install --save videojs-landscape-fullscreen
```

## Plugin Options

### Default options

```js
{
  fullscreen: {
    enterOnRotate: true,         // Enter fullscreen mode on rotating the device in landscape, while the video is playing
    exitOnRotate: true,          // Exit fullscreen mode on rotating the device in portrait
    alwaysInLandscapeMode: true, // Always enter fullscreen in landscape mode even when device is in portrait mode
    iOS: true                    // Whether to use fake fullscreen on iOS (needed for displaying player controls instead of system controls)
  }
};
```

### Browsers

The video is shown in landscape everywhere, whether the viewer rotates the device or taps the fullscreen button in portrait. What differs is how much of the screen the browser gives up for it:

| Browser | Rotating to landscape | Fullscreen button in portrait |
| --- | --- | --- |
| Chrome, Edge, Samsung Internet and Opera on Android | Fullscreen | Fullscreen |
| Firefox on Android | Fullscreen after a tap | Fullscreen |
| Safari and other browsers on iPad | Fullscreen after a tap | Fullscreen |
| Safari and other browsers on iPhone | Fills the window, without toolbars after a swipe up | Fills the window, without toolbars after a swipe up |

- **Fullscreen after a tap**: these browsers only go fullscreen in response to a tap, and a tap that is simulated by a script does not count. The player fills the browser window until the viewer taps anywhere on it. If the last tap was less than about five seconds before rotating, such as on the play button, the player is fullscreen right away.
- **Fills the window, without toolbars after a swipe up**: Safari on iPhone has no fullscreen for anything but its own video player. It does hide its toolbars when the viewer swipes up on a page that scrolls, so the page can scroll behind the player and is put back afterwards. A page on the home screen has no toolbars to begin with.

Where the browser cannot turn the screen to landscape, the plugin turns the player. This is the case on iPhone and iPad, on tablets where Android 16 or later ignores the request, in Firefox for Android before version 144, and in many apps that open links by themselves. Touches are translated along with it, so that the time slider and menus work as usual. It also works while the rotation of the device is locked.

With `iOS: false`, rotating an iPhone or iPad does not enter fullscreen, and the fullscreen button on iPhone opens the system's player.

In browsers without the [Popover API](https://caniuse.com/mdn-api_htmlelement_popover), such as Safari 16, a player inside an element with a CSS `transform` or `filter` can only fill that element, not the window. Keep the player out of such elements to support them.

On iPadOS 26, the system keeps the outermost corner of a window that can be resized for itself. With Video.js 5 to 8, that covers part of the fullscreen button in landscape, and of the play button of a player that is turned. The rest of the button works, and so does rotating back.

When Android has turned the screen to landscape, the browser no longer reports rotation, so the viewer leaves fullscreen with the button or the back gesture.

## Usage with Video.js 10

Video.js 10 has no plugin system. Pass the player to the function that this package exports instead. It returns a function that disconnects the player.

### HTML

```html
<video-player>
  <video-skin>
    <video src="movie.mp4" playsinline></video>
  </video-skin>
</video-player>
```

```js
import '@videojs/html/video/player';
import '@videojs/html/video/skin';
import landscapeFullscreen from 'videojs-landscape-fullscreen';

const disconnect = landscapeFullscreen(document.querySelector('video-player'), {
  fullscreen: {
    enterOnRotate: true,
    exitOnRotate: true,
    alwaysInLandscapeMode: true,
    iOS: true
  }
});

// Before removing the player from the page
disconnect();
```

### React

Pass the store that `usePlayer()` returns, in a component inside the player:

```jsx
import { useEffect } from 'react';
import { createPlayer } from '@videojs/react';
import { Video, VideoSkin, videoFeatures } from '@videojs/react/video';
import '@videojs/react/video/skin.css';
import landscapeFullscreen from 'videojs-landscape-fullscreen';

const { Player, usePlayer } = createPlayer({ features: videoFeatures });

function LandscapeFullscreen() {
  const store = usePlayer();

  useEffect(() => landscapeFullscreen(store), [store]);

  return null;
}

export default function App() {
  return (
    <Player>
      <VideoSkin>
        <Video src="movie.mp4" playsInline />
      </VideoSkin>
      <LandscapeFullscreen />
    </Player>
  );
}
```

### CDN

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/@videojs/cdn@10.10.0/video.js"></script>
<script src="https://cdn.jsdelivr.net/npm/videojs-landscape-fullscreen@13"></script>
<script type="module">
  await customElements.whenDefined('video-player');

  videojsLandscapeFullscreen(document.querySelector('video-player'));
</script>
```

If you use the `orientationLockFeature` of Video.js 10, it takes the place of `alwaysInLandscapeMode`.

## Usage with Video.js 5 to 8

To include videojs-landscape-fullscreen on your website or web application, use any of the following methods.

### React

```js
import React, { Component } from 'react'
import videojs from 'video.js'
import 'video.js/dist/video-js.css'

// initialize video.js plugins
import 'videojs-youtube'
import 'videojs-landscape-fullscreen'

class Player extends Component {
  componentDidMount() {
    // instantiate Video.js
    this.player = videojs(this.videoNode, this.props, function onPlayerReady() {
      console.log('onPlayerReady', this)
    })
    
    // configure plugins
    this.player.landscapeFullscreen({
      fullscreen: {
        enterOnRotate: true,
        exitOnRotate: true,
        alwaysInLandscapeMode: true,
        iOS: true
      }
    })
  }

  // destroy player on unmount
  componentWillUnmount() {
    if (this.player) {
      this.player.dispose()
    }
  }

  // wrap the player in a div with a `data-vjs-player` attribute
  // so videojs won't create additional wrapper in the DOM
  // see https://github.com/videojs/video.js/pull/3856
  render() {
    return (
      <div>
        <div data-vjs-player>
          <video ref={node => (this.videoNode = node)} className="video-js" />
        </div>
      </div>
    )
  }
}

export default Player
```

```js
import React from 'react'
import Player from '../components/Player'

// Or Use React-Hooks
export default class Index extends React.Component {
  render() {
    const videoJsOptions = {
      techOrder: ['youtube'],
      autoplay: false,
      controls: true,
      sources: [
        {
          src: 'https://www.youtube.com/watch?v=D8Ymd-OCucs',
          type: 'video/youtube',
        },
      ],
    }

    return <Player {...videoJsOptions} />
  }
}
```

### `<script>` Tag

This is the simplest case. Get the script in whatever way you prefer and include the plugin _after_ you include [video.min.js](https://www.jsdelivr.com/package/npm/video.js?path=dist), so that the `videojs` global is available.

```html
<script src="//path/to/video.min.js"></script>
<script src="//path/to/videojs-landscape-fullscreen.min.js"></script>
<script>
  var player = videojs('some-player-id');

  player.landscapeFullscreen();
</script>
```

### Browserify/CommonJS

When using with Browserify, install videojs-landscape-fullscreen via npm and `require` the plugin as you would any other module.

```js
var videojs = require('video.js');

// The actual plugin function is exported by this module, but it is also
// attached to the `Player.prototype`; so, there is no need to assign it
// to a variable.
require('videojs-landscape-fullscreen');

var player = videojs('some-player-id');

player.landscapeFullscreen();
```

### RequireJS/AMD

When using with RequireJS (or another AMD library), get the script in whatever way you prefer and `require` the plugin as you normally would:

```js
require(['video.js', 'videojs-landscape-fullscreen'], function(videojs) {
  var player = videojs('some-player-id');

  player.landscapeFullscreen();
});
```

## Pull Requests

Feel free to open pull requests as long as there are no major changes in api surface area.
