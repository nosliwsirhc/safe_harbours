import { describe, expect, it } from 'vitest';
import { isValidCampaignSlug, normalizeSlug } from './reserved-slugs';

describe('the web address of a campaign page', () => {
  it('is stored without the slashes or capitals it was typed with', () => {
    expect(normalizeSlug('/Spring-Campaign/')).toBe('spring-campaign');
    expect(normalizeSlug('  spring-campaign ')).toBe('spring-campaign');
  });

  it('accepts one part of lowercase words and dashes', () => {
    for (const s of ['spring-campaign', 'open-house-2027', '/spring-campaign']) expect(isValidCampaignSlug(s)).toBe(true);
    // The save endpoint also asks that the address arrive already in its stored form.
    expect(normalizeSlug('/spring-campaign')).not.toBe('/spring-campaign');
  });

  it('refuses an address in several parts, which the editor could never open again', () => {
    for (const s of ['campaigns/spring', 'a/b/c']) expect(isValidCampaignSlug(s)).toBe(false);
  });

  it('refuses reserved names and odd shapes', () => {
    for (const s of ['', 'admin', 'api', 'resources', 'careers', 'our-story', 'spring--campaign', '-spring', 'spring_campaign', '..', 'a%2fb']) {
      expect(isValidCampaignSlug(s)).toBe(false);
    }
  });
});
