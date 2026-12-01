import { extractKeywords } from "../analysis/keywords";
import {
  PRACTICAL_SECTIONS,
  sectionText,
  splitResumeSections,
  type ResumeSection,
  type ResumeSectionName,
} from "../analysis/sections";
import { escapeRegExp, normalizeForMatch } from "../text/normalize";
import {
  aliasesFor,
  canonicalFor,
  categoryFor,
  displayLabel,
  isGenuineSkillTerm,
  isJunkSkillTerm,
} from "../text/synonyms";
import type { EnhanceRequest, ExperienceLevel } from "../types";
import {
  applyWeakReplacements,
  chooseVerb,
  isStrongBulletStarter,
  polishBullet,
} from "./bulletStyle";
import { parseStructuredResume, type ResumeSkillGroup } from "./resumeStructure";
import { DEFAULT_RESUME_TEMPLATE, renderStructuredResume } from "./resumeTemplates";

export interface TailorOutput {
  enhancedText: string;
  changes: string[];
  keywordsWoven: string[];
}

const BULLET_PREFIX = /^\s*(?:[-•*●▪◦]|\d+[.)])\s+(.+)$/;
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

function levelPhrase(level: ExperienceLevel): string {
  if (level === "Fresher / Graduate") return "early-career preparation";
  if (level === "1–3 Years") return "1–3 years of relevant experience";
  return "3+ years of relevant experience";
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

function pickSkills(input: EnhanceRequest): string[] {
  const jdKeys = extractKeywords(input.jobDescription).map((keyword) => keyword.key);
  return toSkillKeys([...input.missingKeywords, ...jdKeys]).slice(0, 10);
}

function containsSkill(normalizedText: string, key: string): boolean {
  return aliasesFor(key).some((alias) => {
    const normalizedAlias = normalizeForMatch(alias);
    return normalizedAlias.length > 0 && normalizedText.includes(normalizedAlias);
  });
}

function markIfNew(key: string, originalNormalized: string, added: Set<string>): void {
  if (!containsSkill(originalNormalized, key)) added.add(key);
}

function headerDetails(resumeText: string, firstHeadingLine: number): string[] {
  return resumeText
    .split(/\n/)
    .slice(0, Math.max(0, Math.min(firstHeadingLine, 8)))
    .map((line) => line.trim())
    .filter(Boolean);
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

function articleFor(value: string): string {
  return /^[aeiou]/i.test(value.trim()) ? "an" : "a";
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
  let clean = applyWeakReplacements(raw.trim());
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
    const selected = tools.length > 0 ? tools : fallback;
    VAGUE_TOOL_PATTERN.lastIndex = 0;
    clean = selected.length > 0
      ? clean.replace(VAGUE_TOOL_PATTERN, `utilizing ${joinWithAnd(selected.map(skillPhrase))}`)
      : clean.replace(VAGUE_TOOL_PATTERN, "");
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
  if (categoryFor(key) === "soft") return "Personal";
  if (SUPPORT_SKILL_KEYS.has(key) || /customer|incident|ticket|support|chat/i.test(value)) return "Customer Support";
  if (TOOL_SKILL_KEYS.has(key)) return "Tools";
  return "Technical";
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
    accepted.push(skillPhrase(key));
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
    if (group.items.length < 8 && !group.items.some((value) => normalizeForMatch(value) === normalizeForMatch(item))) {
      group.items.push(item);
    }
  }
  return groups;
}

function skillGroupsText(groups: ResumeSkillGroup[]): string {
  return groups
    .map((group) => (group.items.length > 0 ? `${group.label}: ${group.items.join(", ")}` : ""))
    .filter(Boolean)
    .join("\n");
}

function cleanFocusLine(value: string): string {
  return value
    .replace(/^[-•*●▪◦\d.)\s]+/, "")
    .replace(
      /^(?:responsible for|worked on|helped with|helping with|assisted with|assisted in|participated in|involved in)\s+/i,
      "",
    )
    .replace(/[.]$/, "")
    .slice(0, 120);
}

