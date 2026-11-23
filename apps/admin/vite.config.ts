// The admin is a local tool (docs/ARCHITECTURE.md, section 5.2): it runs on Vite's dev server, which also reads and
// saves walk-data/zone-data.json for it. Publishing is a git commit plus a walker rebuild.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const ZONE_DATA = path.resolve(import.meta.dirname, '../../walk-data/zone-data.json');

// GET /api/zone-data returns the file; PUT replaces it with the body. The admin checks the data against the registered
// zones and formats it (formatZoneData) before saving, so this only makes sure it is a GeoJSON FeatureCollection.
function zoneDataEndpoint(): Plugin {
  return {
    name: 'sound-walk-zone-data',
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
// play that zone, and answers whether a page was there to hear it. GET says this is the Sound Walk server.
function previewZoneEndpoint(): Plugin {
  return {
    name: 'sound-walk-preview-zone',
    configureServer(server) {
      const waiting = new Map<string, () => void>();
      server.ws.on('sound-walk:preview-ack', ({ id }: { id: string }) => waiting.get(id)?.());
      server.middlewares.use('/api/preview-zone', (req, res) => {
        const reply = (status: number, body: unknown) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(body));
        };
        if (req.method === 'GET') {
          reply(200, { soundWalk: true });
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
          server.ws.send('sound-walk:preview-zone', { id, zone });
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), zoneDataEndpoint(), previewZoneEndpoint()],
  build: {
    rolldownOptions: {
      input: {
        main: path.resolve(import.meta.dirname, 'index.html'),
        preview: path.resolve(import.meta.dirname, 'preview.html'),
      },
    },
  },
});
