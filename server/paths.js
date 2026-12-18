import path from 'node:path';

export function resolveDataPaths({ rootDir, dataDir, dbPath, uploadsDir, env = process.env } = {}) {
  const fromEnv = typeof env.DATA_DIR === 'string' ? env.DATA_DIR.trim() : '';
  const base = dataDir
    ? path.resolve(dataDir)
    : (fromEnv ? path.resolve(fromEnv) : path.join(rootDir, 'data'));
  return {
    dataDir: base,
    dbPath: dbPath ? path.resolve(dbPath) : path.join(base, 'roofpass.sqlite'),
    uploadsDir: uploadsDir ? path.resolve(uploadsDir) : path.join(base, 'uploads'),
  };
}
