import { ACTION_VERB_STARTERS } from "../constants.ts";

export const BULLET_PREFIX = /^\s*(?:[-•*●▪◦▫■□\u2610]|\d+[.)])\s+(.+)$/;

const WEAK_REPLACEMENTS: [RegExp, string][] = [
  [/\bresponsible for\b/gi, "delivered"],
  [/\bworked on\b/gi, "contributed to"],
  [/\bhelped with\b/gi, "supported"],
  [/\bhelping with\b/gi, "support for"],
  [/\bassisted with\b/gi, "supported"],
  [/\bassisted in\b/gi, "supported"],
  [/\bparticipated in\b/gi, "contributed to"],
  [/\binvolved in\b/gi, "contributed to"],
  [/\bhelped to\b/gi, "improved"],
  [/\bduties included\b/gi, "owned"],
  [/\btasked with\b/gi, "owned"],
];

// Second choice when the obvious replacement verb is already in the bullet.
const REPLACEMENT_VARIANTS: Record<string, string[]> = {
  delivered: ["delivered", "managed", "owned"],
  "contributed to": ["contributed to", "supported", "partnered on"],
  supported: ["supported", "handled", "assisted with"],
  "support for": ["support for", "assistance with"],
  improved: ["improved", "strengthened"],
  owned: ["owned", "managed"],
};

function replacementFor(replacement: string, current: string): string {
  const used = new Set(current.toLowerCase().match(/\b[a-z]+\b/g) ?? []);
  const variants = REPLACEMENT_VARIANTS[replacement] ?? [replacement];
  return variants.find((variant) => !used.has(variant.split(" ")[0])) ?? replacement;
}

const ACCEPTED_VERBS = new Set([
  ...ACTION_VERB_STARTERS.map((verb) => verb.toLowerCase()),
  "contributed",
  "supporting",
  // Common past-tense starters that are strong enough and must not get a second verb.
  "handled",
  "fixed",
  "gained",
  "earned",
  "completed",
  "learned",
  "achieved",
  "attended",
  // Irregular past tense, common in achievement lines ("Won first prize").
  "won",
  "led",
  "built",
  "wrote",
  "made",
  "ran",
  "spoke",
  "taught",
  "grew",
]);

export function stripBulletMarker(value: string): string {
  let text = value.trim();
  // Extraction often stacks markers ("- □ text"); strip every layer.
  for (let inner = BULLET_PREFIX.exec(text)?.[1]?.trim(); inner; inner = BULLET_PREFIX.exec(text)?.[1]?.trim()) {
    text = inner;
  }
  return text;
}

export function applyWeakReplacements(value: string): string {
  let clean = value.trim();
  for (const [pattern, replacement] of WEAK_REPLACEMENTS) {
    clean = clean.replace(pattern, () => replacementFor(replacement, clean));
  }
  return clean.replace(/\brealtime\b/gi, "real-time");
}

export function chooseVerb(text: string): string {
  const lower = text.toLowerCase();
  if (/\b(?:application|website|web app|platform|system)\b/.test(lower)) return "Engineered";
  if (/\b(?:improv|optimi|reduc|increas|lift|speed|performance|latency)/.test(lower)) return "Optimized";
  if (/\b(?:test|testing|quality|bug|defect|coverage)\b/.test(lower)) return "Implemented";
  if (/\bui\b|\b(?:design|layout|accessib|component)/.test(lower)) return "Designed";
  if (/\b(?:mentor|led|lead|team|stakeholder|coordinat)/.test(lower)) return "Led";
  if (/\b(?:maintain|support|fix|triage|troubleshoot|ticket|incident)/.test(lower)) return "Resolved";
  if (/\b(?:build|develop|creat|implement|deploy)/.test(lower)) return "Built";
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

/** "Delivered Gained hands-on..." -> "Gained hands-on..." */
export function collapseLeadingVerbs(value: string): string {
  const match = /^([A-Za-z]+)\s+([A-Za-z]+)\b/.exec(value);
  if (!match) return value;
  const first = match[1].toLowerCase();
  const second = match[2].toLowerCase();
  return ACCEPTED_VERBS.has(first) && ACCEPTED_VERBS.has(second) ? value.slice(match[1].length).trim() : value;
}

/** Ensure a rewritten bullet leads with a real action verb without changing its facts. */
export function forceStrongStart(raw: string): string {
  const clean = collapseLeadingVerbs(applyWeakReplacements(stripBulletMarker(raw)));
  if (!clean) return clean;
  const started = isStrongBulletStarter(clean) ? clean : `${chooseVerb(clean)} ${clean}`;
  return polishBullet(started);
}
