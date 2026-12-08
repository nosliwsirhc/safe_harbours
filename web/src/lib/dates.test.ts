import { describe, expect, it } from 'vitest';
import { orgUtcOffset, todayInOrg } from './dates';

describe('dates as the organisation sees them', () => {
  it('takes today in Ontario, not in UTC', () => {
    // 9:30 in the evening in Ontario on 1 July is already 2 July in UTC.
    expect(todayInOrg(new Date('2026-07-02T01:30:00Z'))).toBe('2026-07-01');
    expect(todayInOrg(new Date('2026-01-15T16:00:00Z'))).toBe('2026-01-15');
  });

  it('gives the offset in force on a date: winter and summer', () => {
    expect(orgUtcOffset('2026-01-15')).toBe('-05:00');
    expect(orgUtcOffset('2026-07-15')).toBe('-04:00');
  });

  it('uses the offset at the END of a day the clocks change on', () => {
    expect(orgUtcOffset('2026-03-08')).toBe('-04:00'); // clocks go forward at 2 a.m.
    expect(orgUtcOffset('2026-11-01')).toBe('-05:00'); // clocks go back at 2 a.m.
  });

  it('falls back to standard time for a date it cannot read', () => {
    expect(orgUtcOffset('not a date')).toBe('-05:00');
  });
});
