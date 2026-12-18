export function chicagoDateISO(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function todayISO(now = new Date()) {
  return chicagoDateISO(now);
}

export function addDaysISO(iso, days) {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function daysUntil(iso, now = new Date()) {
  const target = Date.parse(`${iso}T00:00:00Z`);
  const start = Date.parse(`${todayISO(now)}T00:00:00Z`);
  return Math.round((target - start) / 86400000);
}

export function renewalBucket(days) {
  if (days < 0) return 'past';
  if (days < 60) return 'under-60';
  if (days <= 90) return '60-90';
  return 'later';
}

export function weekdayShort(iso) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
  }).format(new Date(`${iso}T12:00:00Z`));
}

export function formatWindowDate(iso) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(new Date(`${iso}T12:00:00Z`));
}

export function formatTimestamp(iso) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(iso));
}
