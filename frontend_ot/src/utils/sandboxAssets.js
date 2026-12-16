import paintingUrl from '../assets/sandbox/painting.jpg?inline';
import coinUrl from '../assets/sandbox/coin.jpg?inline';
import telescopeUrl from '../assets/sandbox/telescope.jpg?inline';
import studentUrl from '../assets/sandbox/student.jpg?inline';
import tigerUrl from '../assets/sandbox/tiger.jpg?inline';
import snowLeopardUrl from '../assets/sandbox/snow-leopard.jpg?inline';
import redPandaUrl from '../assets/sandbox/red-panda.jpg?inline';
import rhinoUrl from '../assets/sandbox/rhino.jpg?inline';
import elephantUrl from '../assets/sandbox/elephant.jpg?inline';
import turtleUrl from '../assets/sandbox/turtle.jpg?inline';

/**
 * Offline bundled sandbox image assets inlined as Data URIs so Web preview iframes
 * render local relative filenames cleanly with zero outbound network calls.
 */
export const SANDBOX_ASSETS = {
  'painting.jpg': {
    filename: 'painting.jpg',
    label: 'Ancient Painting',
    category: 'museum',
    dimensions: '450x600',
    alt: 'Historical landscape painting',
    dataUri: paintingUrl
  },
  'coin.jpg': {
    filename: 'coin.jpg',
    label: 'Ancient Coin',
    category: 'museum',
    dimensions: '480x600',
    alt: 'Ancient embossed gold coin',
    dataUri: coinUrl
  },
  'telescope.jpg': {
    filename: 'telescope.jpg',
    label: 'Historic Telescope',
    category: 'museum',
    dimensions: '450x600',
    alt: 'Vintage brass telescope',
    dataUri: telescopeUrl
  },
  'student.jpg': {
    filename: 'student.jpg',
    label: 'Student Profile Photo',
    category: 'profile',
    dimensions: '400x500',
    alt: 'Student profile portrait',
    dataUri: studentUrl
  },
  'tiger.jpg': {
    filename: 'tiger.jpg',
    label: 'Bengal Tiger',
    category: 'wildlife',
    dimensions: '480x360',
    alt: 'Bengal Tiger in forest',
    dataUri: tigerUrl
  },
  'snow-leopard.jpg': {
    filename: 'snow-leopard.jpg',
    label: 'Snow Leopard',
    category: 'wildlife',
    dimensions: '480x360',
    alt: 'Snow Leopard in alpine mountains',
    dataUri: snowLeopardUrl
  },
  'red-panda.jpg': {
    filename: 'red-panda.jpg',
    label: 'Red Panda',
    category: 'wildlife',
    dimensions: '480x360',
    alt: 'Red Panda in bamboo forest',
    dataUri: redPandaUrl
  },
  'rhino.jpg': {
    filename: 'rhino.jpg',
    label: 'Indian Rhinoceros',
    category: 'wildlife',
    dimensions: '480x360',
    alt: 'Indian Rhinoceros in grassland',
    dataUri: rhinoUrl
  },
  'elephant.jpg': {
    filename: 'elephant.jpg',
    label: 'Asian Elephant',
    category: 'wildlife',
    dimensions: '480x360',
    alt: 'Asian Elephant in forest clearing',
    dataUri: elephantUrl
  },
  'turtle.jpg': {
    filename: 'turtle.jpg',
    label: 'Green Sea Turtle',
    category: 'wildlife',
    dimensions: '480x360',
    alt: 'Green Sea Turtle swimming underwater',
    dataUri: turtleUrl
  }
};

export const SANDBOX_ASSET_ALIASES = {
  'ancient-painting.jpg': 'painting.jpg',
  'ancient-coin.jpg': 'coin.jpg',
  'historic-telescope.jpg': 'telescope.jpg',
  'avatar.jpg': 'student.jpg',
  'profile.jpg': 'student.jpg',
  'bengal-tiger.jpg': 'tiger.jpg',
  'snow_leopard.jpg': 'snow-leopard.jpg',
  'snowleopard.jpg': 'snow-leopard.jpg',
  'leopard.jpg': 'snow-leopard.jpg',
  'red_panda.jpg': 'red-panda.jpg',
  'redpanda.jpg': 'red-panda.jpg',
  'panda.jpg': 'red-panda.jpg',
  'rhinoceros.jpg': 'rhino.jpg',
  'indian-rhino.jpg': 'rhino.jpg',
  'indian-rhinoceros.jpg': 'rhino.jpg',
  'asian-elephant.jpg': 'elephant.jpg',
  'sea-turtle.jpg': 'turtle.jpg',
  'sea_turtle.jpg': 'turtle.jpg'
};

export const SANDBOX_ASSET_LIST = Object.values(SANDBOX_ASSETS);

const URI_SCHEME_RE = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

/**
 * Resolves a local relative asset path (e.g. `painting.jpg`, `./assets/student.jpg`)
 * to its canonical key in SANDBOX_ASSETS. Never resolves external HTTP/HTTPS/scheme URIs.
 */
export function resolveSandboxAssetKey(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || URI_SCHEME_RE.test(trimmed)) return null;

  const withoutQuery = trimmed.split(/[?#]/)[0];
  const normalized = withoutQuery.replace(/\\/g, '/').replace(/^(\.\/|\/)+/, '');
  const rawBasename = normalized.split('/').pop().toLowerCase();
  if (!rawBasename) return null;
  const basename = rawBasename.endsWith('.jpeg')
    ? `${rawBasename.slice(0, -5)}.jpg`
    : rawBasename;

  if (Object.prototype.hasOwnProperty.call(SANDBOX_ASSETS, basename)) {
    return basename;
  }
  const alias = SANDBOX_ASSET_ALIASES[basename];
  return alias && Object.prototype.hasOwnProperty.call(SANDBOX_ASSETS, alias) ? alias : null;
}

/**
 * Resolves a local relative filename to its bundled data URI, or returns null.
 */
export function resolveSandboxAssetUri(rawUrl) {
  const key = resolveSandboxAssetKey(rawUrl);
  return key ? SANDBOX_ASSETS[key].dataUri : null;
}

/**
 * Flat filename -> dataUri map (including aliases and .jpeg variants) for lightweight iframe runtime lookups.
 */
export const SANDBOX_RUNTIME_ASSET_MAP = (() => {
  const map = Object.create(null);
  for (const [key, entry] of Object.entries(SANDBOX_ASSETS)) {
    map[key] = entry.dataUri;
    if (key.endsWith('.jpg')) {
      map[`${key.slice(0, -4)}.jpeg`] = entry.dataUri;
    }
  }
  for (const [alias, target] of Object.entries(SANDBOX_ASSET_ALIASES)) {
    if (SANDBOX_ASSETS[target]) {
      map[alias] = SANDBOX_ASSETS[target].dataUri;
      if (alias.endsWith('.jpg')) {
        map[`${alias.slice(0, -4)}.jpeg`] = SANDBOX_ASSETS[target].dataUri;
      }
    }
  }
  return map;
})();
