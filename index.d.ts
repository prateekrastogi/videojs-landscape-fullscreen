declare namespace landscapeFullscreen {
  interface Options {
    fullscreen?: {
      /** Enter fullscreen on rotating the device to landscape while playing. Default: `true`. */
      enterOnRotate?: boolean;
      /** Leave fullscreen on rotating the device back to portrait. Default: `true`. */
      exitOnRotate?: boolean;
      /** Show fullscreen in landscape when it is entered in portrait, by turning the screen or else the player. Default: `true`. */
      alwaysInLandscapeMode?: boolean;
      /** Fill the window on iOS instead of using the system's fullscreen player. Default: `true`. */
      iOS?: boolean;
    };
  }

  const VERSION: string;
}

/**
 * Connect a player.
 *
 * With Video.js 5 to 8, importing this package also registers it as the plugin
 * `player.landscapeFullscreen(options)`.
 *
 * @param player A Video.js player, or the player element or store of Video.js 10.
 * @returns A function that disconnects the player.
 */
declare function landscapeFullscreen(player: object, options?: landscapeFullscreen.Options): () => void;

export = landscapeFullscreen;
