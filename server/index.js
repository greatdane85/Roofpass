import { createApp } from './app.js';

const port = Number(process.env.PORT || 8787);
const app = createApp();
const server = app.listen(port, '0.0.0.0', () => {
  console.log(`RoofPass listening on 0.0.0.0:${port}`);
  console.log(`RoofPass data ${app.locals.dataDir}`);
});

function shutdown() {
  server.close(() => {
    try { app.locals.db.close(); } catch { /* already closed */ }
    process.exit(0);
  });
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
