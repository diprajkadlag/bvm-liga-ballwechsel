import { getBerlinDateKey } from '../domain/timezone';
import type { Venue } from '../types/domain';

/**
 * Dates, times and names as a person says them. A time never has a colon
 * ("19.30 Uhr"), because a number with a colon is always a score in this design.
 */

const TIME_ZONE = 'Europe/Berlin';
const DAY_MS = 86_400_000;

const dayLongFormat = new Intl.DateTimeFormat('de-DE', {
  timeZone: TIME_ZONE,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const weekdayFormat = new Intl.DateTimeFormat('de-DE', {
  timeZone: TIME_ZONE,
  weekday: 'short',
});
const dayMonthFormat = new Intl.DateTimeFormat('de-DE', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'short',
});
const monthFormat = new Intl.DateTimeFormat('de-DE', {
  timeZone: TIME_ZONE,
  month: 'long',
});
const numericFormat = new Intl.DateTimeFormat('de-DE', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'numeric',
});
const clockFormat = new Intl.DateTimeFormat('de-DE', {
  timeZone: TIME_ZONE,
  hour: 'numeric',
  minute: '2-digit',
  hour12: false,
});

function parse(iso: string): Date | null {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Noon of a day (YYYY-MM-DD), so that the day is right in each time zone. */
export function dayToIso(dateKey: string): string {
  return `${dateKey}T12:00:00Z`;
}

/** "Samstag, 19. Dezember" */
export function dayLong(iso: string): string {
  const date = parse(iso);
  return date ? dayLongFormat.format(date) : iso;
}

/** "Sa" */
export function weekday(iso: string): string {
  const date = parse(iso);
  return date ? weekdayFormat.format(date).replace('.', '') : '';
}

/** "Sa 19. Dez" */
export function dayShort(iso: string): string {
  const date = parse(iso);
  if (!date) return iso;
  return `${weekday(iso)} ${dayMonthFormat.format(date).replace(/\.$/, '')}`;
}

/** "19.12." */
export function dayNumeric(iso: string): string {
  const date = parse(iso);
  return date ? numericFormat.format(date) : iso;
}

/** "Dez", "Jan", "Mär" */
export function monthShort(iso: string): string {
  const date = parse(iso);
  return date ? monthFormat.format(date).slice(0, 3) : '';
}

/** "18 Uhr" or "19.30 Uhr" */
export function clock(iso: string): string {
  const date = parse(iso);
  if (!date) return '';
  const parts = clockFormat.formatToParts(date);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  // The space never breaks: "19.30 Uhr" stays on one line
  return `${hour}${minute === '00' ? '' : `.${minute}`}\u00a0Uhr`;
}

/** Calendar days in Germany from `now` to the match. 0 = today. */
export function daysUntil(iso: string, now: Date): number {
  const from = getBerlinDateKey(now);
  const to = getBerlinDateKey(iso);
  if (!from || !to) return 0;
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

/** "heute", "morgen", "in 19 Tagen", "vor 9 Tagen" */
export function inDays(days: number): string {
  if (days === 0) return 'heute';
  if (days === 1) return 'morgen';
  if (days === -1) return 'gestern';
  return days > 0 ? `in ${days} Tagen` : `vor ${-days} Tagen`;
}

/** Like `inDays`, but with hours and minutes on the day of the match. */
export function until(iso: string, now: Date): string {
  const days = daysUntil(iso, now);
  if (days !== 0) return inDays(days);
  const minutes = Math.round((Date.parse(iso) - now.getTime()) / 60_000);
  if (minutes <= 0) return 'jetzt';
  if (minutes < 90) return `in ${count(minutes, 'Minute', 'Minuten')}`;
  return `in ${count(Math.round(minutes / 60), 'Stunde', 'Stunden')}`;
}

/**
 * Keeps the number of a team on the line of its name: "Sterkrade-Nord 10". Only
 * after a very long word ("Recklinghausen J1") it can go to the next line.
 */
export function glueNumber(name: string): string {
  return name
    .trim()
    .replace(/(\S*)\s+(\S{1,3})$/, (_all, word: string, end: string) =>
      word.length > 13 && !word.includes('-') ? `${word} ${end}` : `${word}\u00a0${end}`,
    );
}

/** Keeps a rank such as "7-53" on one line. The two extra signs have no width. */
export function glueRank(text: string): string {
  return text.replace(/(\d)-(\d)/g, '$1\u2060-\u2060$2');
}

/** Short words of the league, written out: "SpH" = Sporthalle, "TH" = Turnhalle. */
export function expandHallName(raw: string): string {
  return raw
    .replace(/\bSpH\b\.?/g, 'Sporthalle')
    .replace(/\bTH\b\.?/g, 'Turnhalle')
    .replace(/\ba\.d\.\s*/g, 'an der ')
    .replace(/Städt\.\s*/g, 'Städtisches ')
    .replace(/Gymn\./g, 'Gymnasium')
    .replace(/-RS\b/g, '-Realschule')
    .replace(/-GS\b/g, '-Gesamtschule')
    .replace(/\bGS\b/g, 'Gesamtschule')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Many halls are only called "Sporthalle". Then the street is the real name. */
export function hallName(venue: Venue): string {
  const name = expandHallName(venue.name);
  return name.toLowerCase() === 'sporthalle' && venue.street
    ? `Sporthalle ${venue.street}`
    : name;
}

/** "Ludwig-Wolker-Str. 35, 45468 Mülheim an der Ruhr" */
export function hallAddress(venue: Venue): string {
  return [venue.street, `${venue.postalCode} ${venue.city}`.trim()]
    .filter(Boolean)
    .join(', ');
}

/** "1 Spiel", "3 Spiele" */
export function count(value: number, one: string, many: string): string {
  return `${value} ${value === 1 ? one : many}`;
}

/** "+12", "−4", "0" with a real minus sign */
export function signed(value: number): string {
  if (value > 0) return `+${value}`;
  return value < 0 ? `\u2212${-value}` : '0';
}
