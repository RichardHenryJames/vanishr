// MapLibre GL 6 loads its tile parser from a separate module worker. Bundlers cannot be relied on to resolve it,
// so the file is served as a static asset (`/vendor/maplibre-gl-worker.mjs`, see src/features/discovery/map/maplibre.ts).
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = path.dirname(require.resolve('maplibre-gl/package.json'));
const source = path.join(pkg, 'dist', 'maplibre-gl-worker.mjs');
if (!existsSync(source)) throw new Error(`MapLibre worker not found at ${source}`);
const out = path.join(root, 'public', 'vendor');
mkdirSync(out, { recursive: true });
copyFileSync(source, path.join(out, 'maplibre-gl-worker.mjs'));
