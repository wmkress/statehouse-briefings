export const PRACTICE_AREAS = [
  "Energy",
  "Health Care",
  "Gaming",
  "Labor",
  "Hospitality",
] as const;

export type PracticeArea = (typeof PRACTICE_AREAS)[number];

export function isPracticeArea(value: string): value is PracticeArea {
  return (PRACTICE_AREAS as readonly string[]).includes(value);
}
