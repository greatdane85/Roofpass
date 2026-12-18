import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { addDaysISO, todayISO, weekdayShort } from '../server/dates.js';
import { createApp } from '../server/app.js';
import { calculateGrade, checklistWith } from '../server/grade.js';

describe('roofpass api', { concurrency: 1 }, () => {
  let dir;
  let server;
  let base;
  let app;

  before(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'roofpass-'));
    app = createApp({
      dbPath: path.join(dir, 'roofpass.sqlite'),
      uploadsDir: path.join(dir, 'uploads'),
    });
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    try { app?.locals.db.close(); } catch { /* already closed */ }
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  async function read(pathname, options) {
    const response = await fetch(`${base}${pathname}`, options);
    const text = await response.text();
    let body = null;
    if (text) {
      try { body = JSON.parse(text); } catch { body = text; }
    }
    return { response, body };
  }

  it('answers the health check', async () => {
    const { response, body } = await read('/api/health');
    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.service, 'roofpass');
    assert.equal(body.homes, 5);
    assert.ok(body.time);
  });

  it('states the maintenance-only rules in plain language', async () => {
    const { body } = await read('/api/meta');
    assert.equal(body.workingTitle, 'RoofPass');
    assert.match(body.titleNote, /working title/i);
    assert.equal(body.checklist.length, 20);
    assert.equal(body.agency.name, 'Bayou Heritage Insurance');
    assert.match(body.partner.name, /Cypress Roofing/);
    assert.match(body.compliance.short, /does not file claims/i);
    assert.match(body.compliance.short, /has not already filed/i);
    assert.doesNotMatch(JSON.stringify(body.compliance), /guaranteed discount|storm chaser special|public adjuster will/i);
    assert.ok(body.compliance.not.some((line) => /no claim filing/i.test(line)));
    assert.match(body.compliance.quote, /not an insurance claim/i);
  });

  it('seeds a book with every grade and a pending invite', async () => {
    const { body } = await read('/api/homes');
    assert.equal(body.stats.homes, 5);
    assert.deepEqual(body.stats.grades, { A: 1, B: 1, C: 1, D: 1, pending: 1 });
    assert.equal(body.stats.renewals60to90, 3);
    assert.equal(body.stats.renewalsUnder60, 1);
    assert.equal(body.stats.openFlags, 6);

    const claire = body.homes.find((home) => home.city === 'Denham Springs');
    assert.equal(claire.grade, 'C');
    assert.equal(claire.daysUntilRenewal, 48);
    assert.equal(claire.renewalBucket, 'under-60');
    assert.ok(claire.openFlags.some((flag) => /oak limb/i.test(flag.title)));

    const graded = body.homes.filter((home) => home.grade);
    for (const home of graded) {
      const detail = await read(`/api/homes/${home.id}`);
      const again = calculateGrade({
        checklist: detail.body.inspection.checklist,
        roofAgeYears: detail.body.inspection.roofAgeYears,
        material: detail.body.inspection.material,
      });
      assert.equal(again.grade, home.grade);
      assert.equal(again.adjustedScore, detail.body.inspection.adjustedScore);
    }

    const bobby = body.homes.find((home) => home.grade === 'D');
    const bobbyDetail = await read(`/api/homes/${bobby.id}`);
    assert.equal(bobbyDetail.body.quotes[0].kind, 'replacement');
    assert.equal(bobbyDetail.body.quotes[0].totalCents, 1333000);
    assert.match(bobbyDetail.body.quotes[0].disclaimer, /not an insurance claim/i);
    assert.equal(bobbyDetail.body.quotes[0].items.length, 5);
    assert.ok(bobbyDetail.body.flags.some((flag) => flag.code === 'age_wear' && flag.locked));

    const elise = body.homes.find((home) => home.status === 'invited');
    assert.equal(elise.daysUntilRenewal, 75);
    assert.equal(elise.grade, null);
    const missing = await read(`/api/homes/${elise.id}/certificate`);
    assert.equal(missing.response.status, 404);

    const marlene = body.homes.find((home) => home.grade === 'A');
    const pdf = await fetch(`${base}/api/homes/${marlene.id}/certificate.pdf`);
    assert.equal(pdf.status, 200);
    assert.match(pdf.headers.get('content-type'), /application\/pdf/);
    const bytes = Buffer.from(await pdf.arrayBuffer());
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
    assert.ok(bytes.toString('latin1').includes(marlene.certificateNumber));
  });

  it('filters by grade and by renewal urgency', async () => {
    const gradeD = await read('/api/homes?grade=D');
    assert.equal(gradeD.body.homes.length, 1);
    assert.equal(gradeD.body.homes[0].city, 'Baton Rouge');
    assert.equal(gradeD.body.stats.homes, 5);

    const window = await read('/api/homes?urgency=60-90');
    const names = window.body.homes.map((home) => home.homeownerName).sort();
    assert.deepEqual(names, [
      'Elise Navarro',
      'Marlene Boudreaux',
      'Robert "Bobby" Thibodeaux',
    ]);

    const soon = await read('/api/homes?grade=C&urgency=under-60');
    assert.equal(soon.body.homes.length, 1);
    assert.equal(soon.body.homes[0].city, 'Denham Springs');
  });

  it('keeps finished tune-ups off the dispatch queue', async () => {
    const { body } = await read('/api/dispatch');
    const names = body.queue.map((home) => home.homeownerName);
    assert.deepEqual(names, [
      'Claire Hebert',
      'Robert "Bobby" Thibodeaux',
      'Elise Navarro',
    ]);
    assert.ok(body.queue[0].reasons.some((reason) => /aerial flag/i.test(reason)));
    assert.ok(body.queue[2].reasons.some((reason) => /waiting on the homeowner/i.test(reason)));
  });

  it('opens a co-branded invite on the book', async () => {
    const renewalDate = addDaysISO(todayISO(), 80);
    const { response, body } = await read('/api/invites', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        homeownerName: 'June Arceneaux',
        email: 'june.arceneaux@example.com',
        phone: '(225) 555-0100',
        address: '18 Magnolia St',
        city: 'Gonzales',
        zip: '70737',
        parish: 'Ascension',
        material: 'architectural',
        roofAgeYears: 4,
        renewalDate,
        notes: 'Please book the tune-up before renewal.',
      }),
    });
    assert.equal(response.status, 201);
    assert.equal(body.bundle.home.status, 'invited');
    assert.equal(body.bundle.home.grade, null);
    assert.match(body.invitePath, /^\/\?invite=/);
    assert.match(body.inviteUrl, /^http:\/\/127\.0\.0\.1:\d+\/\?invite=/);
    const found = await read(`/api/invites/${body.inviteToken}`);
    assert.equal(found.body.home.homeownerName, 'June Arceneaux');

    const bad = await read('/api/invites', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ homeownerName: 'A', address: '1', city: 'X', zip: '12', renewalDate: 'yesterday' }),
    });
    assert.equal(bad.response.status, 400);
  });

  it('books and reschedules a tune-up window, and refuses Sunday', async () => {
    const homes = await read('/api/homes');
    const elise = homes.body.homes.find((home) => home.homeownerName === 'Elise Navarro');
    const windows = await read('/api/booking-windows');
    let sunday = addDaysISO(todayISO(), 1);
    while (weekdayShort(sunday) !== 'Sun') sunday = addDaysISO(sunday, 1);
    const refused = await read(`/api/homes/${elise.id}/appointments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date: sunday, slot: 'am' }),
    });
    assert.equal(refused.response.status, 400);

    const first = await read(`/api/homes/${elise.id}/appointments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(windows.body.windows[0]),
    });
    assert.equal(first.response.status, 201);
    assert.equal(first.body.home.status, 'booked');
    assert.equal(first.body.home.appointmentLabel, windows.body.windows[0].label);

    const second = await read(`/api/homes/${elise.id}/appointments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(windows.body.windows[1]),
    });
    const booked = second.body.appointments.filter((item) => item.status === 'booked');
    assert.equal(booked.length, 1);
    assert.equal(booked[0].label, windows.body.windows[1].label);
  });

  it('stores an uploaded photo with multer', async () => {
    const homes = await read('/api/homes');
    const marlene = homes.body.homes.find((home) => home.grade === 'A');
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    const form = new FormData();
    form.append('kind', 'after');
    form.append('caption', 'Rear slope after the visit');
    form.append('photo', new Blob([png], { type: 'image/png' }), 'slope.png');
    const response = await fetch(`${base}/api/homes/${marlene.id}/photos`, { method: 'POST', body: form });
    const body = await response.json();
    assert.equal(response.status, 201);
    assert.equal(body.photo.source, 'upload');
    assert.equal(body.photo.kind, 'after');
    const file = await fetch(`${base}${body.photo.url}`);
    assert.equal(file.status, 200);
    assert.equal(Buffer.from(await file.arrayBuffer()).length, png.length);
  });

  it('refuses a retail quote when nothing is worn, and refuses claim language', async () => {
    const homes = await read('/api/homes');
    const marlene = homes.body.homes.find((home) => home.homeownerName === 'Marlene Boudreaux');
    const clean = await read('/api/inspections', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        homeId: marlene.id,
        material: 'architectural',
        roofAgeYears: 6,
        checklist: checklistWith({}),
        tuneupTasks: [],
        quote: {
          kind: 'repair',
          summary: 'No work needed.',
          items: [{ description: 'Seal exposed nails', quantity: 1, unitCents: 4500 }],
        },
      }),
    });
    assert.equal(clean.response.status, 400);
    assert.match(clean.body.error, /wear or damage/i);

    const claim = await read('/api/inspections', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        homeId: marlene.id,
        material: 'architectural',
        roofAgeYears: 6,
        checklist: checklistWith({ pipe_boots: 'poor' }),
        quote: {
          kind: 'repair',
          summary: 'We will file a claim for the homeowner.',
          items: [{ description: 'Replace neoprene pipe boot', quantity: 1, unitCents: 8500 }],
        },
      }),
    });
    assert.equal(claim.response.status, 400);
    assert.match(claim.body.error, /retail/i);
    const still = await read(`/api/homes/${marlene.id}`);
    assert.equal(still.body.home.grade, 'A');
    assert.equal(still.body.certificates.length, 1);
  });

  it('submitting an inspection updates the grade, clears resolved flags, and writes a certificate', async () => {
    const homes = await read('/api/homes');
    const elise = homes.body.homes.find((home) => home.homeownerName === 'Elise Navarro');
    const before = await read(`/api/homes/${elise.id}`);
    assert.ok(before.body.flags.some((flag) => flag.code === 'missing_roof_age_proof' && flag.status === 'open'));

    const saved = await read('/api/inspections', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        homeId: elise.id,
        material: 'architectural',
        roofAgeYears: 8,
        checklist: checklistWith({}),
        tuneupTasks: ['Cleared rear valley debris'],
        notes: 'Age confirmed from the 2018 invoice the homeowner had on the kitchen counter.',
        resolvedFlagIds: before.body.flags.filter((flag) => flag.status === 'open').map((flag) => flag.id),
      }),
    });
    assert.equal(saved.response.status, 201);
    assert.equal(saved.body.home.grade, 'A');
    assert.equal(saved.body.home.status, 'active');
    assert.equal(saved.body.inspection.adjustedScore, 100);
    assert.ok(saved.body.inspection.tuneupTasks.includes('Cleared rear valley debris'));
    assert.equal(saved.body.flags.filter((flag) => flag.status === 'open').length, 0);
    assert.equal(saved.body.certificates.length, 1);
    assert.match(saved.body.certificates[0].number, /^RP-\d{4}-\d{5}$/);
    assert.equal(saved.body.appointments.filter((item) => item.status === 'booked').length, 0);
    assert.ok(saved.body.appointments.some((item) => item.status === 'completed'));

    const pdf = await fetch(`${base}/api/homes/${elise.id}/certificate.pdf`);
    assert.equal(pdf.status, 200);
    const bytes = Buffer.from(await pdf.arrayBuffer());
    assert.ok(bytes.toString('latin1').includes(saved.body.certificates[0].number));
  });

  it('keeps a 3-tab age flag until the roof itself is replaced', async () => {
    const homes = await read('/api/homes');
    const bobby = homes.body.homes.find((home) => home.grade === 'D');
    const detail = await read(`/api/homes/${bobby.id}`);
    const ageFlag = detail.body.flags.find((flag) => flag.code === 'age_wear');
    const held = await read('/api/inspections', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        homeId: bobby.id,
        material: '3-tab',
        roofAgeYears: 19,
        checklist: detail.body.inspection.checklist,
        tuneupTasks: ['Sealed 6 exposed nails'],
        resolvedFlagIds: [ageFlag.id],
      }),
    });
    assert.equal(held.response.status, 201);
    assert.equal(held.body.home.grade, 'D');
    assert.ok(held.body.flags.some((flag) => flag.code === 'age_wear' && flag.status === 'open'));

    const replaced = await read('/api/inspections', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        homeId: bobby.id,
        material: 'architectural',
        roofAgeYears: 1,
        checklist: checklistWith({}),
        tuneupTasks: [],
        notes: 'Homeowner completed a retail replacement. New architectural roof is one year old.',
      }),
    });
    assert.equal(replaced.response.status, 201);
    assert.equal(replaced.body.home.grade, 'A');
    assert.ok(replaced.body.flags.every((flag) => flag.code !== 'age_wear' || flag.status === 'resolved'));
    assert.ok(replaced.body.certificates.length >= 2);
  });

  it('does not seed a second copy when the database already has homes', () => {
    const dbPath = path.join(dir, 'reseed.sqlite');
    const uploadsDir = path.join(dir, 'reseed-uploads');
    const first = createApp({ dbPath, uploadsDir });
    first.locals.db.close();
    const second = createApp({ dbPath, uploadsDir });
    const count = second.locals.db.prepare('SELECT COUNT(*) AS n FROM homes').get().n;
    second.locals.db.close();
    assert.equal(count, 5);
  });
});
