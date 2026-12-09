// Dates as the organisation sees them. The Worker's clock is UTC; the office is
// in Ontario, so "today" is worked out in its time zone.
export const ORG_TZ = 'America/Toronto';

/** The office's offset from UTC on a day (YYYY-MM-DD), late in the day: "-05:00", or "-04:00" in summer. */
export function orgUtcOffset(day: string): string {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: ORG_TZ, timeZoneName: 'longOffset' })
    .formatToParts(new Date(`${day}T23:00:00Z`))
    .find((p) => p.type === 'timeZoneName')?.value;
  // "GMT-05:00"; Ontario is never on UTC itself.
  const m = /^GMT([+-]\d{2}:\d{2})$/.exec(name ?? '');
  return m ? m[1] : '+00:00';
}

/** A date's UTC day as YYYY-MM-DD (how articles store their dates), or '' for an invalid date. */
export function isoDate(d: Date): string {
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}

/** Today's date there, as YYYY-MM-DD. */
export function todayInOrg(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ORG_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
