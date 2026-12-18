import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import {
  COMPLIANCE,
  GRADE_LABELS,
  GRADE_WORDS,
  MATERIALS,
  QUOTE_PRESETS,
  TUNEUP_PRESETS,
} from './copy.js';
import {
  addPhoto,
  bookAppointment,
  certificateDocument,
  createInvite,
  dispatchQueue,
  findInvite,
  getHomeBundle,
  httpError,
  listBook,
  openDatabase,
  seedIfEmpty,
  submitInspection,
} from './db.js';
import { CHECKLIST, GRADE_THRESHOLDS, RATING_POINTS, groupChecklist } from './grade.js';
import { resolveDataPaths } from './paths.js';
import { certificatePdf } from './pdf.js';
import { bookingWindows } from './windows.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const version = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')).version;

function asyncRoute(handler) {
  return (req, res, next) => {
    try {
      handler(req, res, next);
    } catch (error) {
      next(error);
    }
  };
}

function homeId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw httpError(400, 'Unknown home.');
  return id;
}

export function createApp(options = {}) {
  const { dataDir, dbPath, uploadsDir } = resolveDataPaths({
    rootDir,
    dataDir: options.dataDir,
    dbPath: options.dbPath,
    uploadsDir: options.uploadsDir,
  });
  const distDir = path.join(rootDir, 'dist');
  fs.mkdirSync(uploadsDir, { recursive: true });
  const db = openDatabase(dbPath);
  seedIfEmpty(db, uploadsDir);

  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, uploadsDir),
      filename: (_req, file, cb) => {
        const extensions = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };
        const ext = extensions[file.mimetype] || '.img';
        cb(null, `photo-${Date.now()}-${randomBytes(4).toString('hex')}${ext}`);
      },
    }),
    limits: { fileSize: 8 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.mimetype)) {
        const error = new Error('Upload a JPEG, PNG, WEBP, or GIF photo.');
        error.status = 400;
        cb(error);
        return;
      }
      cb(null, true);
    },
  });

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.locals.db = db;
  app.locals.dataDir = dataDir;
  app.locals.uploadsDir = uploadsDir;

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    const row = db.prepare('SELECT COUNT(*) AS homes FROM homes').get();
    res.status(200).json({
      ok: true,
      service: 'roofpass',
      version,
      homes: row.homes,
      time: new Date().toISOString(),
    });
  });

  app.get('/api/meta', (_req, res) => {
    const agency = db.prepare('SELECT id, name, area, phone, email FROM agencies ORDER BY id LIMIT 1').get();
    const partner = db.prepare('SELECT id, name, area, phone, email, note FROM partners ORDER BY id LIMIT 1').get();
    res.json({
      workingTitle: 'RoofPass',
      titleNote: 'Working title — rename anytime',
      version,
      agency,
      partner,
      checklist: CHECKLIST,
      groups: groupChecklist(),
      materials: MATERIALS,
      tuneupPresets: TUNEUP_PRESETS,
      quotePresets: QUOTE_PRESETS,
      compliance: COMPLIANCE,
      gradeLabels: GRADE_LABELS,
      gradeWords: GRADE_WORDS,
      thresholds: GRADE_THRESHOLDS,
      ratingPoints: RATING_POINTS,
    });
  });

  app.get('/api/booking-windows', (_req, res) => {
    res.json({ windows: bookingWindows() });
  });

  app.get('/api/homes', (req, res) => {
    const grade = typeof req.query.grade === 'string' ? req.query.grade : '';
    const urgency = typeof req.query.urgency === 'string' ? req.query.urgency : '';
    res.json(listBook(db, { grade, urgency }));
  });

  app.get('/api/dispatch', (_req, res) => {
    res.json({ queue: dispatchQueue(db) });
  });

  app.get('/api/invites/:token', (req, res) => {
    const bundle = findInvite(db, req.params.token);
    if (!bundle) {
      res.status(404).json({ error: 'Invite not found.' });
      return;
    }
    res.json(bundle);
  });

  app.get('/api/homes/:id', asyncRoute((req, res) => {
    const bundle = getHomeBundle(db, homeId(req.params.id));
    if (!bundle) throw httpError(404, 'Home not found');
    res.json(bundle);
  }));

  app.post('/api/invites', asyncRoute((req, res) => {
    const created = createInvite(db, req.body || {});
    const origin = `${req.protocol}://${req.get('host')}`;
    res.status(201).json({ ...created, inviteUrl: `${origin}${created.invitePath}` });
  }));

  app.post('/api/homes/:id/appointments', asyncRoute((req, res) => {
    const bundle = bookAppointment(db, homeId(req.params.id), req.body || {});
    res.status(201).json(bundle);
  }));

  app.post('/api/inspections', asyncRoute((req, res) => {
    const bundle = submitInspection(db, req.body || {});
    res.status(201).json(bundle);
  }));

  app.get('/api/homes/:id/certificate', asyncRoute((req, res) => {
    const document = certificateDocument(db, homeId(req.params.id));
    if (!document) throw httpError(404, 'No Roof Health Certificate on file yet.');
    res.json(document);
  }));

  app.get('/api/homes/:id/certificate.pdf', asyncRoute((req, res) => {
    const document = certificateDocument(db, homeId(req.params.id));
    if (!document) throw httpError(404, 'No Roof Health Certificate on file yet.');
    const pdf = certificatePdf(document);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="Roof-Health-Certificate-${document.number}.pdf"`);
    res.send(pdf);
  }));

  app.post('/api/homes/:id/photos', upload.single('photo'), asyncRoute((req, res) => {
    try {
      if (!req.file) throw httpError(400, 'Choose a photo to upload.');
      const photo = addPhoto(db, homeId(req.params.id), {
        filename: req.file.filename,
        kind: req.body?.kind,
        caption: req.body?.caption,
      });
      res.status(201).json({ photo });
    } catch (error) {
      if (req.file) fs.unlink(req.file.path, () => {});
      throw error;
    }
  }));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  app.use('/uploads', express.static(uploadsDir, { index: false, fallthrough: false }));

  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir, { index: 'index.html' }));
  }

  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
    const indexFile = path.join(distDir, 'index.html');
    if (fs.existsSync(indexFile)) {
      res.sendFile(indexFile);
      return;
    }
    res.status(503).type('html').send(
      '<!doctype html><meta charset="utf-8"><title>RoofPass</title><p>RoofPass frontend is not built yet. From the project folder, run npm run build.</p>',
    );
  });

  app.use((err, req, res, _next) => {
    if (req.file) fs.unlink(req.file.path, () => {});
    const status = err.status || (err.type === 'entity.parse.failed' ? 400 : err.code === 'LIMIT_FILE_SIZE' ? 400 : 500);
    if (status >= 500) console.error(err);
    let message = 'Something went wrong on the server.';
    if (err.code === 'LIMIT_FILE_SIZE') message = 'Photos need to be under 8 MB.';
    else if (status < 500) message = err.message;
    res.status(status).json({ error: message });
  });

  return app;
}
