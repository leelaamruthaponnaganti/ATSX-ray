import { extractKeywords } from "../analysis/keywords";
import {
  PRACTICAL_SECTIONS,
  sectionText,
  splitResumeSections,
  type ResumeSection,
  type ResumeSectionName,
} from "./sections";
import { escapeRegExp, normalizeForMatch } from "../text/normalize";
import {
  aliasesFor,
  canonicalFor,
  categoryFor,
  displayLabel,
  isGenuineSkillTerm,
  isJunkSkillTerm,
} from "../text/synonyms";
import type { EnhanceRequest } from "../types";
import {
  applyWeakReplacements,
  chooseVerb,
  collapseLeadingVerbs,
  isStrongBulletStarter,
  polishBullet,
  stripBulletMarker,
} from "./bulletStyle";
import { dedupeResumeDocument, emptyResumeDocument, parseStructuredResume, type ResumeSkillGroup } from "./resumeStructure";
import { DEFAULT_RESUME_TEMPLATE, renderStructuredResume } from "./resumeTemplates";

export interface TailorOutput {
  enhancedText: string;
  changes: string[];
  keywordsWoven: string[];
}

const BULLET_PREFIX = /^\s*(?:[-•*●▪◦▸►‣–—]|\d+[.)])\s+(.+)$/;
const VAGUE_TOOL_PATTERN =
  /\b(?:using|with)\s+(?:these|the|various|multiple)\s+(?:tools|technologies|tech stack|frameworks|libraries)\b/gi;
const SUPPORT_SKILL_KEYS = new Set([
  "customer service",
  "it support",
  "ticketing",
  "crm",
  "email support",
  "live chat support",
  "escalation management",
  "sla management",
  "client handling",
]);
const TOOL_SKILL_KEYS = new Set([
  "git",
  "devops",
  "excel",
  "jira",
  "ci/cd",
  "docker",
  "kubernetes",
  "aws",
  "azure",
  "gcp",
  "monitoring",
  "postman",
  "microsoft office",
  "cloud computing",
  "linux",
  "shell scripting",
  "networking",
]);

function unique(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const clean = value.trim().replace(/\s+/g, " ");
    if (!clean) continue;
    const key = normalizeForMatch(clean);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }
  return result;
}

function toSkillKeys(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const normalized = normalizeForMatch(value);
    const key = canonicalFor(normalized);
    if (!key || !isGenuineSkillTerm(key) || seen.has(key)) continue;
    seen.add(key);
    result.push(key);
  }
  return result;
}

function pickSkills(input: EnhanceRequest, resumeText: string, resumeSkills: ResumeSkillGroup[]): string[] {
  const resumeNormalized = normalizeForMatch(resumeText);
  const supported = (key: string) => containsSkill(resumeNormalized, key);
  // Only skills the resume already proves: no JD-only or missing-keyword injection.
  const fromResume = resumeSkills
    .flatMap((group) => group.items)
    .map((item) => canonicalFor(normalizeForMatch(item)) ?? normalizeForMatch(item));
  const fromJd = extractKeywords(input.jobDescription).map((keyword) => keyword.key);
  const fromRequest = input.missingKeywords.map((keyword) => canonicalFor(normalizeForMatch(keyword)) ?? normalizeForMatch(keyword));
  return toSkillKeys([...fromResume, ...fromJd, ...fromRequest].filter(supported)).slice(0, 10);
}

function containsSkill(normalizedText: string, key: string): boolean {
  const padded = ` ${normalizedText} `;
  return aliasesFor(key).some((alias) => {
    const normalizedAlias = normalizeForMatch(alias);
    // Whole-token match: "ts" must not hit "reports", "r" must not hit every word.
    return normalizedAlias.length > 0 && padded.includes(` ${normalizedAlias} `);
  });
}

