import { describe, expect, it } from 'vitest';
import { isoDate, orgUtcOffset, todayInOrg } from './dates';

describe('dates as the organisation sees them', () => {
  it('writes a date as its UTC day, and an invalid date as nothing', () => {
    expect(isoDate(new Date('2026-03-03T23:30:00Z'))).toBe('2026-03-03');
    expect(isoDate(new Date('not a date'))).toBe('');
  });

  it('takes today in Ontario, not in UTC', () => {
    // 9:30 in the evening in Ontario on 1 July is already 2 July in UTC.
    expect(todayInOrg(new Date('2026-07-02T01:30:00Z'))).toBe('2026-07-01');
    expect(todayInOrg(new Date('2026-01-15T16:00:00Z'))).toBe('2026-01-15');
  });

  it('knows the office’s offset from UTC, summer and winter', () => {
    expect(orgUtcOffset('2026-12-31')).toBe('-05:00');
    expect(orgUtcOffset('2026-07-01')).toBe('-04:00');
  });
});
