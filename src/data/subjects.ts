/** Fixed set of subjects a note can be filed under. The list is closed:
 *  UI pickers, CLI flags and validation all derive from SUBJECTS, so a new
 *  subject is added here exactly once. */
export const SUBJECTS = [
  'MATH',
  'ENGLISH',
  'BENGALI',
  'COMPUTER',
  'CURRENT AFFAIRS',
  'STATIC GK',
  'HISTORY',
  'GEOGRAPHY',
  'BIOLOGY',
  'PHYSICS',
  'CHEMISTRY',
  'ECONOMY',
  'POLITY',
] as const;

export type Subject = (typeof SUBJECTS)[number];

/** Subject assigned when none is specified (also the DB column default). */
export const DEFAULT_SUBJECT: Subject = 'STATIC GK';

export function isValidSubject(value: string): value is Subject {
  return (SUBJECTS as readonly string[]).includes(value);
}
