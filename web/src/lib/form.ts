// Validation shared by the site's form endpoints (api/contact, api/subscribe).

/**
 * True if the value contains a complete 10-digit number, in ANY formatting.
 * Validate by digit count, not by a specific separator layout: the client
 * (public/assets/forms.js) formats phones as "(416) 555-1234", and a
 * layout-specific check here once rejected every real submission. Digit count
 * matches what forms.js itself validates.
 */
export function isValidPhone(value: string): boolean {
  return value.replace(/\D/g, '').length === 10;
}

/**
 * Email validation pattern. This is the WHATWG / HTML5 `<input type="email">`
 * spec pattern - strict enough to catch real typos (missing @, bad domain,
 * spaces) without rejecting valid-but-unusual addresses.
 */
export const EMAIL_PATTERN =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

export function isValidEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value.trim());
}
