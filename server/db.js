import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { AGENCY, COMPLIANCE, GRADE_LABELS, MATERIALS, PARTNER, materialLabel } from './copy.js';
import { addDaysISO, daysUntil, formatTimestamp, renewalBucket, todayISO } from './dates.js';
import { fieldDiagram } from './diagrams.js';
import { buildSeed } from './fixtures.js';
import { FLAG_RULES, calculateGrade, wearFound } from './grade.js';
import { bookingWindows } from './windows.js';

const FORBIDDEN = /\b(claims?|deductibles?|public adjusters?|attorneys?|lawsuits?|appraisals?|contingenc(?:y|ies))\b/i;

export function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function requireText(value, label, min, max) {
  const text = String(value ?? '').trim();
  if (text.length < min || text.length > max) {
    throw httpError(400, `${label} needs ${min}–${max} characters.`);
  }
  return text;
}

function clip(text, max = 96) {
  const clean = String(text).replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 3)}...`;
}

export function openDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 3000;
  `);
  migrate(db);
  return db;
}

function migrate(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS agencies (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      area TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS partners (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      area TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      note TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS homes (
      id INTEGER PRIMARY KEY,
      agency_id INTEGER NOT NULL REFERENCES agencies(id),
      partner_id INTEGER NOT NULL REFERENCES partners(id),
      homeowner_name TEXT NOT NULL,
      homeowner_email TEXT,
      homeowner_phone TEXT,
      address TEXT NOT NULL,
      city TEXT NOT NULL,
      state TEXT NOT NULL,
      zip TEXT NOT NULL,
      parish TEXT,
      material TEXT,
      roof_age_years INTEGER,
      year_installed INTEGER,
      squares REAL,
      renewal_date TEXT NOT NULL,
      status TEXT NOT NULL,
      grade TEXT,
      last_tuneup_at TEXT,
      invite_token TEXT,
      invite_sent_at TEXT,
      created_at TEXT NOT NULL,
      story TEXT
    );

    CREATE TABLE IF NOT EXISTS aerial_flags (
      id INTEGER PRIMARY KEY,
      home_id INTEGER NOT NULL REFERENCES homes(id),
      code TEXT NOT NULL,
      title TEXT NOT NULL,
      detail TEXT NOT NULL,
      status TEXT NOT NULL,
      locked INTEGER NOT NULL DEFAULT 0,
      opened_at TEXT NOT NULL,
      resolved_at TEXT,
      resolved_inspection_id INTEGER
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id INTEGER PRIMARY KEY,
      home_id INTEGER NOT NULL REFERENCES homes(id),
      window_date TEXT NOT NULL,
      slot TEXT NOT NULL,
      label TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inspections (
      id INTEGER PRIMARY KEY,
      home_id INTEGER NOT NULL REFERENCES homes(id),
      partner_id INTEGER NOT NULL REFERENCES partners(id),
      inspected_at TEXT NOT NULL,
      roof_age_years INTEGER NOT NULL,
      material TEXT NOT NULL,
      checklist_json TEXT NOT NULL,
      tuneup_json TEXT NOT NULL,
      notes TEXT,
      condition_score INTEGER NOT NULL,
      age_penalty INTEGER NOT NULL,
      adjusted_score INTEGER NOT NULL,
      grade TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS certificates (
      id INTEGER PRIMARY KEY,
      home_id INTEGER NOT NULL REFERENCES homes(id),
      inspection_id INTEGER NOT NULL REFERENCES inspections(id),
      number TEXT NOT NULL UNIQUE,
      grade TEXT NOT NULL,
      issued_at TEXT NOT NULL,
      summary TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS photos (
      id INTEGER PRIMARY KEY,
      home_id INTEGER NOT NULL REFERENCES homes(id),
      inspection_id INTEGER,
      kind TEXT NOT NULL,
      source TEXT NOT NULL,
      filename TEXT NOT NULL,
      caption TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS quotes (
      id INTEGER PRIMARY KEY,
      home_id INTEGER NOT NULL REFERENCES homes(id),
      inspection_id INTEGER,
      kind TEXT NOT NULL,
      items_json TEXT NOT NULL,
      total_cents INTEGER NOT NULL,
      summary TEXT NOT NULL,
      disclaimer TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_flags_home ON aerial_flags(home_id, status);
    CREATE INDEX IF NOT EXISTS idx_certs_home ON certificates(home_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_invite_token ON homes(invite_token) WHERE invite_token IS NOT NULL;
  `);
}

function presentHome(row, extra = {}) {
  const days = daysUntil(row.renewal_date);
  const renewalCheckDate = addDaysISO(row.renewal_date, -60);
  return {
    id: row.id,
    homeownerName: row.homeowner_name,
    email: row.homeowner_email,
    phone: row.homeowner_phone,
    address: row.address,
    city: row.city,
    state: row.state,
    zip: row.zip,
    parish: row.parish,
    material: row.material,
    materialLabel: materialLabel(row.material),
    roofAgeYears: row.roof_age_years,
    yearInstalled: row.year_installed,
    squares: row.squares,
    renewalDate: row.renewal_date,
    daysUntilRenewal: days,
    renewalBucket: renewalBucket(days),
    renewalCheckDate,
    daysUntilCheck: daysUntil(renewalCheckDate),
    status: row.status,
    grade: row.grade,
    lastTuneupAt: row.last_tuneup_at,
    story: row.story,
    createdAt: row.created_at,
    ...extra,
  };
}

function presentFlag(row) {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    detail: row.detail,
    status: row.status,
    locked: row.locked === 1,
    openedAt: row.opened_at,
    resolvedAt: row.resolved_at,
  };
}

function presentAppointment(row) {
  return {
    id: row.id,
    date: row.window_date,
    slot: row.slot,
    label: row.label,
    status: row.status,
    createdAt: row.created_at,
  };
}

function presentInspection(row) {
  return {
    id: row.id,
    inspectedAt: row.inspected_at,
    roofAgeYears: row.roof_age_years,
    material: row.material,
    checklist: JSON.parse(row.checklist_json),
    tuneupTasks: JSON.parse(row.tuneup_json),
    notes: row.notes,
    conditionScore: row.condition_score,
    agePenalty: row.age_penalty,
    adjustedScore: row.adjusted_score,
    grade: row.grade,
  };
}

function presentCertificate(row) {
  return {
    id: row.id,
    number: row.number,
    grade: row.grade,
    issuedAt: row.issued_at,
    summary: row.summary,
    inspectionId: row.inspection_id,
  };
}

function presentPhoto(row) {
  return {
    id: row.id,
    homeId: row.home_id,
    inspectionId: row.inspection_id,
    kind: row.kind,
    source: row.source,
    caption: row.caption,
    url: `/uploads/${row.filename}`,
    createdAt: row.created_at,
  };
}

function presentQuote(row) {
  return {
    id: row.id,
    kind: row.kind,
    items: JSON.parse(row.items_json),
    totalCents: row.total_cents,
    summary: row.summary,
    disclaimer: row.disclaimer,
    createdAt: row.created_at,
    inspectionId: row.inspection_id,
  };
}

function summarize(db, row) {
  const openFlags = db.prepare(
    `SELECT id, code, title, detail FROM aerial_flags WHERE home_id = ? AND status = 'open' ORDER BY id`,
  ).all(row.id);
  const certificate = db.prepare(
    `SELECT number, issued_at FROM certificates WHERE home_id = ? ORDER BY id DESC LIMIT 1`,
  ).get(row.id);
  const quote = db.prepare(
    `SELECT kind, total_cents FROM quotes WHERE home_id = ? ORDER BY id DESC LIMIT 1`,
  ).get(row.id);
  const appointment = db.prepare(
    `SELECT label FROM appointments WHERE home_id = ? AND status = 'booked' ORDER BY id DESC LIMIT 1`,
  ).get(row.id);
  return presentHome(row, {
    openFlags: openFlags.map((flag) => ({ id: flag.id, code: flag.code, title: flag.title, detail: flag.detail })),
    openFlagCount: openFlags.length,
    certificateNumber: certificate?.number || null,
    certificateIssuedAt: certificate?.issued_at || null,
    quoteKind: quote?.kind || null,
    quoteTotalCents: quote?.total_cents ?? null,
    appointmentLabel: appointment?.label || null,
  });
}

function statsFrom(homes) {
  const grades = { A: 0, B: 0, C: 0, D: 0, pending: 0 };
  let openFlags = 0;
  let renewals60to90 = 0;
  let renewalsUnder60 = 0;
  for (const home of homes) {
    if (home.grade && Object.prototype.hasOwnProperty.call(grades, home.grade)) grades[home.grade] += 1;
    else grades.pending += 1;
    openFlags += home.openFlagCount;
    if (home.renewalBucket === '60-90') renewals60to90 += 1;
    if (home.renewalBucket === 'under-60') renewalsUnder60 += 1;
  }
  return {
    homes: homes.length,
    grades,
    openFlags,
    renewals60to90,
    renewalsUnder60,
  };
}

export function listBook(db, { grade, urgency } = {}) {
  const rows = db.prepare('SELECT * FROM homes ORDER BY renewal_date ASC, id ASC').all();
  const homes = rows.map((row) => summarize(db, row));
  const stats = statsFrom(homes);
  let filtered = homes;
  if (grade) filtered = filtered.filter((home) => home.grade === grade);
  if (urgency) filtered = filtered.filter((home) => home.renewalBucket === urgency);
  return { stats, homes: filtered };
}

function reasonsFor(home) {
  const reasons = [];
  if (home.status === 'invited') reasons.push('Invite sent — waiting on the homeowner');
  if (home.status === 'booked') {
    reasons.push(home.appointmentLabel ? `Tune-up booked · ${home.appointmentLabel}` : 'Tune-up window booked');
  }
  if (home.openFlagCount) {
    reasons.push(`${home.openFlagCount} open aerial flag${home.openFlagCount === 1 ? '' : 's'}`);
  }
  if (home.grade === 'D') reasons.push('Age and wear risk — retail quote on file');
  else if (home.grade === 'C') reasons.push('Maintenance due before renewal');
  if (!home.lastTuneupAt) reasons.push('No tune-up on file yet');
  return reasons;
}

export function dispatchQueue(db) {
  const { homes } = listBook(db, {});
  const rank = { past: 0, 'under-60': 1, '60-90': 2, later: 3 };
  const queue = homes.filter((home) => (
    home.status === 'invited'
    || home.status === 'booked'
    || home.appointmentLabel
    || home.openFlagCount > 0
    || home.grade === 'C'
    || home.grade === 'D'
    || !home.lastTuneupAt
  ));
  queue.sort((a, b) => (
    rank[a.renewalBucket] - rank[b.renewalBucket]
    || a.daysUntilRenewal - b.daysUntilRenewal
    || a.id - b.id
  ));
  return queue.map((home) => ({ ...home, reasons: reasonsFor(home) }));
}

export function getHomeBundle(db, id) {
  const row = db.prepare('SELECT * FROM homes WHERE id = ?').get(id);
  if (!row) return null;
  const flags = db.prepare(
    `SELECT * FROM aerial_flags WHERE home_id = ? ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END, id`,
  ).all(id);
  const appointments = db.prepare(
    'SELECT * FROM appointments WHERE home_id = ? ORDER BY id DESC',
  ).all(id);
  const inspection = db.prepare(
    'SELECT * FROM inspections WHERE home_id = ? ORDER BY id DESC LIMIT 1',
  ).get(id);
  const certificates = db.prepare(
    'SELECT * FROM certificates WHERE home_id = ? ORDER BY id DESC',
  ).all(id);
  const photos = db.prepare('SELECT * FROM photos WHERE home_id = ? ORDER BY id ASC').all(id);
  const quotes = db.prepare('SELECT * FROM quotes WHERE home_id = ? ORDER BY id DESC').all(id);
  return {
    home: summarize(db, row),
    flags: flags.map(presentFlag),
    appointments: appointments.map(presentAppointment),
    inspection: inspection ? presentInspection(inspection) : null,
    certificates: certificates.map(presentCertificate),
    photos: photos.map(presentPhoto),
    quotes: quotes.map(presentQuote),
  };
}

export function findInvite(db, token) {
  const row = db.prepare('SELECT id FROM homes WHERE invite_token = ?').get(token);
  if (!row) return null;
  return getHomeBundle(db, row.id);
}

function guardLanguage(text, message) {
  if (FORBIDDEN.test(text)) throw httpError(400, message);
}

function normalizeTasks(tasks) {
  if (tasks == null) return [];
  if (!Array.isArray(tasks)) throw httpError(400, 'Tune-up tasks must be a list.');
  const clean = [];
  for (const task of tasks) {
    const text = String(task ?? '').trim();
    if (!text) continue;
    if (text.length > 140) throw httpError(400, 'Tune-up tasks need to stay under 140 characters.');
    guardLanguage(text, 'Tune-up notes stay on the work performed.');
    if (!clean.includes(text)) clean.push(text);
  }
  if (clean.length > 12) throw httpError(400, 'Keep the tune-up list to 12 tasks.');
  return clean;
}

function normalizeQuote(quote) {
  const kind = quote?.kind === 'replacement' || quote?.kind === 'repair' ? quote.kind : null;
  if (!kind) throw httpError(400, 'Quote kind must be repair or replacement.');
  if (!Array.isArray(quote.items) || quote.items.length < 1 || quote.items.length > 12) {
    throw httpError(400, 'Add between 1 and 12 price lines.');
  }
  const items = quote.items.map((item) => {
    const description = String(item.description ?? '').trim();
    const quantity = Math.round(Number(item.quantity) * 100) / 100;
    const unitCents = Math.round(Number(item.unitCents));
    if (description.length < 3 || description.length > 140) {
      throw httpError(400, 'Each price line needs a short description.');
    }
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 500) {
      throw httpError(400, 'Quantity looks off.');
    }
    if (!Number.isInteger(unitCents) || unitCents <= 0 || unitCents > 5_000_000) {
      throw httpError(400, 'Unit price looks off.');
    }
    return { description, quantity, unitCents };
  });
  const summary = String(quote.summary ?? '').trim();
  if (summary.length > 500) throw httpError(400, 'Keep the quote note under 500 characters.');
  guardLanguage(
    `${summary} ${items.map((item) => item.description).join(' ')}`,
    'Keep the quote on retail repair or replacement. Take out claim, appraisal, deductible, and legal wording.',
  );
  const totalCents = items.reduce((sum, item) => sum + Math.round(item.quantity * item.unitCents), 0);
  return {
    kind,
    items,
    summary,
    totalCents,
    disclaimer: COMPLIANCE.quote,
  };
}

function insertCertificate(db, homeId, inspectionId, grade, issuedAt, summary) {
  const pending = db.prepare(
    `INSERT INTO certificates (home_id, inspection_id, number, grade, issued_at, summary)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(homeId, inspectionId, `pending-${inspectionId}-${Date.now()}`, grade, issuedAt, summary);
  const id = Number(pending.lastInsertRowid);
  const number = `RP-${issuedAt.slice(0, 4)}-${String(id).padStart(5, '0')}`;
  db.prepare('UPDATE certificates SET number = ? WHERE id = ?').run(number, id);
  return number;
}

function applyFlags(db, homeId, inspectionId, checklist, resolvedFlagIds, inspectedAt, material, roofAgeYears, grade) {
  const ids = (Array.isArray(resolvedFlagIds) ? resolvedFlagIds : [])
    .map(Number)
    .filter((value) => Number.isInteger(value));
  if (ids.length) {
    const marks = ids.map(() => '?').join(',');
    db.prepare(
      `UPDATE aerial_flags
       SET status = 'resolved', resolved_at = ?, resolved_inspection_id = ?
       WHERE home_id = ? AND status = 'open' AND locked = 0 AND id IN (${marks})`,
    ).run(inspectedAt, inspectionId, homeId, ...ids);
  }
  for (const rule of FLAG_RULES) {
    const rating = checklist.find((item) => item.key === rule.key)?.rating;
    const open = db.prepare(
      `SELECT id FROM aerial_flags WHERE home_id = ? AND code = ? AND status = 'open'`,
    ).get(homeId, rule.code);
    if (rating === 'poor' && !open) {
      db.prepare(
        `INSERT INTO aerial_flags (home_id, code, title, detail, status, locked, opened_at)
         VALUES (?, ?, ?, ?, 'open', 0, ?)`,
      ).run(homeId, rule.code, rule.title, rule.detail, inspectedAt);
    }
    if ((rating === 'good' || rating === 'na') && open) {
      db.prepare(
        `UPDATE aerial_flags
         SET status = 'resolved', resolved_at = ?, resolved_inspection_id = ?
         WHERE id = ?`,
      ).run(inspectedAt, inspectionId, open.id);
    }
  }
  const agedOut = material === '3-tab' && Number(roofAgeYears) >= 18 && (grade === 'C' || grade === 'D');
  const replaced = material !== '3-tab' && Number(roofAgeYears) <= 5 && (grade === 'A' || grade === 'B');
  const ageOpen = db.prepare(
    `SELECT id FROM aerial_flags WHERE home_id = ? AND code = 'age_wear' AND status = 'open'`,
  ).get(homeId);
  if (agedOut && !ageOpen) {
    db.prepare(
      `INSERT INTO aerial_flags (home_id, code, title, detail, status, locked, opened_at)
       VALUES (?, 'age_wear', ?, ?, 'open', 1, ?)`,
    ).run(
      homeId,
      'Roof age and 3-tab wear',
      'This 3-tab roof is old enough that an aerial review can threaten renewal. A tune-up does not make it new. Talk through a retail replacement before the renewal date.',
      inspectedAt,
    );
  }
  if (replaced && ageOpen) {
    db.prepare(
      `UPDATE aerial_flags
       SET status = 'resolved', resolved_at = ?, resolved_inspection_id = ?
       WHERE id = ?`,
    ).run(inspectedAt, inspectionId, ageOpen.id);
  }
}

export function submitInspection(db, input) {
  const homeId = Number(input.homeId);
  const row = db.prepare('SELECT * FROM homes WHERE id = ?').get(homeId);
  if (!row) throw httpError(404, 'Home not found');
  const material = String(input.material || '');
  const roofAgeYears = Number(input.roofAgeYears);
  let result;
  try {
    result = calculateGrade({
      checklist: input.checklist,
      roofAgeYears,
      material,
    });
  } catch (error) {
    throw httpError(400, error.message);
  }
  const tasks = normalizeTasks(input.tuneupTasks);
  const notes = String(input.notes ?? '').trim().slice(0, 2000);
  guardLanguage(notes, 'Inspection notes stay on the condition of the roof.');
  let quote = null;
  if (input.quote) {
    if (!wearFound(input.checklist)) {
      throw httpError(400, 'Retail quotes are only accepted when the inspection records wear or damage.');
    }
    quote = normalizeQuote(input.quote);
  }
  const partner = db.prepare('SELECT id FROM partners ORDER BY id LIMIT 1').get();
  const inspectedAt = new Date().toISOString();
  const yearInstalled = Number(todayISO().slice(0, 4)) - roofAgeYears;
  const summary = `Grade ${result.grade}. Condition ${result.conditionScore}/100, age adjustment -${result.agePenalty}, adjusted ${result.adjustedScore}. ${
    tasks.length ? `Tune-up included: ${tasks.join('; ')}.` : 'No repair tasks were required on this visit.'
  }`;

  db.exec('BEGIN');
  try {
    const inserted = db.prepare(
      `INSERT INTO inspections (
        home_id, partner_id, inspected_at, roof_age_years, material,
        checklist_json, tuneup_json, notes, condition_score, age_penalty, adjusted_score, grade
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      homeId,
      partner.id,
      inspectedAt,
      roofAgeYears,
      material,
      JSON.stringify(input.checklist),
      JSON.stringify(tasks),
      notes,
      result.conditionScore,
      result.agePenalty,
      result.adjustedScore,
      result.grade,
    );
    const inspectionId = Number(inserted.lastInsertRowid);
    insertCertificate(db, homeId, inspectionId, result.grade, inspectedAt, summary);
    if (quote) {
      db.prepare(
        `INSERT INTO quotes (home_id, inspection_id, kind, items_json, total_cents, summary, disclaimer, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(homeId, inspectionId, quote.kind, JSON.stringify(quote.items), quote.totalCents, quote.summary, quote.disclaimer, inspectedAt);
    }
    applyFlags(
      db,
      homeId,
      inspectionId,
      input.checklist,
      input.resolvedFlagIds,
      inspectedAt,
      material,
      roofAgeYears,
      result.grade,
    );
    if (Array.isArray(input.photoIds)) {
      for (const raw of input.photoIds) {
        const photoId = Number(raw);
        if (!Number.isInteger(photoId)) continue;
        db.prepare('UPDATE photos SET inspection_id = ? WHERE id = ? AND home_id = ?').run(inspectionId, photoId, homeId);
      }
    }
    db.prepare(`UPDATE appointments SET status = 'completed' WHERE home_id = ? AND status = 'booked'`).run(homeId);
    db.prepare(
      `UPDATE homes
       SET material = ?, roof_age_years = ?, year_installed = ?, status = 'active', grade = ?, last_tuneup_at = ?
       WHERE id = ?`,
    ).run(material, roofAgeYears, yearInstalled, result.grade, inspectedAt, homeId);
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* already closed */ }
    throw error;
  }
  return getHomeBundle(db, homeId);
}

export function createInvite(db, input) {
  const homeownerName = requireText(input.homeownerName, 'Homeowner name', 2, 80);
  const address = requireText(input.address, 'Street address', 4, 120);
  const city = requireText(input.city, 'City', 2, 60);
  const zip = String(input.zip ?? '').trim();
  if (!/^\d{5}$/.test(zip)) throw httpError(400, 'Use a 5-digit ZIP code.');
  const renewalDate = String(input.renewalDate ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(renewalDate)) throw httpError(400, 'Renewal date must be YYYY-MM-DD.');
  const until = daysUntil(renewalDate);
  if (until < 0 || until > 400) {
    throw httpError(400, 'Pick a renewal date from today through the next 400 days.');
  }
  const email = String(input.email ?? '').trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(400, 'Email does not look right.');
  const phone = String(input.phone ?? '').trim();
  if (phone && phone.replace(/\D/g, '').length < 10) throw httpError(400, 'Phone needs at least 10 digits.');
  const parish = String(input.parish ?? 'Ascension').trim().slice(0, 40) || 'Ascension';
  let material = input.material ? String(input.material) : null;
  if (material && !MATERIALS.some((item) => item.value === material)) throw httpError(400, 'Unknown roof material.');
  let roofAgeYears = null;
  if (input.roofAgeYears !== '' && input.roofAgeYears != null) {
    roofAgeYears = Number(input.roofAgeYears);
    if (!Number.isInteger(roofAgeYears) || roofAgeYears < 0 || roofAgeYears > 80) {
      throw httpError(400, 'Roof age must be a whole number from 0 to 80.');
    }
  }
  const story = String(input.story ?? input.notes ?? '').trim().slice(0, 500);
  guardLanguage(story, 'The invite note stays on maintenance. Take out claim and legal wording.');
  const yearInstalled = roofAgeYears == null ? null : Number(todayISO().slice(0, 4)) - roofAgeYears;
  const agency = db.prepare('SELECT id FROM agencies ORDER BY id LIMIT 1').get();
  const partner = db.prepare('SELECT id FROM partners ORDER BY id LIMIT 1').get();
  const token = randomBytes(9).toString('hex');
  const now = new Date().toISOString();
  const inserted = db.prepare(
    `INSERT INTO homes (
      agency_id, partner_id, homeowner_name, homeowner_email, homeowner_phone,
      address, city, state, zip, parish, material, roof_age_years, year_installed, squares,
      renewal_date, status, grade, last_tuneup_at, invite_token, invite_sent_at, created_at, story
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'LA', ?, ?, ?, ?, ?, NULL, ?, 'invited', NULL, NULL, ?, ?, ?, ?)`,
  ).run(
    agency.id,
    partner.id,
    homeownerName,
    email || null,
    phone || null,
    address,
    city,
    zip,
    parish,
    material,
    roofAgeYears,
    yearInstalled,
    renewalDate,
    token,
    now,
    now,
    story || 'Roof Health Pass invite sent ahead of renewal.',
  );
  const homeId = Number(inserted.lastInsertRowid);
  return {
    inviteToken: token,
    invitePath: `/?invite=${token}&role=homeowner`,
    bundle: getHomeBundle(db, homeId),
  };
}

export function bookAppointment(db, homeId, input) {
  const row = db.prepare('SELECT id FROM homes WHERE id = ?').get(homeId);
  if (!row) throw httpError(404, 'Home not found');
  const match = bookingWindows().find((window) => window.date === input.date && window.slot === input.slot);
  if (!match) throw httpError(400, 'Pick one of the open tune-up windows.');
  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    db.prepare(`UPDATE appointments SET status = 'cancelled' WHERE home_id = ? AND status = 'booked'`).run(homeId);
    db.prepare(
      `INSERT INTO appointments (home_id, window_date, slot, label, status, created_at)
       VALUES (?, ?, ?, ?, 'booked', ?)`,
    ).run(homeId, match.date, match.slot, match.label, now);
    db.prepare(`UPDATE homes SET status = 'booked' WHERE id = ?`).run(homeId);
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* already closed */ }
    throw error;
  }
  return getHomeBundle(db, homeId);
}

export function addPhoto(db, homeId, { filename, kind, caption }) {
  const row = db.prepare('SELECT id FROM homes WHERE id = ?').get(homeId);
  if (!row) throw httpError(404, 'Home not found');
  const allowed = new Set(['before', 'after', 'aerial', 'upload']);
  const safeKind = allowed.has(kind) ? kind : 'upload';
  const text = String(caption ?? '').trim().slice(0, 140);
  const inserted = db.prepare(
    `INSERT INTO photos (home_id, inspection_id, kind, source, filename, caption, created_at)
     VALUES (?, NULL, ?, 'upload', ?, ?, ?)`,
  ).run(homeId, safeKind, filename, text || 'Uploaded photo', new Date().toISOString());
  return presentPhoto(db.prepare('SELECT * FROM photos WHERE id = ?').get(Number(inserted.lastInsertRowid)));
}

export function certificateDocument(db, homeId) {
  const bundle = getHomeBundle(db, homeId);
  if (!bundle || !bundle.certificates.length || !bundle.inspection) return null;
  const certificate = bundle.certificates[0];
  const inspectionRow = db.prepare('SELECT * FROM inspections WHERE id = ?').get(certificate.inspectionId);
  if (!inspectionRow) return null;
  const inspection = presentInspection(inspectionRow);
  const agency = db.prepare('SELECT * FROM agencies ORDER BY id LIMIT 1').get();
  const partner = db.prepare('SELECT * FROM partners ORDER BY id LIMIT 1').get();
  const home = bundle.home;
  const openFlags = bundle.flags.filter((flag) => flag.status === 'open');
  return {
    number: certificate.number,
    issuedAt: certificate.issuedAt,
    issuedLabel: formatTimestamp(certificate.issuedAt),
    grade: certificate.grade,
    gradeLabel: GRADE_LABELS[certificate.grade],
    agencyName: agency.name,
    agencyArea: agency.area,
    partnerName: partner.name,
    partnerArea: partner.area,
    homeownerName: home.homeownerName,
    address: home.address,
    city: home.city,
    state: home.state,
    zip: home.zip,
    parish: home.parish,
    roofLine: `${materialLabel(inspection.material)} · ${inspection.roofAgeYears} years · installed ${home.yearInstalled}`,
    scoreLine: `Condition ${inspection.conditionScore}/100, age adjustment -${inspection.agePenalty}, adjusted ${inspection.adjustedScore}.`,
    tasks: inspection.tuneupTasks,
    notes: inspection.notes,
    openFlags: openFlags.map((flag) => clip(`${flag.title}: ${flag.detail}`)),
    openFlagDetails: openFlags,
    disclaimer: COMPLIANCE.certificate,
    service: COMPLIANCE.service,
    summary: certificate.summary,
    conditionScore: inspection.conditionScore,
    agePenalty: inspection.agePenalty,
    adjustedScore: inspection.adjustedScore,
    checklist: inspection.checklist,
    material: inspection.material,
    materialLabel: materialLabel(inspection.material),
    roofAgeYears: inspection.roofAgeYears,
    yearInstalled: home.yearInstalled,
    inspectedAt: inspection.inspectedAt,
  };
}

function insertFlag(db, homeId, flag, inspectedAt, inspectionId) {
  const resolved = flag.status === 'resolved';
  db.prepare(
    `INSERT INTO aerial_flags (
      home_id, code, title, detail, status, locked, opened_at, resolved_at, resolved_inspection_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    homeId,
    flag.code,
    flag.title,
    flag.detail,
    flag.status,
    flag.locked ? 1 : 0,
    inspectedAt || new Date().toISOString(),
    resolved ? inspectedAt : null,
    resolved ? inspectionId : null,
  );
}

export function seedIfEmpty(db, uploadsDir) {
  const existing = db.prepare('SELECT COUNT(*) AS n FROM homes').get().n;
  if (existing > 0) return false;
  fs.mkdirSync(uploadsDir, { recursive: true });
  const today = todayISO();
  const homes = buildSeed();
  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    const agency = db.prepare(
      'INSERT INTO agencies (name, area, phone, email) VALUES (?, ?, ?, ?)',
    ).run(AGENCY.name, AGENCY.area, AGENCY.phone, AGENCY.email);
    const partner = db.prepare(
      'INSERT INTO partners (name, area, phone, email, note) VALUES (?, ?, ?, ?, ?)',
    ).run(PARTNER.name, PARTNER.area, PARTNER.phone, PARTNER.email, PARTNER.note);
    const agencyId = Number(agency.lastInsertRowid);
    const partnerId = Number(partner.lastInsertRowid);

    for (const home of homes) {
      const inspection = home.inspection
        ? calculateGrade({
          checklist: home.inspection.checklist,
          roofAgeYears: home.roofAgeYears,
          material: home.material,
        })
        : null;
      const inspectedAt = home.inspection
        ? `${addDaysISO(today, -home.inspection.daysAgo)}T15:00:00.000Z`
        : null;
      const inserted = db.prepare(
        `INSERT INTO homes (
          agency_id, partner_id, homeowner_name, homeowner_email, homeowner_phone,
          address, city, state, zip, parish, material, roof_age_years, year_installed, squares,
          renewal_date, status, grade, last_tuneup_at, invite_token, invite_sent_at, created_at, story
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        agencyId,
        partnerId,
        home.homeownerName,
        home.email,
        home.phone,
        home.address,
        home.city,
        home.state,
        home.zip,
        home.parish,
        home.material,
        home.roofAgeYears,
        home.yearInstalled,
        home.squares,
        home.renewalDate,
        home.status,
        inspection?.grade || null,
        inspectedAt,
        home.inviteToken || null,
        home.inviteToken ? now : null,
        inspectedAt || now,
        home.story,
      );
      const homeId = Number(inserted.lastInsertRowid);
      let inspectionId = null;
      if (home.inspection && inspection) {
        const saved = db.prepare(
          `INSERT INTO inspections (
            home_id, partner_id, inspected_at, roof_age_years, material,
            checklist_json, tuneup_json, notes, condition_score, age_penalty, adjusted_score, grade
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          homeId,
          partnerId,
          inspectedAt,
          home.roofAgeYears,
          home.material,
          JSON.stringify(home.inspection.checklist),
          JSON.stringify(home.inspection.tasks),
          home.inspection.notes,
          inspection.conditionScore,
          inspection.agePenalty,
          inspection.adjustedScore,
          inspection.grade,
        );
        inspectionId = Number(saved.lastInsertRowid);
        const summary = `Grade ${inspection.grade}. Condition ${inspection.conditionScore}/100, age adjustment -${inspection.agePenalty}, adjusted ${inspection.adjustedScore}. ${
          home.inspection.tasks.length
            ? `Tune-up included: ${home.inspection.tasks.join('; ')}.`
            : 'No repair tasks were required on this visit.'
        }`;
        insertCertificate(db, homeId, inspectionId, inspection.grade, inspectedAt, summary);
      }
      if (home.quote) {
        const quote = normalizeQuote(home.quote);
        db.prepare(
          `INSERT INTO quotes (home_id, inspection_id, kind, items_json, total_cents, summary, disclaimer, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          homeId,
          inspectionId,
          quote.kind,
          JSON.stringify(quote.items),
          quote.totalCents,
          quote.summary,
          quote.disclaimer,
          inspectedAt || now,
        );
      }
      for (const flag of home.flags) insertFlag(db, homeId, flag, inspectedAt || now, inspectionId);
      for (const photo of home.photos) {
        const svg = fieldDiagram({ scene: photo.scene, title: photo.caption, place: photo.place });
        fs.writeFileSync(path.join(uploadsDir, photo.file), svg);
        db.prepare(
          `INSERT INTO photos (home_id, inspection_id, kind, source, filename, caption, created_at)
           VALUES (?, ?, ?, 'diagram', ?, ?, ?)`,
        ).run(homeId, inspectionId, photo.kind, photo.file, photo.caption, inspectedAt || now);
      }
    }
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* already closed */ }
    throw error;
  }
  return true;
}