// Always-kept fundamentals: proven by the resume and useful for any software role.
const CORE_SKILL_KEYS = new Set([
  "html",
  "css",
  "sql",
  "javascript",
  "typescript",
  "python",
  "git",
  "rest api",
  "web applications",
  "oop",
  "data structures",
  "dbms",
]);

// Languages that have no synonym group, so an off-role one must be matched directly.
const OFF_ROLE_LANGUAGE_ITEMS = new Set(["c", "c programming", "assembly", "perl"]);

/** Skill keys the target role and job description actually ask for. */
function relevantSkillKeys(input: EnhanceRequest): Set<string> {
  const keys = new Set(extractKeywords(input.jobDescription).map((keyword) => keyword.key));
  for (const keyword of input.missingKeywords) {
    const key = canonicalFor(normalizeForMatch(keyword));
    if (key) keys.add(key);
  }
  for (const token of normalizeForMatch(input.targetRole).split(/\s+/)) {
    const key = canonicalFor(token);
    if (key) keys.add(key);
  }
  return keys;
}

/**
 * Keep resume skills that matter for the target role. Soft skills, tools,
 * core fundamentals and unknown-but-real resume items stay; an off-role
 * language (say C for a Python fullstack role) is dropped.
 */
function pruneOffRoleSkills(groups: ResumeSkillGroup[], input: EnhanceRequest): ResumeSkillGroup[] {
  const relevant = relevantSkillKeys(input);
  if (relevant.size === 0) return groups;
  const roleText = ` ${normalizeForMatch(`${input.targetRole} ${input.jobDescription} ${input.missingKeywords.join(" ")}`)} `;
  return groups
    .map((group) => ({
      label: group.label,
      items: group.items.filter((item) => {
        const rawKey = normalizeForMatch(item);
        if (OFF_ROLE_LANGUAGE_ITEMS.has(rawKey)) return roleText.includes(` ${rawKey} `);
        const key = canonicalFor(rawKey);
        if (!key) return true;
        if (categoryFor(key) === "soft" || TOOL_SKILL_KEYS.has(key) || CORE_SKILL_KEYS.has(key)) return true;
        return relevant.has(key);
      }),
    }))
    .filter((group) => group.items.length > 0);
}

function markIfNew(key: string, originalNormalized: string, added: Set<string>): void {
  if (!containsSkill(originalNormalized, key)) added.add(key);
}

function skillPhrase(key: string): string {
  switch (key) {
    case "git":
      return "Git/GitHub version control";
    case "devops":
      return "collaborative DevOps workflows";
    case "web applications":
      return "web application development";
    case "real-time applications":
      return "real-time application development";
    case "customer service":
      return "customer service delivery";
    case "it support":
      return "IT support practices";
    case "ticketing":
      return "Ticketing & Incident Management";
    default:
      return displayLabel(key);
  }
}

function joinWithAnd(values: string[]): string {
  if (values.length <= 1) return values[0] ?? "";
  if (values.length === 2) return `${values[0]} and ${values[1]}`;
  return `${values.slice(0, -1).join(", ")} and ${values[values.length - 1]}`;
}

function relevantBulletSkills(text: string, skillKeys: string[]): string[] {
  const lower = text.toLowerCase();
  const preferred: string[] = [];
  if (/\busing these (?:tools|technologies|tech stack|frameworks)\b/.test(lower)) {
    preferred.push("git", "devops");
  }
  if (/version control|git|github|repository|repo|branch/.test(lower)) preferred.push("git");
  if (/devops|deploy|pipeline|ci|cd|build/.test(lower)) preferred.push("devops");
  if (/application|website|web app|realtime|real-time/.test(lower)) {
    preferred.push("real-time applications", "web applications");
  }
  if (/test|bug|quality|coverage|defect/.test(lower)) preferred.push("testing");
  if (/customer|client|support|ticket|incident|call/.test(lower)) {
    preferred.push("customer service", "it support", "ticketing");
  }
  if (/data|report|spreadsheet|excel|dashboard/.test(lower)) preferred.push("excel", "data analysis");
  if (/cloud|aws|azure|server|infrastructure/.test(lower)) preferred.push("aws", "azure", "devops");
  return unique(preferred.filter((key) => skillKeys.includes(key)));
}

