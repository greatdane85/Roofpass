export function chicagoToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function addDays(iso, days) {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function mediumDate(iso) {
  if (!iso) return '—';
  const date = String(iso).length === 10 ? new Date(`${iso}T12:00:00Z`) : new Date(iso);
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

export function mediumDateTime(iso) {
  if (!iso) return '—';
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

export function money(cents) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format((cents || 0) / 100);
}

export function renewalLabel(home) {
  const days = home.daysUntilRenewal;
  const when = days < 0 ? 'Renewal date passed' : days === 0 ? 'Renews today' : `Renews in ${days} days`;
  if (home.renewalBucket === 'under-60') return `${when} · inside 60`;
  if (home.renewalBucket === '60-90') return `${when} · 60–90 day window`;
  return when;
}

export function statusLabel(status) {
  return {
    invited: 'Invite sent',
    booked: 'Tune-up booked',
    active: 'On file',
  }[status] || status;
}

export const RATING_LABEL = {
  good: 'Good',
  fair: 'Fair',
  poor: 'Poor',
  na: 'N/A',
};
