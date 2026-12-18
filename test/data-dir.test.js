import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { createApp } from '../server/app.js';
import { resolveDataPaths } from '../server/paths.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('data directory', () => {
  it('uses ./data when DATA_DIR is unset', () => {
    const rootDir = '/srv/roofpass';
    const paths = resolveDataPaths({
      rootDir,
      env: { ROOFPASS_DB: '/var/roofpass/roofpass.sqlite', ROOFPASS_UPLOADS: '/var/roofpass/uploads' },
    });
    assert.equal(paths.dataDir, path.join(rootDir, 'data'));
    assert.equal(paths.dbPath, path.join(rootDir, 'data', 'roofpass.sqlite'));
    assert.equal(paths.uploadsDir, path.join(rootDir, 'data', 'uploads'));
  });

  it('treats a blank DATA_DIR as unset', () => {
    const rootDir = '/srv/roofpass';
    const paths = resolveDataPaths({ rootDir, env: { DATA_DIR: '   ' } });
    assert.equal(paths.dataDir, path.join(rootDir, 'data'));
  });

  it('keeps the database and uploads under DATA_DIR', () => {
    const paths = resolveDataPaths({ rootDir: '/srv/roofpass', env: { DATA_DIR: '/tmp/rp-data' } });
    assert.equal(paths.dataDir, '/tmp/rp-data');
    assert.equal(paths.dbPath, '/tmp/rp-data/roofpass.sqlite');
    assert.equal(paths.uploadsDir, '/tmp/rp-data/uploads');
  });

  it('starts on ./data when DATA_DIR is unset, even if a disk path is in the environment', () => {
    const saved = {
      DATA_DIR: process.env.DATA_DIR,
      ROOFPASS_DB: process.env.ROOFPASS_DB,
      ROOFPASS_UPLOADS: process.env.ROOFPASS_UPLOADS,
    };
    delete process.env.DATA_DIR;
    process.env.ROOFPASS_DB = '/var/roofpass/roofpass.sqlite';
    process.env.ROOFPASS_UPLOADS = '/var/roofpass/uploads';
    const app = createApp();
    try {
      assert.equal(app.locals.dataDir, path.join(rootDir, 'data'));
      assert.equal(fs.existsSync('/var/roofpass'), false);
      const row = app.locals.db.prepare('SELECT COUNT(*) AS homes FROM homes').get();
      assert.equal(row.homes >= 1, true);
    } finally {
      app.locals.db.close();
      for (const key of Object.keys(saved)) {
        if (saved[key] === undefined) delete process.env[key];
        else process.env[key] = saved[key];
      }
    }
  });

  it('starts a seeded service under DATA_DIR', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'roofpass-data-dir-'));
    const saved = process.env.DATA_DIR;
    process.env.DATA_DIR = dir;
    let app;
    let server;
    try {
      app = createApp();
      assert.equal(app.locals.dataDir, dir);
      assert.equal(fs.existsSync(path.join(dir, 'roofpass.sqlite')), true);
      assert.equal(fs.existsSync(path.join(dir, 'uploads')), true);
      server = app.listen(0, '127.0.0.1');
      await new Promise((resolve) => server.once('listening', resolve));
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/health`);
      const body = await response.json();
      assert.equal(response.status, 200);
      assert.equal(body.ok, true);
      assert.equal(body.service, 'roofpass');
      assert.equal(body.homes, 5);
    } finally {
      if (server) await new Promise((resolve) => server.close(resolve));
      try { app?.locals.db.close(); } catch { /* already closed */ }
      if (saved === undefined) delete process.env.DATA_DIR;
      else process.env.DATA_DIR = saved;
      await rm(dir, { recursive: true, force: true });
    }
  });
});
