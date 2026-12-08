// Dates as the organisation sees them. The Worker's clock is UTC; the office is
// in Ontario, so "today" and "end of day" are worked out in its time zone.
export const ORG_TZ = 'America/Toronto';

/** Today's date there, as YYYY-MM-DD. */
export function todayInOrg(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ORG_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/**
 * The offset from UTC in force there on a date (YYYY-MM-DD): "-05:00" in winter,
 * "-04:00" in summer. Read at noon UTC, which is the same calendar day in
 * Ontario and after the 2 a.m. clock change, so it holds for that day's end.
 */
export function orgUtcOffset(isoDate: string): string {
  const at = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(at.getTime())) return '-05:00';
  const name = new Intl.DateTimeFormat('en-US', { timeZone: ORG_TZ, timeZoneName: 'longOffset' })
    .formatToParts(at)
    .find((p) => p.type === 'timeZoneName')?.value;
  return /GMT([+-]\d{2}:\d{2})/.exec(name ?? '')?.[1] ?? '-05:00';
}
