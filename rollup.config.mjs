import {transformAsync} from '@babel/core';
import json from '@rollup/plugin-json';
import terser from '@rollup/plugin-terser';

const name = 'videojs-landscape-fullscreen';

// @rollup/plugin-babel does not support Babel 8.
const babel = () => ({
  name: 'babel',
  transform: (code, filename) => filename.endsWith('.js') ? transformAsync(code, {
    filename,
    assumptions: {setSpreadProperties: true},
    presets: [['@babel/preset-env', {targets: 'ie 11'}]]
  }) : null
});

export default {
  input: 'src/plugin.js',
  external: ['video.js'],
  plugins: [json(), babel()],
  output: [
    {file: `dist/${name}.mjs`, format: 'es'},
    {file: `dist/${name}.cjs`, format: 'cjs', exports: 'default', interop: 'auto'},
    {
      file: `dist/${name}.min.js`,
      format: 'umd',
      name: 'videojsLandscapeFullscreen',
      globals: {'video.js': 'videojs'},
      plugins: [terser()]
    }
  ]
};