function rewriteBullet(
  raw: string,
  skillKeys: string[],
  originalNormalized: string,
  added: Set<string>,
): string {
  let clean = collapseLeadingVerbs(applyWeakReplacements(stripBulletMarker(raw)));
  if (/realtime application\b/i.test(clean)) clean = clean.replace(/realtime application\b/i, "real-time application");
  if (/real-time application\b/i.test(clean) && skillKeys.includes("web applications")) {
    clean = clean.replace(/real-time application\b/i, "real-time web application");
  }
  if (!isStrongBulletStarter(clean)) {
    clean = `${chooseVerb(clean)} ${clean}`;
  } else if (/^developed\b/i.test(clean) && /application|app\b|website|system/.test(clean.toLowerCase())) {
    clean = clean.replace(/^developed\b/i, "Engineered");
  }
  VAGUE_TOOL_PATTERN.lastIndex = 0;
  if (VAGUE_TOOL_PATTERN.test(clean)) {
    const tools = relevantBulletSkills(clean, skillKeys).slice(0, 2);
    const fallback = skillKeys.filter((key) => categoryFor(key) !== "soft").slice(0, 2);
    // Never re-word a bullet with a skill it already mentions.
    const selected = (tools.length > 0 ? tools : fallback)
      .filter((key) => !containsSkill(normalizeForMatch(clean), key))
      .slice(0, 2);
    VAGUE_TOOL_PATTERN.lastIndex = 0;
    clean = selected.length > 0
      ? clean.replace(VAGUE_TOOL_PATTERN, `utilizing ${joinWithAnd(selected.map(skillPhrase))}`)
      : clean.replace(VAGUE_TOOL_PATTERN, "").replace(/\s{2,}/g, " ").replace(/\s+([.,;:])/g, "$1");
    for (const key of selected) markIfNew(key, originalNormalized, added);
  }
  return polishBullet(clean);
}

