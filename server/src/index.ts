import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { config } from './config.js';
import { ensureAdminUser } from './db.js';
import { startCleanupScheduler } from './cleanup.js';
import { requireAuth } from './auth.js';
import { addSseClient } from './sse.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerItemRoutes } from './routes/items.js';
import { registerShareRoutes } from './routes/shares.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

ensureAdminUser();
startCleanupScheduler();

const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL || 'info',
  },
  trustProxy: true,
  bodyLimit: Math.max(config.chunkSizeBytes + 2 * 1024 * 1024, 20 * 1024 * 1024),
});

// Parse raw binary chunks for chunked upload
app.addContentTypeParser(
  'application/octet-stream',
  { parseAs: 'buffer' },
  (_req, body, done) => {
    done(null, body);
  },
);

await app.register(cookie, {
  secret: config.sessionSecret,
});

await app.register(multipart, {
  limits: {
    fileSize: config.maxFileSizeBytes,
  },
});

app.get('/health', async () => ({
  status: 'ok',
  time: Date.now(),
}));

app.get('/api/events', { preHandler: requireAuth }, async (req, reply) => {
  reply.raw.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  reply.raw.write(`event: connected\ndata: ${JSON.stringify({ time: Date.now() })}\n\n`);
  const clientId = crypto.randomUUID();
  addSseClient(clientId, req.authUser!.id, reply);
  return reply;
});

await registerAuthRoutes(app);
await registerItemRoutes(app);
await registerShareRoutes(app);

// Serve built frontend static files if present
const webDistDir = path.resolve(__dirname, '../../web/dist');
if (fs.existsSync(webDistDir)) {
  await app.register(fastifyStatic, {
    root: webDistDir,
    prefix: '/',
    wildcard: false,
  });

  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/')) {
      return reply.code(404).send({ error: 'Not Found' });
    }
    return reply.sendFile('index.html');
  });
}

try {
  await app.listen({ port: config.port, host: config.host });
  app.log.info(`Private Cloud Clipboard listening on http://${config.host}:${config.port}`);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
