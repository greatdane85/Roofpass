import { addDaysISO, formatWindowDate, todayISO, weekdayShort } from './dates.js';

export function bookingWindows(now = new Date(), howMany = 10) {
  const start = todayISO(now);
  const windows = [];
  let offset = 1;
  while (windows.length < howMany && offset < 45) {
    const date = addDaysISO(start, offset);
    offset += 1;
    if (weekdayShort(date) === 'Sun') continue;
    const labelDate = formatWindowDate(date);
    windows.push({ date, slot: 'am', label: `${labelDate} · Morning 8–12` });
    if (windows.length < howMany) {
      windows.push({ date, slot: 'pm', label: `${labelDate} · Afternoon 12–4` });
    }
  }
  return windows;
}
