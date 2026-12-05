import {
  ACTION_VERB_STARTERS,
  IDEAL_WORD_RANGE,
  LIMITS,
  SECTION_PATTERNS,
  STOPWORDS,
  STRONG_VERBS,
  WEAK_PHRASES,
} from "../constants";
import { countWords, normalizeForMatch, truncate } from "../text/normalize";
import { aliasesFor } from "../text/synonyms";
import { countOccurrences, tokenize } from "../text/tokenize";
import type { BulletAnalysis, ImpactResult, KeywordSpec, StuffingFlag } from "../types";
import { PRACTICAL_SECTIONS, splitResumeSections, type ResumeSectionName } from "./sections";

const METRIC_PATTERNS = [
  /\b\d+(?:[.,]\d+)?\s*(?:%|percent)/i,
  /\$\s?\d[\d,]*(?:\.\d+)?\s*[kmb]?/i,
  /\b\d[\d,]*\+?\s+(?:\w+\s+){0,3}(?:users|customers|clients|students|teams|projects|requests|transactions|orders|tickets|views|downloads|accounts|people|members|hours|days|minutes|seconds|apps|sites|features|tests|bugs|records|reports|stars|contributors|revenue|savings)\b/i,
  /\b[2-9]x\b/i,
  /\b\d+(?:[.,]\d+)?\s*[kmb]\b/i,
];

const BULLET_PREFIX = /^\s*(?:[-•*●▪◦▸►‣–—]|\d+[.)]|\([a-zA-Z0-9]+\))\s+(.+)$/;
const MAX_BULLETS = 40;
const TARGET_SECTIONS: ReadonlySet<ResumeSectionName> = new Set(["experience", "certifications", ...PRACTICAL_SECTIONS]);
const ACTION_VERBS = new Set([...ACTION_VERB_STARTERS, ...STRONG_VERBS].map((verb) => verb.toLowerCase()));
const DATE_ONLY = /^(?:(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+\d{4}|\d{1,2}\/\d{4}|(?:19|20)\d{2})(?:\s*(?:[-–—to]+|to)\s*(?:(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+\d{4}|\d{1,2}\/\d{4}|(?:19|20)\d{2}|present|current|now))?$/i;
const CONTACTISH = /^(?:[\w.+-]+@[\w-]+\.[\w.]+|(?:https?:\/\/|www\.)\S+|linkedin\.com\/\S+|github\.com\/\S+|\+?\d[\d\s().-]{7,}\d)$/i;

function extractMetrics(text: string): string[] {
  const metrics = new Set<string>();
  for (const pattern of METRIC_PATTERNS) {
    for (const match of text.match(pattern) ?? []) metrics.add(match.trim());
  }
  return [...metrics];
}

function firstWord(value: string): string {
  return value.trim().split(/\s+/)[0]?.toLowerCase().replace(/[^a-z]/g, "") ?? "";
}

function wordCountOf(value: string): number {
  return value.trim().split(/\s+/).filter(Boolean).length;
}

function startsWithWeakPhrase(value: string): boolean {
  const lower = value.toLowerCase().trim();
  return WEAK_PHRASES.some((phrase) => lower.startsWith(phrase));
}

function isActionLed(value: string): boolean {
  return ACTION_VERBS.has(firstWord(value)) || startsWithWeakPhrase(value);
}

function looksLikeMetadata(value: string): boolean {
  const clean = value.trim();
  if (!clean) return true;
  if (CONTACTISH.test(clean)) return true;
  if (DATE_ONLY.test(clean.replace(/[()]/g, "").trim())) return true;
  if (/^(?:19|20)\d{2}\s*[-–—]\s*(?:present|current|now|(?:19|20)\d{2})$/i.test(clean)) return true;
  // Short title/date/location context lines (e.g. "Role — Company, City" or "2022 - Present") are not bullets.
  const words = wordCountOf(clean);
  const hasMetric = extractMetrics(clean).length > 0;
  if (words <= 8 && !hasMetric && !/[.!?]/.test(clean) && /\b(?:19|20)\d{2}\b|present|current/i.test(clean)) return true;
  if (words <= 3 && !hasMetric) return true;
  return false;
}

function isPlausibleBullet(text: string, fromTargetSection: boolean): boolean {
  const clean = text.trim();
  if (clean.length < 25 || clean.length > 420) return false;
  if (looksLikeMetadata(clean)) return false;
  if (/^[A-Z][A-Z\s&/()-]{2,60}$/.test(clean)) return false; // ALL-CAPS heading remnant

  const words = wordCountOf(clean);
  if (words < 4) return false;
  const hasMetric = extractMetrics(clean).length > 0;
  const actionLed = isActionLed(clean);

  // Explicitly markerless lines inside Experience/Projects are common when PDF/DOCX strips bullets.
  if (fromTargetSection) {
    if (actionLed) return words >= 4;
    if (hasMetric && words >= 5) return true;
    // Conservative fallback: sentence-like accomplishment with enough content.
    return words >= 8 && /[.!?]$/.test(clean) && /\b(?:by|to|for|with|using|across|into|from)\b/i.test(clean);
  }

  // Outside target sections, keep the old conservative behavior: action-verb-led lines only.
  return actionLed && clean.length >= 30 && clean.length <= 320;
}

function splitMergedLine(line: string): string[] {
  const clean = line.trim();
  if (clean.length <= 220) return [clean];

  // Only split when a clear sentence boundary is followed by a new action-led clause.
  // This preserves facts while recovering merged bullets from PDF/DOCX text extraction.
  const parts = clean
    .split(/(?<=[.!?])\s+(?=(?:[A-Z][a-z]+|[A-Z]{2,})\b)/)
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length <= 1) return [clean];

  const bulletLikeParts = parts.filter((part) => isActionLed(part) || extractMetrics(part).length > 0);
  return bulletLikeParts.length >= 2 ? parts : [clean];
}

function collectFromLines(lines: string[], fromTargetSection: boolean, out: string[], seen: Set<string>): void {
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || out.length >= MAX_BULLETS) continue;

    const prefixed = BULLET_PREFIX.exec(line);
    const candidates = prefixed ? [prefixed[1].trim()] : splitMergedLine(line);

    for (const candidate of candidates) {
      const clean = candidate.replace(/^[-•*●▪◦▸►‣–—]\s+/, "").trim();
      if (!clean) continue;
      const prefixedCandidate = Boolean(prefixed);
      if (!prefixedCandidate && !isPlausibleBullet(clean, fromTargetSection)) continue;
      if (prefixedCandidate && (clean.length < 10 || looksLikeMetadata(clean))) continue;

      const key = normalizeForMatch(clean).replace(/\s+/g, " ");
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(clean);
      if (out.length >= MAX_BULLETS) return;
    }
  }
}

