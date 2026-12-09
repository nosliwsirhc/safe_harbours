import { describe, expect, it } from 'vitest';
import { readingMinutes, withContents } from './article-contents';

describe('the contents list', () => {
  it('gives each section heading an id, as WordPress made them, and lists them in order', () => {
    const { body, headings } = withContents(
      '<p>Intro</p><h2>What Is a Foster Agency?</h2><p>x</p><h2 style="text-align:center;"><strong>1. Safe Harbours (that’s us)</strong></h2><h3>Not listed</h3>',
    );
    expect(headings).toEqual([
      { id: 'what-is-a-foster-agency', text: 'What Is a Foster Agency?' },
      { id: '1-safe-harbours-thats-us', text: '1. Safe Harbours (that’s us)' },
    ]);
    expect(body).toBe(
      '<p>Intro</p><h2 id="what-is-a-foster-agency">What Is a Foster Agency?</h2><p>x</p><h2 style="text-align:center;" id="1-safe-harbours-thats-us"><strong>1. Safe Harbours (that’s us)</strong></h2><h3>Not listed</h3>',
    );
  });

  it('keeps ids apart when two headings read the same, and reads entities as text', () => {
    const { headings } = withContents('<h2>Costs &amp; pay</h2><h2>Costs &amp; pay</h2><h2> </h2>');
    expect(headings).toEqual([
      { id: 'costs-pay', text: 'Costs & pay' },
      { id: 'costs-pay-2', text: 'Costs & pay' },
    ]);
  });
});

describe('the reading time', () => {
  it('counts about 200 words a minute, and at least one minute', () => {
    expect(readingMinutes(`<p>${'word '.repeat(1474)}</p>`)).toBe(7);
    expect(readingMinutes('<p>Short.</p>')).toBe(1);
    expect(readingMinutes('')).toBe(1);
  });
});