function rewriteSectionBody(
  section: ResumeSection,
  skillKeys: string[],
  originalNormalized: string,
  added: Set<string>,
): { text: string; bulletCount: number } {
  let bulletCount = 0;
  const lines: string[] = [];
  for (const line of section.text.split(/\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const bullet = BULLET_PREFIX.exec(trimmed);
    if (bullet) {
      lines.push(`- ${rewriteBullet(bullet[1] ?? "", skillKeys, originalNormalized, added)}`);
      bulletCount += 1;
    } else {
      lines.push(trimmed);
    }
  }
  return { text: lines.join("\n"), bulletCount };
}

function skillKeyFor(value: string): string {
  const direct = canonicalFor(value);
  if (direct) return direct;
  const lower = normalizeForMatch(value);
  if (/git|github|version control/.test(lower)) return "git";
  if (/devops/.test(lower)) return "devops";
  if (/real.time application|realtime application/.test(lower)) return "real-time applications";
  if (/web application|web app/.test(lower)) return "web applications";
  if (/customer|incident|ticket|service desk|help desk/.test(lower)) return "customer service";
  if (/excel|spreadsheet/.test(lower)) return "excel";
  return lower;
}

function skillGroupLabel(value: string, preserveAllOriginal: boolean): string {
  const key = skillKeyFor(value);
  if (preserveAllOriginal && !isGenuineSkillTerm(value)) return "Personal";
  if (categoryFor(key) === "soft") return "Soft Skills";
  if (SUPPORT_SKILL_KEYS.has(key) || /customer|incident|ticket|support|chat/i.test(value)) return "Customer Support";
  if (TOOL_SKILL_KEYS.has(key)) return "Tools";
  return "Technical Skills";
}

function skillGroupsFrom(
  sectionBody: string,
  skillKeys: string[],
  originalNormalized: string,
  added: Set<string>,
  preserveAllOriginal: boolean,
): ResumeSkillGroup[] {
  const parts = sectionBody
    .split(/\n/)
    .map((line) => line.replace(/^[A-Za-z &]+:\s*/, "").trim())
    .filter(Boolean)
    .flatMap((line) => line.split(/[,;|•]+/))
    .map((part) => part.trim())
    .filter(Boolean);

  const accepted = parts.filter((part) =>
    preserveAllOriginal ? !isJunkSkillTerm(part) : isGenuineSkillTerm(part),
  );
  const wanted = preserveAllOriginal
    ? skillKeys.filter((key) => categoryFor(key) === "soft")
    : skillKeys;

  for (const key of wanted) {
    if (accepted.some((part) => containsSkill(normalizeForMatch(part), key))) continue;
    // In SKILLS keep the plain skill name; phrased variants are only for bullet prose.
    accepted.push(displayLabel(key));
    markIfNew(key, originalNormalized, added);
  }

  const groups: ResumeSkillGroup[] = [];
  for (const item of unique(accepted).slice(0, 24)) {
    const label = skillGroupLabel(item, preserveAllOriginal);
    let group = groups.find((candidate) => candidate.label === label);
    if (!group) {
      group = { label, items: [] };
      groups.push(group);
    }
    if (group.items.length < 10 && !group.items.some((value) => normalizeForMatch(value) === normalizeForMatch(item))) {
      group.items.push(item);
    }
  }
  return groups;
}

const GERUNDS: Record<string, string> = {
  built: "building",
  led: "leading",
  made: "making",
  wrote: "writing",
  won: "winning",
  ran: "running",
  took: "taking",
  gave: "giving",
  got: "getting",
  set: "setting",
  put: "putting",
  did: "doing",
  was: "being",
  drew: "drawing",
  chose: "choosing",
  drove: "driving",
  spoke: "speaking",
  taught: "teaching",
};

/** "designed a site" -> "designing a site" so the summary reads as a phrase, not a past-tense clause. */
function gerundize(phrase: string): string {
  const [first = "", ...rest] = phrase.trim().split(/\s+/);
  const lower = first.toLowerCase();
  const verb = GERUNDS[lower]
    ?? (lower.endsWith("ied") ? `${lower.slice(0, -3)}ying` : lower.endsWith("ed") && lower.length > 3 ? `${lower.slice(0, -2)}ing` : lower);
  return [verb, ...rest].join(" ");
}

function cleanFocusLine(value: string): string {
  const cleaned = collapseLeadingVerbs(
    stripBulletMarker(value)
      .replace(/^(?:responsible for|worked on|helped with|helping with|assisted with|assisted in|participated in|involved in)\s+/i, ""),
  );
  return cleaned
    .replace(/\s+using these (?:tools|technologies|tech stack|frameworks)\b/i, "")
    .replace(/[.]$/, "")
    .slice(0, 120);
}

function focusFrom(sections: ResumeSection[]): string {
  const preferredNames: ResumeSectionName[] = ["experience", "achievements", "hackathons", "coursework", "projects", "summary", "other"];
  for (const name of preferredNames) {
    const body = sectionText(sections, [name]);
    const lines = body.split(/\n/).map((value) => value.trim()).filter(Boolean);
    const line =
      lines.find((value) => BULLET_PREFIX.test(value) && value.length > 18 && value.length < 180) ??
      lines.find((value) => value.length > 18 && value.length < 180 && !/[\w.+-]+@/.test(value));
    if (line) return cleanFocusLine(line);
  }
  return "";
}

export function mentionsCompany(text: string, company: string): boolean {
  const normalizedCompany = normalizeForMatch(company);
  if (!normalizedCompany) return false;
  const normalizedText = normalizeForMatch(text);
  if (normalizedText.includes(normalizedCompany)) return true;
  const domain = company.toLowerCase().match(/[a-z0-9-]+(?:\.[a-z0-9-]+)+/)?.[0];
  return Boolean(domain && normalizedText.includes(normalizeForMatch(domain)));
}

export function stripCompanyMentions(text: string, company: string): string {
  let clean = text;
  const candidates = [company.trim(), company.toLowerCase().match(/[a-z0-9-]+(?:\.[a-z0-9-]+)+/)?.[0] ?? ""];
  for (const candidate of unique(candidates)) {
    if (!candidate) continue;
    const escaped = escapeRegExp(candidate).replace(/\s+/g, "\\s+");
    clean = clean.replace(new RegExp(`\\b${escaped}\\b`, "gi"), "");
  }
  return clean
    .replace(/\s*'s\b/gi, "")
    .replace(/\b(?:at|for|with)\s+(?:the\s+)?$/i, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([.,;])/g, "$1")
    .trim();
}

function qualificationPhrase(sections: ResumeSection[]): string {
  const education = sectionText(sections, ["education"]);
  const degree = education
    .split(/\n/)
    .map((line) => cleanFocusLine(line).replace(/\b(?:19|20)\d{2}\b/g, "").replace(/[,\s]+$/, "").trim())
    .find((line) => /\b(b\.?\s?(?:tech|e|sc|com|ca|a)|m\.?\s?(?:tech|ba|ca|sc|com|a)|bachelor|master|mba|bba|ph\.?d|diploma|intermediate|12th|higher secondary|ssc|10th|secondary)\b/i.test(line));
  return degree ? degree.replace(/\s+/g, " ").slice(0, 90) : "";
}

function buildSummary(
  sections: ResumeSection[],
  input: EnhanceRequest,
  skillKeys: string[],
  originalNormalized: string,
): string {
  // Grounded in real resume facts only; never echo the target role/company name.
  const demonstrated = skillKeys
    .filter((key) => containsSkill(originalNormalized, key))
    .slice(0, 4)
    .map(displayLabel);
  const qualification = qualificationPhrase(sections);
  const focus = focusFrom(sections);
  // "Gained hands-on experience building APIs" already says it; do not repeat it.
  const focusPhrase = gerundize(focus.replace(/^\S+\s+hands-on experience\b\s*/i, ""));
  const start =
    (qualification && `${qualification} graduate`) ||
    (input.experienceLevel === "Fresher / Graduate" ? "Recent graduate" : "Professional");
  const strengths = demonstrated.length > 0
    ? `with practical skills in ${joinWithAnd(demonstrated)}`
    : focus
      ? `with hands-on experience in ${focusPhrase}`
      : "with a practical, job-ready foundation";
  const proof = demonstrated.length > 0 && focus
    ? ` Demonstrated through ${focusPhrase}.`
    : " Ready to contribute reliably and learn quickly in a professional environment.";
  const summary = `${start} ${strengths}.${proof}`;
  return stripCompanyMentions(summary, input.targetCompany).replace(/^[+\-*/:|\s]+/, "").trim();
}

function mergeGroups(groups: ResumeSkillGroup[]): ResumeSkillGroup[] {
  const result: ResumeSkillGroup[] = [];
  for (const group of groups) {
    const existing = result.find((item) => normalizeForMatch(item.label) === normalizeForMatch(group.label));
    if (!existing) {
      result.push({ ...group, items: [...group.items] });
      continue;
    }
    for (const item of group.items) {
      if (!existing.items.some((value) => normalizeForMatch(value) === normalizeForMatch(item))) existing.items.push(item);
    }
  }
  return result;
}

/** Deterministic, truthful resume rewriting that preserves the user's real sections. */
export function tailorResume(input: EnhanceRequest): TailorOutput {
  // Always parse the full raw extracted resume text (never partial slices).
  const source = parseStructuredResume(input.resumeText);
  const sections = splitResumeSections(input.resumeText);
  const skillKeys = pickSkills(input, input.resumeText, source.skills);
  const originalNormalized = normalizeForMatch(input.resumeText);
  const added = new Set<string>();
  const changes: string[] = [];

  // Start from full source document so no real section/data is dropped.
  const document = emptyResumeDocument();
  document.header = source.header.length ? source.header.slice() : [];
  document.summary = buildSummary(sections, input, skillKeys, originalNormalized) || source.summary;
  document.education = source.education.slice();
  document.certifications = source.certifications.slice();
  document.achievements = (source.achievements ?? []).slice();
  document.projectsHeading = source.projectsHeading;
  document.certificationsHeading = source.certificationsHeading ?? "";
  document.achievementsHeading = source.achievementsHeading ?? "";
  document.additional = source.additional.map((b) => ({ heading: b.heading, lines: b.lines.slice() }));
  document.experience = source.experience.map((e) => ({ ...e, details: e.details.slice(), bullets: e.bullets.slice() }));
  document.projects = source.projects.map((e) => ({ ...e, details: e.details.slice(), bullets: e.bullets.slice() }));

  const mergedSkills = mergeGroups([
    ...source.skills.map((group) => ({ label: group.label, items: [...group.items] })),
    ...skillGroupsFrom(sectionText(sections, ["skills"]), skillKeys, originalNormalized, added, false),
    ...skillGroupsFrom(sectionText(sections, ["personalSkills"]), skillKeys, originalNormalized, added, true),
  ]);
  for (const group of source.skills) {
    const existing = mergedSkills.find((g) => normalizeForMatch(g.label) === normalizeForMatch(group.label));
    if (!existing) { mergedSkills.push({ ...group, items: [...group.items] }); continue; }
    for (const item of group.items) {
      if (!existing.items.some((v) => normalizeForMatch(v) === normalizeForMatch(item))) existing.items.push(item);
    }
  }
  const soft = mergedSkills.filter((g) => /^(soft skills|personal skills|personal)$/i.test(g.label));
  if (soft.length > 1) {
    const first = soft[0];
    first.label = "Soft Skills";
    for (let i = 1; i < soft.length; i++) { for (const item of soft[i].items) { if (!first.items.some((v) => normalizeForMatch(v) === normalizeForMatch(item))) first.items.push(item); } soft[i].items = []; }
  }
  document.skills = pruneOffRoleSkills(mergedSkills.filter((g) => g.items.length > 0), input);
  if (document.skills.length === 0) document.skills = mergedSkills.filter((g) => g.items.length > 0);

  let bulletCount = 0;
  const seenAchievement = new Set(document.achievements.map((v) => normalizeForMatch(v.replace(/^[-•]\s+/, ""))));
  // Rewrite practical bullets using section evidence, but never drop source entries.
  const rewrittenExperience: typeof document.experience = [];
  const rewrittenProjects: typeof document.projects = [];
  for (const section of sections) {
    if (!PRACTICAL_SECTIONS.has(section.name) && section.name !== "experience") continue;
    const rewritten = rewriteSectionBody(section, skillKeys, originalNormalized, added);
    bulletCount += rewritten.bulletCount;

    if (section.name === "achievements") {
      const originals = section.text.split(/\n/).map((line) => line.trim()).filter(Boolean);
      const rewrittenLines = rewritten.text.split(/\n/).map((line) => line.trim()).filter(Boolean);
      rewrittenLines.forEach((line, index) => {
        const key = normalizeForMatch(line.replace(/^[-•]\s+/, ""));
        if (!key) return;
        const originalKey = normalizeForMatch((originals[index] ?? "").replace(/^[-•]\s+/, ""));
        const target = originalKey
          ? document.achievements.findIndex((value) => normalizeForMatch(value.replace(/^[-•]\s+/, "")) === originalKey)
          : -1;
        // Rewrite the existing achievement in place; never keep both versions.
        if (target >= 0) {
          document.achievements[target] = line;
          return;
        }
        if (seenAchievement.has(key)) return;
        seenAchievement.add(key);
        document.achievements.push(line);
      });
      continue;
    }

    const parsedEntries = parseStructuredResume(section.heading + "\n" + rewritten.text);
    if (section.name === "experience") rewrittenExperience.push(...parsedEntries.experience, ...parsedEntries.projects);
    else rewrittenProjects.push(...parsedEntries.projects, ...parsedEntries.experience);
  }
  if (rewrittenExperience.length > 0) document.experience = mergeEntries(document.experience, rewrittenExperience);
  if (rewrittenProjects.length > 0) document.projects = mergeEntries(document.projects, rewrittenProjects);
  if (document.experience.length === 0 && document.projects.length === 0) {
    document.experience = source.experience;
    document.projects = source.projects;
  }
  if (document.certifications.length === 0) document.certifications = source.certifications;
  if (document.achievements.length === 0) document.achievements = source.achievements ?? [];
  if (document.header.length === 0) document.header = source.header;

  dedupeResumeDocument(document);

  const enhancedText = renderStructuredResume(document, DEFAULT_RESUME_TEMPLATE);
  const normalizedEnhanced = normalizeForMatch(enhancedText);
  const keywordsWoven = [...added].map(displayLabel).filter((label) => normalizedEnhanced.includes(normalizeForMatch(label)));

  changes.push("Preserved your real resume sections and rebuilt them into a strict top-to-bottom ATS layout (header first).");
  changes.push(`Rewrote ${bulletCount} existing bullet${bulletCount === 1 ? "" : "s"} in place with stronger action verbs.`);
  if (keywordsWoven.length > 0) {
    changes.push(`Emphasised ${keywordsWoven.length} JD skill${keywordsWoven.length === 1 ? "" : "s"} already supported by your resume: ${keywordsWoven.join(", ")}.`);
  }
  changes.push("Used only facts already in your resume; no new employers, degrees, experience or skills were invented.");

  return { enhancedText, changes, keywordsWoven };
}

function mergeEntries(original: import("./resumeStructure").ResumeEntry[], rewritten: import("./resumeStructure").ResumeEntry[]): import("./resumeStructure").ResumeEntry[] {
  if (rewritten.length === 0) return original;
  const out = rewritten.map((e) => ({ ...e, details: e.details.slice(), bullets: e.bullets.slice() }));
  for (const entry of original) {
    const key = normalizeForMatch([entry.title, ...entry.details].join(" ").slice(0, 80));
    const found = out.find((e) => normalizeForMatch([e.title, ...e.details].join(" ").slice(0, 80)) === key || (key && normalizeForMatch([e.title, ...e.details].join(" ")).includes(key)));
    if (!found) { out.push(entry); continue; }
    for (const b of entry.bullets) { if (!found.bullets.some((x) => normalizeForMatch(x) === normalizeForMatch(b))) found.bullets.push(b); }
    for (const d of entry.details) { if (!found.details.some((x) => normalizeForMatch(x) === normalizeForMatch(d))) found.details.push(d); }
  }
  return out;
}

function summaryBlock(text: string): string {
  const match =
    /^(?:PROFESSIONAL SUMMARY|SUMMARY)\s*\n([\s\S]*?)(?:\n[A-Z][A-Z &/-]{2,60}(?:\n|$)|$)/im.exec(text);
  return match?.[1]?.trim() ?? "";
}

/** Validate optional LLM output against the same truthfulness and formatting rules. */
export function isValidTailoredText(text: string, sourceText: string, targetCompany = ""): boolean {
  if (text.length < 160) return false;
  if (/\[quantify|\[add |\[insert|\bxx\b/i.test(text)) return false;
  if (/^declaration\b/im.test(text) || /\bi\s+(?:do\s+)?hereby\s+declare\b/i.test(text)) return false;

  const summary = summaryBlock(text);
  if (!summary || summary.length > 520) return false;
  if (targetCompany && mentionsCompany(summary, targetCompany)) return false;
  if (summary.split(/[.!?]+(?:\s|$)/).filter((sentence) => sentence.trim()).length > 3) return false;

  const normalizedSource = normalizeForMatch(sourceText);
  if (normalizedSource.length === 0) return false;
  const hasAnyHeading = (value: string, headings: string[]) =>
    headings.some((heading) => new RegExp(`^${heading.replace(/\s+/g, "\\s+")}\\s*$`, "im").test(value));
  const experienceHeadings = [
    "EXPERIENCE",
    "WORK EXPERIENCE",
    "PROFESSIONAL EXPERIENCE",
    "RELEVANT EXPERIENCE",
    "EMPLOYMENT HISTORY",
    "WORK HISTORY",
    "EXPERIENCE / PROJECTS / HACKATHONS",
  ];
  const projectHeadings = [
    "PROJECTS",
    "PROJECTS & ACHIEVEMENTS",
    "ACHIEVEMENTS",
    "ACHIEVEMENTS & COURSEWORK",
    "HACKATHONS",
    "COURSEWORK",
    "PRACTICAL EXPERIENCE",
    "EXPERIENCE / PROJECTS / HACKATHONS",
  ];
  const skillHeadings = ["SKILLS", "TECHNICAL SKILLS", "PERSONAL SKILLS", "SKILL SET", "TECHNOLOGIES", "COMPETENCIES"];

  if (hasAnyHeading(text, experienceHeadings) && !hasAnyHeading(sourceText, experienceHeadings)) return false;
  if (hasAnyHeading(text, projectHeadings) && !hasAnyHeading(sourceText, projectHeadings)) return false;
  if (hasAnyHeading(text, skillHeadings) && !hasAnyHeading(sourceText, skillHeadings)) return false;

  const upper = text.toUpperCase();
  const knownHeadings = [
    "SUMMARY",
    "PROFESSIONAL SUMMARY",
    "TECHNICAL SKILLS",
    "SKILLS",
    "PERSONAL SKILLS",
    "EDUCATION",
    "EDUCATION & CERTIFICATIONS",
    "CERTIFICATIONS",
    "CERTIFICATIONS & ACHIEVEMENTS",
    "ACHIEVEMENTS",
    "ACHIEVEMENTS & COURSEWORK",
    "HACKATHONS",
    "COURSEWORK",
    "EXPERIENCE",
    "PROJECTS",
    "PROJECTS & ACHIEVEMENTS",
    "EXPERIENCE / PROJECTS / HACKATHONS",
    "ADDITIONAL INFORMATION",
    "LANGUAGES",
    "HOBBIES & INTERESTS",
  ];
  if (!knownHeadings.some((heading) => new RegExp(`^${heading}\\s*$`, "m").test(upper))) return false;

  const lines = text.split(/\n/).map((line) => line.trim()).filter(Boolean);
  const first = lines[0] ?? "";
  if (/^(?:PROFESSIONAL SUMMARY|SUMMARY|SKILLS|EDUCATION|EXPERIENCE|PROJECTS|CERTIFICATIONS|ADDITIONAL INFORMATION)$/i.test(first)) {
    return false;
  }

  const skillsBlock =
    /(?:^|\n)(?:TECHNICAL SKILLS|SKILLS)\s*\n([\s\S]*?)(?:\n[A-Z][A-Z &/()-]{2,60}(?:\n|$)|$)/i.exec(text)?.[1] ?? "";
  const skillLines = skillsBlock.split("\n").map((line) => line.trim()).filter(Boolean);
  if (skillLines.length === 0 || skillLines.some((line) => line.length > 220 || !/:/.test(line))) return false;
  const junkInSkills = skillLines
    .flatMap((line) => line.replace(/^[^:]+:\s*/, "").split(/[,;|]+/))
    .map((part) => part.trim())
    .some((part) => part && isJunkSkillTerm(part) && !isGenuineSkillTerm(part));
  if (junkInSkills) return false;

  return true;
}