function detectBullets(resumeText: string): string[] {
  const bullets: string[] = [];
  const seen = new Set<string>();
  const sections = splitResumeSections(resumeText);

  // Prefer real Experience/Work History/Internships and Projects/Practical sections.
  for (const section of sections) {
    if (!TARGET_SECTIONS.has(section.name)) continue;
    collectFromLines(section.text.split(/\n+/), true, bullets, seen);
    if (bullets.length >= MAX_BULLETS) break;
  }

  // Fallback for resumes with missing/odd headings: keep legacy-style scan so we don't regress.
  if (bullets.length === 0) {
    collectFromLines(resumeText.split(/\n+/), false, bullets, seen);
  }

  return bullets.slice(0, MAX_BULLETS);
}

function detectStuffing(resumeText: string, keywords: KeywordSpec[], wordCount: number): StuffingFlag[] {
  const normalized = normalizeForMatch(resumeText);
  const per500 = Math.max(wordCount, 100) / 500;
  const flags: StuffingFlag[] = [];
  const seen = new Set<string>();

  const consider = (label: string, rawNeedle: string) => {
    const needle = normalizeForMatch(rawNeedle);
    if (!needle || needle.length < 4 || STOPWORDS.has(needle) || seen.has(needle)) return;
    const count = countOccurrences(normalized, needle);
    if (count <= LIMITS.stuffingThreshold) return;
    seen.add(needle);
    const density = count / per500;
    flags.push({
      keyword: label,
      count,
      densityPer500: Number(density.toFixed(1)),
      reason: `“${needle}” appears ${count} times (more than ${LIMITS.stuffingThreshold}). Repetition this dense reads as keyword stuffing, not experience.`,
      suggestion: "Keep 2–3 natural mentions and replace extras with concrete outcomes or related terminology.",
    });
  };

  for (const keyword of keywords) {
    let bestCount = 0;
    let bestAlias = keyword.key;
    for (const alias of aliasesFor(keyword.key)) {
      const normalizedAlias = normalizeForMatch(alias);
      const count = countOccurrences(normalized, normalizedAlias);
      if (count > bestCount) {
        bestCount = count;
        bestAlias = normalizedAlias;
      }
    }
    consider(keyword.label, bestAlias);
  }

  // Also flag repeated meaningful JD language that is not in the synonym dictionary.
  const jdVocabulary = new Set(
    tokenize(resumeText)
      .filter((token) => token.length >= 5 && !STOPWORDS.has(token))
      .slice(0, 80),
  );
  for (const token of jdVocabulary) consider(token.replace(/\b\w/g, (letter) => letter.toUpperCase()), token);

  return flags.sort((a, b) => b.count - a.count || b.densityPer500 - a.densityPer500);
}

