import babel from '@rollup/plugin-babel';
import json from '@rollup/plugin-json';
import terser from '@rollup/plugin-terser';

const name = 'videojs-landscape-fullscreen';

export default {
  input: 'src/plugin.js',
  external: ['video.js'],
  plugins: [
    json(),
    babel({babelHelpers: 'bundled', presets: [['@babel/preset-env', {targets: 'ie 11'}]]})
  ],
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
