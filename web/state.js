// What the app knows right now. Every part of the page reads and changes this
// one object; what is kept between visits goes through store.js.
import { DEFAULT_SHOW } from '../src/scenes/options.js';

export const $ = (id) => document.getElementById(id);
export const FPS = 30;

export const state = {
  airports: null,
  landDots: null,
  all: [], // the flights in use: your own, or the samples until you add some
  mine: [], // your own flights, saved on this device only
  showing: null, // a flight to jump to after the next rebuild
  fileSize: 'balanced',
  world: null,
  sample: [], // the flights shown until you add your own
  look: 'earth',
  color: '', // a preset name; empty means the look's own colors
  colors: {}, // single colors changed by hand, like { route: '#ff0055' }
  theme: 'dark',
  marker: 'plane',
  format: 'reel',
  camera: 'route',
  speed: '1',
  show: { ...DEFAULT_SHOW },
  t: 0,
  playing: false,
  ready: false,
  size: [1920, 1080],
  exporting: false,
};