/** Bullet quality, stuffing detection, section checklist and word-count health. */
export function analyzeImpact(resumeText: string, keywords: KeywordSpec[]): ImpactResult {
  const wordCount = countWords(resumeText);
  const rawBullets = detectBullets(resumeText);
  const openerCounts = new Map<string, number>();
  for (const bullet of rawBullets) {
    const opener = normalizeForMatch(bullet).split(/\s+/).slice(0, 3).join(" ");
    openerCounts.set(opener, (openerCounts.get(opener) ?? 0) + 1);
  }

  const bullets: BulletAnalysis[] = rawBullets.map((text, index) => {
    const lower = text.toLowerCase();
    const metrics = extractMetrics(text);
    const firstWord = text.split(/\s+/)[0]?.toLowerCase().replace(/[^a-z]/g, "");
    const strongVerb = STRONG_VERBS.includes(firstWord) ? firstWord : null;
    const weakPhrase = WEAK_PHRASES.find((phrase) => lower.includes(phrase)) ?? null;
    const opener = normalizeForMatch(text).split(/\s+/).slice(0, 3).join(" ");
    const repeated = (openerCounts.get(opener) ?? 0) >= 3;
    const hasMetric = metrics.length > 0;

    let rating: BulletAnalysis["rating"] = "medium";
    let tip: string | undefined;
    if (hasMetric && strongVerb && !weakPhrase) {
      rating = "strong";
    } else if (weakPhrase || repeated || (!hasMetric && !strongVerb)) {
      rating = "weak";
      tip = hasMetric
        ? "The number is good — swap the opening for a strong action verb."
        : weakPhrase
          ? `Replace “${weakPhrase}” with a verb such as “delivered” or “improved”.`
          : repeated
            ? "Vary the phrasing — three bullets start the same way."
            : "Add a measurable result (%, $, count) and lead with an action verb.";
    } else {
      tip = hasMetric ? "Strong evidence. Add an action verb to make ownership explicit." : "Try adding a measurable outcome.";
    }

    return { text: truncate(text, 260), index: index + 1, hasMetric, metrics, strongVerb, weakPhrase, repeated, rating, tip };
  });

  const sections = SECTION_PATTERNS.map(({ label, pattern, detail }) => ({
    label,
    present: pattern.test(resumeText),
    detail: pattern.test(resumeText) ? detail : `${label} could not be detected.`,
  }));

  const wordCountStatus: ImpactResult["wordCountStatus"] =
    wordCount < IDEAL_WORD_RANGE.min ? "low" : wordCount > IDEAL_WORD_RANGE.max ? "high" : "ideal";
  const stuffing = detectStuffing(resumeText, keywords, wordCount);
  const metricBulletCount = bullets.filter((bullet) => bullet.hasMetric).length;

  const suggestions: string[] = [];
  if (metricBulletCount < 2) suggestions.push("Add at least 2 quantified achievements (%, $, or counts) to your experience bullets.");
  if (bullets.some((bullet) => bullet.rating === "weak")) suggestions.push("Rewrite weak bullets using the action-verb hints shown above.");
  if (stuffing.length > 0) suggestions.push("Reduce repeated keywords — one clear mention per section is enough.");
  const missingSections = sections.filter((section) => !section.present).map((section) => section.label);
  if (missingSections.length > 0) suggestions.push(`Add missing sections: ${missingSections.join(", ")}.`);
  if (wordCountStatus === "low") suggestions.push(`Resume is ${wordCount} words; aim for ${IDEAL_WORD_RANGE.min}–${IDEAL_WORD_RANGE.max} words.`);
  if (wordCountStatus === "high") suggestions.push(`Resume is ${wordCount} words; tighten it toward ${IDEAL_WORD_RANGE.min}–${IDEAL_WORD_RANGE.max} words.`);
  if (suggestions.length === 0) suggestions.push("Impact looks solid — keep bullets metric-led and tailored per role.");

  return { bullets, stuffing, sections, wordCount, wordCountStatus, metricBulletCount, suggestions };
}