function focusFrom(sections: ResumeSection[]): string {
  const preferredNames: ResumeSectionName[] = ["experience", "achievements", "hackathons", "coursework", "projects", "summary", "other"];
  for (const name of preferredNames) {
    const body = sectionText(sections, [name]);
    const lines = body
      .split(/\n/)
      .map((value) => value.trim())
      .filter(Boolean);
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

function roleTypeFrom(input: EnhanceRequest): string {
  let role = input.targetRole.trim();
  const company = input.targetCompany.trim();
  if (company) role = stripCompanyMentions(role, company);
  role = role.replace(/\s+(?:at|for|with)\s+.+$/i, "").replace(/^[,\s-]+|[,\s-]+$/g, "");
  return role || input.targetRole.trim();
}

function buildSummary(
  sections: ResumeSection[],
  input: EnhanceRequest,
  skillKeys: string[],
  originalNormalized: string,
): string {
  const roleType = roleTypeFrom(input);
  const demonstrated = skillKeys
    .filter((key) => containsSkill(originalNormalized, key))
    .slice(0, 4)
    .map(skillPhrase);

  const profile = demonstrated.length > 0
    ? `hands-on strengths in ${joinWithAnd(demonstrated)}`
    : (() => {
        const focus = focusFrom(sections);
        return focus ? `a practical background centred on ${focus.charAt(0).toLowerCase()}${focus.slice(1)}` : "a practical, role-relevant background";
      })();

  const goalRole = roleType.replace(/\s+/g, " ");
  const summary = `${roleType} candidate with ${levelPhrase(input.experienceLevel)} and ${profile}. Career goal: to apply these strengths in ${articleFor(goalRole)} ${goalRole} role and deliver measurable, high-quality outcomes.`;
  return stripCompanyMentions(summary, input.targetCompany);
}

/** Deterministic, truthful resume rewriting that preserves the user's real sections. */
export function tailorResume(input: EnhanceRequest): TailorOutput {
  const sections = splitResumeSections(input.resumeText);
  const originalNormalized = normalizeForMatch(input.resumeText);
  const firstHeadingLine = sections.length > 0 ? Math.min(...sections.map((section) => section.startLine)) : 8;
  const headerLines = headerDetails(input.resumeText, firstHeadingLine);
  const skillKeys = pickSkills(input);
  const added = new Set<string>();
  const changes: string[] = [];

  const summary = buildSummary(sections, input, skillKeys, originalNormalized);
  const skills = [
    ...skillGroupsFrom(sectionText(sections, ["skills"]), skillKeys, originalNormalized, added, false),
    ...skillGroupsFrom(sectionText(sections, ["personalSkills"]), skillKeys, originalNormalized, added, true),
  ];
  const skillsText = skillGroupsText(skills);

  const blocks: string[] = [];
  if (headerLines.length > 0) blocks.push(headerLines.join("\n"));

  let bulletCount = 0;
  let preservedSectionCount = 0;
  let summaryAdded = false;
  let skillsAdded = false;

  const pushSummary = () => {
    if (summaryAdded) return;
    blocks.push(`SUMMARY\n${summary}`);
    summaryAdded = true;
    preservedSectionCount += 1;
  };
  const pushSkills = () => {
    if (skillsAdded || !skillsText) return;
    blocks.push(`SKILLS\n${skillsText}`);
    skillsAdded = true;
    preservedSectionCount += 1;
  };

  for (const section of sections) {
    if (section.name === "summary") {
      pushSummary();
      continue;
    }
    if (section.name === "skills" || section.name === "personalSkills") {
      pushSkills();
      continue;
    }

    let body: string;
    if (PRACTICAL_SECTIONS.has(section.name) || section.name === "experience") {
      const result = rewriteSectionBody(section, skillKeys, originalNormalized, added);
      body = result.text;
      bulletCount += result.bulletCount;
    } else {
      body = section.text
        .split(/\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .join("\n");
    }
    if (!body) continue;
    blocks.push(`${headingLabel(section)}\n${body}`);
    preservedSectionCount += 1;
  }

  pushSummary();
  pushSkills();

  const structured = parseStructuredResume(blocks.join("\n\n").replace(/\n{3,}/g, "\n\n").trim());
  structured.summary = summary;
  const enhancedText = renderStructuredResume(structured, DEFAULT_RESUME_TEMPLATE);
  const normalizedEnhanced = normalizeForMatch(enhancedText);
  const keywordsWoven = [...added]
    .map(displayLabel)
    .filter((label) => normalizedEnhanced.includes(normalizeForMatch(label)));

  changes.push(`Preserved ${preservedSectionCount} real sections from your resume; no experience or project sections were invented.`);
  changes.push(`Rewrote ${bulletCount} existing bullet${bulletCount === 1 ? "" : "s"} in place with stronger action verbs.`);
  if (keywordsWoven.length > 0) {
    changes.push(`Added ${keywordsWoven.length} genuine JD skill${keywordsWoven.length === 1 ? "" : "s"}: ${keywordsWoven.join(", ")}.`);
  }
  changes.push("Reformatted into ATS-friendly sections with concise skill groups and clean action-verb bullets.");

  return { enhancedText, changes, keywordsWoven };
}

function headingLabel(section: ResumeSection): string {
  return (section.heading || section.name).replace(/\b\w/g, (letter) => letter.toUpperCase()).toUpperCase();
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

  const summary = summaryBlock(text);
  if (!summary || summary.length > 520) return false;
  if (targetCompany && mentionsCompany(summary, targetCompany)) return false;
  if (summary.split(/[.!?]+(?:\s|$)/).filter((sentence) => sentence.trim()).length > 3) return false;

  const normalizedSource = normalizeForMatch(sourceText);
  const hasAnyHeading = (value: string, headings: string[]) =>
    headings.some((heading) =>
      new RegExp(`^${heading.replace(/\s+/g, "\\s+")}\\s*$`, "im").test(value),
    );
  const experienceHeadings = [
    "EXPERIENCE",
    "WORK EXPERIENCE",
    "PROFESSIONAL EXPERIENCE",
    "RELEVANT EXPERIENCE",
    "EMPLOYMENT HISTORY",
    "WORK HISTORY",
  ];
  const projectHeadings = [
    "PROJECTS",
    "PROJECTS & ACHIEVEMENTS",
    "ACHIEVEMENTS",
    "ACHIEVEMENTS & COURSEWORK",
    "HACKATHONS",
    "COURSEWORK",
    "PRACTICAL EXPERIENCE",
  ];
  const skillHeadings = [
    "SKILLS",
    "TECHNICAL SKILLS",
    "PERSONAL SKILLS",
    "SKILL SET",
    "TECHNOLOGIES",
    "COMPETENCIES",
  ];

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
    "ACHIEVEMENTS",
    "ACHIEVEMENTS & COURSEWORK",
    "HACKATHONS",
    "COURSEWORK",
    "EXPERIENCE",
    "PROJECTS",
    "PROJECTS & ACHIEVEMENTS",
  ];
  if (!knownHeadings.some((heading) => new RegExp(`^${heading}\\s*$`, "m").test(upper))) return false;

  const skillsBlock =
    /(?:^|\n)(?:TECHNICAL SKILLS|SKILLS)\s*\n([\s\S]*?)(?:\n[A-Z][A-Z &/-]{2,60}(?:\n|$)|$)/i.exec(text)?.[1] ?? "";
  const skillLines = skillsBlock.split("\n").map((line) => line.trim()).filter(Boolean);
  if (skillLines.length === 0 || skillLines.some((line) => line.length > 220 || !/:/.test(line))) return false;
  const junkInSkills = skillLines
    .flatMap((line) => line.replace(/^[^:]+:\s*/, "").split(/[,;|]+/))
    .map((part) => part.trim())
    .some((part) => part && isJunkSkillTerm(part) && !isGenuineSkillTerm(part));
  if (junkInSkills) return false;

  return normalizedSource.length > 0;
}
