// An enquiry from the site's contact forms, in the shape both the team's email
// and FileDrop take. Pure: no Worker bindings, so it can be tested on its own.
//
// FileDrop's rules for what it accepts are in its own plan for website
// enquiries (section 7): `{ type, data }`, no other keys; a blank value counts
// as not given; text at most 254 characters, the message at most 5,000; an
// unanswered screening question is null or left out, never false.

/** The form key (data-role) of the foster-parent enquiry; see FORMS in lib/form-conversions.ts. */
export const FOSTER_PARENT_ROLE = 'Recruitment: Foster Parents';

/** The foster-parent form's screening questions, as WordPress asks them. The keys are FileDrop's. */
export const SCREENING_QUESTIONS = [
  { key: 'crimeConviction', label: 'Serious crime', question: 'Has anyone in your home ever been convicted of a serious crime and/or a crime involving a child?' },
  { key: 'childWelfareInvestigation', label: 'Child welfare', question: 'Has anyone in your home ever been the subject of a child welfare investigation?' },
  { key: 'substanceUse', label: 'Substance abuse', question: 'Do any of the people in your home have any active substance abuse issues (alcoholism, drug abuse)?' },
  { key: 'smoking', label: 'Smoking', question: 'Do any of the people in your home smoke any recreational products (tobacco, marijuana)?' },
] as const;

export type ScreeningKey = (typeof SCREENING_QUESTIONS)[number]['key'];
/** true = Yes, false = No, null = not answered. */
export type Screening = Record<ScreeningKey, boolean | null>;

/** The longest text FileDrop takes in one field, and in the message. */
export const MAX_TEXT = 254;
export const MAX_MESSAGE = 5000;

export interface Enquiry {
  first: string;
  last: string;
  email: string;
  phone: string;
  /** City or region the person gave (the foster-parent form asks for it). */
  region: string;
  /** The form's category: FOSTER_PARENT_ROLE, or "Website contact". */
  role: string;
  message: string;
  screening: Screening;
}

/** A yes/no answer as the form sends it: "yes" → true, "no" → false, anything else → not answered. */
export function screeningAnswer(value: unknown): boolean | null {
  return value === 'yes' ? true : value === 'no' ? false : null;
}

/** The four answers from a submitted form's fields. */
export function readScreening(data: Record<string, unknown>): Screening {
  const out = {} as Screening;
  for (const { key } of SCREENING_QUESTIONS) out[key] = screeningAnswer(data[key]);
  return out;
}

export const isFosterParentEnquiry = (e: Enquiry): boolean => e.role === FOSTER_PARENT_ROLE;

/** A yes/no answer as the team's email shows it. */
export const answerText = (a: boolean | null): string => (a === true ? 'Yes' : a === false ? 'No' : 'Not answered');

/** A text field as FileDrop takes it: trimmed, without the NUL character (which nobody types and FileDrop refuses). '' = not given. */
export const fileDropText = (value: string): string => value.split(String.fromCharCode(0)).join('').trim();

/**
 * The screening answers for the team's email, empty unless it is a foster-parent
 * enquiry. `label` is short, for the email's label column; `question` is the
 * full question, for the plain-text part.
 */
export function screeningRows(e: Enquiry): { label: string; question: string; value: string }[] {
  if (!isFosterParentEnquiry(e)) return [];
  return SCREENING_QUESTIONS.map(({ key, label, question }) => ({ label, question, value: answerText(e.screening[key]) }));
}

/**
 * The JSON FileDrop takes. The website decides the type: the foster-parent form
 * sends enquiry.foster_parent, everything else enquiry.contact. Blank fields are
 * left out, as are unanswered questions; a NUL character (which nobody types and
 * FileDrop refuses) is dropped.
 */
export function fileDropBody(e: Enquiry): string {
  const data: Record<string, unknown> = {};
  for (const key of ['first', 'last', 'email', 'phone', 'region', 'role', 'message'] as const) {
    const value = fileDropText(e[key]);
    if (value) data[key] = value;
  }
  if (isFosterParentEnquiry(e)) {
    const screening: Partial<Screening> = {};
    for (const { key } of SCREENING_QUESTIONS) if (e.screening[key] !== null) screening[key] = e.screening[key];
    if (Object.keys(screening).length > 0) data.screening = screening;
  }
  return JSON.stringify({ type: isFosterParentEnquiry(e) ? 'enquiry.foster_parent' : 'enquiry.contact', data });
}
