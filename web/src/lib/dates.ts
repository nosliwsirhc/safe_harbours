// Dates as the organisation sees them. The Worker's clock is UTC; the office is
// in Ontario, so "today" and "end of day" are worked out in its time zone.
export const ORG_TZ = 'America/Toronto';

/** Today's date there, as YYYY-MM-DD. */
export function todayInOrg(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ORG_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
