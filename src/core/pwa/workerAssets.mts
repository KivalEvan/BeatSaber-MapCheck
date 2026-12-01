const chunkNames = ['map.worker', 'beatmap', 'workerRegistry', 'analysisService'];

export const WORKER_ASSET_CACHE = 'map-worker-chunks';
export const WORKER_ASSET_CACHE_ENTRIES = 8;
export const WORKER_ASSET_GLOBS = chunkNames.map((name) => `**/${name}-*.js`);
export const WORKER_ASSET_PATH = new RegExp(
   `/assets/(?:${chunkNames.map((name) => name.replace('.', '\\.')).join('|')})-[^/]+\\.js$`,
);
