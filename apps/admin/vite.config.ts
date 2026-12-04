// The admin is a local tool (docs/ARCHITECTURE.md, section 5.2): it runs on Vite's dev server, which also reads and
// saves walk-data/zone-data.json for it. Publishing is a git commit plus a walker rebuild.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const ZONE_DATA = path.resolve(import.meta.dirname, '../../walk-data/zone-data.json');
const SAMPLE_PACKS = path.resolve(import.meta.dirname, '../../packages/walk/samples');
const SHIPPED_SAMPLES = path.resolve(import.meta.dirname, '../../packages/walk/src/samples/sampleFiles.ts');
const COPY_SAMPLES = path.resolve(import.meta.dirname, '../../packages/walk/scripts/copy-web-assets.js');

// GET /api/zone-data returns the file; PUT replaces it with the body. The admin checks the data against the registered
// zones and formats it (formatZoneData) before saving, so this only makes sure it is a GeoJSON FeatureCollection.
function zoneDataEndpoint(): Plugin {
  return {
    name: 'ardsley-park-sound-walk-zone-data',
    configureServer(server) {
      server.middlewares.use('/api/zone-data', (req, res) => {
        const reply = (status: number, body: string, type = 'text/plain') => {
          res.statusCode = status;
          res.setHeader('Content-Type', type);
          res.end(body);
        };
        if (req.method === 'GET') {
          reply(200, fs.readFileSync(ZONE_DATA, 'utf8'), 'application/json');
          return;
        }
        if (req.method !== 'PUT') {
          reply(405, 'GET or PUT');
          return;
        }
        let body = '';
        req.setEncoding('utf8');
        req.on('data', (chunk: string) => (body += chunk));
        req.on('end', () => {
          try {
            const json = JSON.parse(body);
            if (json?.type !== 'FeatureCollection' || !Array.isArray(json.features))
              throw new Error('not a FeatureCollection');
            // Written next to the file and renamed over it, so a failed write can't leave half a file.
            const temp = `${ZONE_DATA}.tmp`;
            fs.writeFileSync(temp, body);
            fs.renameSync(temp, ZONE_DATA);
            server.config.logger.info(`[admin] saved ${path.relative(process.cwd(), ZONE_DATA)}`, { timestamp: true });
            reply(204, '');
          } catch (err) {
            reply(400, String((err as Error).message ?? err));
          }
        });
      });
    },
  };
}

// POST /api/preview-zone { zone } (scripts/preview-zone.mjs, Ctrl+Shift+B in VS Code) tells an open zone preview page to
// play that zone, and answers whether a page was there to hear it. GET says this is the Ardsley Park Sound Walk server.
function previewZoneEndpoint(): Plugin {
  return {
    name: 'ardsley-park-sound-walk-preview-zone',
    configureServer(server) {
      const waiting = new Map<string, () => void>();
      server.ws.on('ardsley-park-sound-walk:preview-ack', ({ id }: { id: string }) => waiting.get(id)?.());
      server.middlewares.use('/api/preview-zone', (req, res) => {
        const reply = (status: number, body: unknown) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(body));
        };
        if (req.method === 'GET') {
          reply(200, { ardsleyParkSoundWalk: true });
          return;
        }
        if (req.method !== 'POST') {
          reply(405, { error: 'GET or POST' });
          return;
        }
        let body = '';
        req.setEncoding('utf8');
        req.on('data', (chunk: string) => (body += chunk));
        req.on('end', () => {
          let zone: unknown;
          try {
            zone = JSON.parse(body).zone;
          } catch {
            reply(400, { error: 'not JSON' });
            return;
          }
          if (zone !== null && (typeof zone !== 'string' || !/^[a-z0-9-]+$/.test(zone))) {
            reply(400, { error: 'bad zone id' });
            return;
          }
          const id = randomUUID();
          const done = (open: boolean) => {
            clearTimeout(timer);
            waiting.delete(id);
            reply(200, { open });
          };
          const timer = setTimeout(() => done(false), 400);
          waiting.set(id, () => done(true));
          server.ws.send('ardsley-park-sound-walk:preview-zone', { id, zone });
        });
      });
    },
  };
}

// Every sample in packages/walk/samples, not just the ones that ship, for the zone preview's keyboard: GET
// /api/sample-packs lists the packs ({ pack: [file, …] }), and /api/sample-packs/<pack>/<file> is a file.
const PACK_NAME = /^[a-z0-9_]+$/;
const SAMPLE_FILE = /^[a-z0-9_-]+\.(wav|mp3|m4a)$/;
const AUDIO_TYPES: Record<string, string> = { wav: 'audio/wav', mp3: 'audio/mpeg', m4a: 'audio/mp4' };

function samplePacksEndpoint(): Plugin {
  return {
    name: 'ardsley-park-sound-walk-sample-packs',
    configureServer(server) {
      server.middlewares.use('/api/sample-packs', (req, res) => {
        const reply = (status: number, body: string | Buffer, type = 'text/plain') => {
          res.statusCode = status;
          res.setHeader('Content-Type', type);
          res.end(body);
        };
        if (req.method !== 'GET') {
          reply(405, 'GET');
          return;
        }
        const parts = (req.url ?? '/').split('?')[0].split('/').filter(Boolean);
        if (parts.length === 0) {
          const packs: Record<string, string[]> = {};
          for (const entry of fs.readdirSync(SAMPLE_PACKS, { withFileTypes: true })) {
            if (!entry.isDirectory() || !PACK_NAME.test(entry.name)) continue;
            packs[entry.name] = fs
              .readdirSync(path.join(SAMPLE_PACKS, entry.name))
              .filter((file) => SAMPLE_FILE.test(file))
              .sort();
          }
          reply(200, JSON.stringify(packs), 'application/json');
          return;
        }
        const [pack, file] = parts;
        if (parts.length !== 2 || !PACK_NAME.test(pack) || !SAMPLE_FILE.test(file)) {
          reply(404, 'not a sample');
          return;
        }
        const full = path.join(SAMPLE_PACKS, pack, file);
        if (!fs.existsSync(full)) {
          reply(404, 'no such sample');
          return;
        }
        reply(200, fs.readFileSync(full), AUDIO_TYPES[file.split('.').pop()!]);
      });
    },
  };
}

// The shipped samples in public/samples follow packages/walk's list of them (sampleFiles.ts, which
// `npm run ship-samples -w @ardsley-park-sound-walk/walk` writes): copied as the server or a build starts, and again whenever the
// list changes, then the server restarts, since it doesn't see files that appear in public/ while it runs.
function shippedSamples(): Plugin {
  const copy = () => {
    execFileSync(process.execPath, [COPY_SAMPLES, path.resolve(import.meta.dirname, 'public')]);
  };
  return {
    name: 'ardsley-park-sound-walk-shipped-samples',
    buildStart: copy,
    configureServer(server) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      server.watcher.add(SHIPPED_SAMPLES);
      server.watcher.on('change', (file) => {
        if (path.resolve(file) !== SHIPPED_SAMPLES) return;
        // ship-samples writes sampleFiles.ts and then sampleFiles.native.ts: act once both are written.
        clearTimeout(timer);
        timer = setTimeout(() => {
          copy();
          server.config.logger.info('Shipped samples changed: copied them to public/samples, restarting.');
          void server.restart();
        }, 300);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), zoneDataEndpoint(), previewZoneEndpoint(), samplePacksEndpoint(), shippedSamples()],
  build: {
    rolldownOptions: {
      input: {
        main: path.resolve(import.meta.dirname, 'index.html'),
        preview: path.resolve(import.meta.dirname, 'preview.html'),
      },
    },
  },
});
