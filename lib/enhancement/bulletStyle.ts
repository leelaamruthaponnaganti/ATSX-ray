import { ACTION_VERB_STARTERS } from "../constants.ts";

export const BULLET_PREFIX = /^\s*(?:[-•*●▪◦]|\d+[.)])\s+(.+)$/;

const WEAK_REPLACEMENTS: [RegExp, string][] = [
  [/\bresponsible for\b/gi, "delivered"],
  [/\bworked on\b/gi, "contributed to"],
  [/\bhelped with\b/gi, "supported"],
  [/\bhelping with\b/gi, "supporting"],
  [/\bassisted with\b/gi, "supported"],
  [/\bassisted in\b/gi, "supported"],
  [/\bparticipated in\b/gi, "contributed to"],
  [/\binvolved in\b/gi, "contributed to"],
  [/\bhelped to\b/gi, "improved"],
  [/\bduties included\b/gi, "owned"],
  [/\btasked with\b/gi, "owned"],
];

const ACCEPTED_VERBS = new Set([
  ...ACTION_VERB_STARTERS.map((verb) => verb.toLowerCase()),
  "contributed",
  "supporting",
]);

export function stripBulletMarker(value: string): string {
  return BULLET_PREFIX.exec(value.trim())?.[1]?.trim() ?? value.trim();
}

export function applyWeakReplacements(value: string): string {
  let clean = value.trim();
  for (const [pattern, replacement] of WEAK_REPLACEMENTS) clean = clean.replace(pattern, replacement);
  return clean.replace(/\brealtime\b/gi, "real-time");
}

export function chooseVerb(text: string): string {
  const lower = text.toLowerCase();
  if (/application|website|web app|platform|system/.test(lower)) return "Engineered";
  if (/improv|optimi|reduc|increas|lift|speed|performance|latency/.test(lower)) return "Optimized";
  if (/test|quality|bug|defect|coverage/.test(lower)) return "Implemented";
  if (/design|ui|layout|accessib|component/.test(lower)) return "Designed";
  if (/mentor|led|lead|team|stakeholder|coordinat/.test(lower)) return "Led";
  if (/maintain|support|fix|triage|troubleshoot|ticket|incident/.test(lower)) return "Resolved";
  if (/build|develop|creat|implement|deploy/.test(lower)) return "Built";
  return "Delivered";
}

export function isStrongBulletStarter(value: string): boolean {
  const firstWord = value.trim().split(/\s+/)[0]?.toLowerCase().replace(/[^a-z]/g, "") ?? "";
  return ACCEPTED_VERBS.has(firstWord);
}

export function sentenceCase(value: string): string {
  const clean = value.trim();
  return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : clean;
}

export function polishBullet(value: string): string {
  return `${sentenceCase(value).replace(/[.;,]+$/, "")}.`;
}

/** Ensure a rewritten bullet leads with a real action verb without changing its facts. */
export function forceStrongStart(raw: string): string {
  const clean = applyWeakReplacements(stripBulletMarker(raw));
  if (!clean) return clean;
  const started = isStrongBulletStarter(clean) ? clean : `${chooseVerb(clean)} ${clean}`;
  return polishBullet(started);
}
