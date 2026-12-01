import { normalizeForMatch } from "../text/normalize.ts";
import { canonicalFor, categoryFor, isJunkSkillTerm } from "../text/synonyms.ts";
import { BULLET_PREFIX, forceStrongStart } from "./bulletStyle.ts";

export interface ResumeSkillGroup {
  label: string;
  items: string[];
}

export interface ResumeEntry {
  title: string;
  details: string[];
  bullets: string[];
}

export interface ResumeBlock {
  heading: string;
  lines: string[];
}

export interface ResumeDocument {
  header: string[];
  summary: string;
  skills: ResumeSkillGroup[];
  experience: ResumeEntry[];
  projects: ResumeEntry[];
  projectsHeading: string;
  education: string[];
  certifications: string[];
  additional: ResumeBlock[];
}

type SectionName =
  | "summary"
  | "skills"
  | "personalSkills"
  | "experience"
  | "projects"
  | "education"
  | "certifications"
  | "other";

interface HeadingMatch {
  index: number;
  name: SectionName;
  label: string;
}

const SUMMARY = /^(?:professional\s+)?(?:summary|profile|objective|about\s+me)\b/i;
const SKILLS = /^(?:(?:technical|core|key|computer|professional)\s+)?(?:skills?|technologies|competencies|toolkit)\b/i;
const PERSONAL_SKILLS = /^personal\s+skills?\b/i;
const EXPERIENCE = /^(?:(?:professional|work|relevant|employment)\s+)?(?:experience|employment history|work history)\b/i;
const PROJECTS =
  /^(?:(?:personal|selected|academic)\s+)?projects?(?:\s*&\s*achievements?)?\b|^(?:achievements?(?:\s*&\s*course\s?work)?|hackathons?|course\s?work|practical experience)\b/i;
const EDUCATION = /^(?:education(?:\s*&\s*certifications?)?|academic background|qualifications)\b/i;
const CERTIFICATIONS = /^(?:certifications?|licenses?|courses?)\b/i;
const ROLE_WORD =
  /\b(engineer|developer|manager|analyst|intern|associate|designer|consultant|specialist|scientist|architect|administrator|representative|officer|executive)\b/i;

export function emptyResumeDocument(): ResumeDocument {
  return {
    header: [],
    summary: "",
    skills: [],
    experience: [],
    projects: [],
    projectsHeading: "ACHIEVEMENTS & COURSEWORK",
    education: [],
    certifications: [],
    additional: [],
  };
}

function headingFor(line: string): { name: SectionName; label: string } | null {
  const clean = line.trim().replace(/^[#*\s]+/, "").trim();
  if (!clean || clean.length > 80) return null;
  if (/^[-•*●▪◦\d]+[.)]?\s/.test(clean)) return null;
  if (/[\w.+-]+@/.test(clean) || /^\+?\d[\d\s().-]+$/.test(clean)) return null;

  if (PERSONAL_SKILLS.test(clean)) return { name: "personalSkills", label: clean.toUpperCase() };
  if (SUMMARY.test(clean)) return { name: "summary", label: clean.toUpperCase() };
  if (SKILLS.test(clean)) return { name: "skills", label: clean.toUpperCase() };
  if (EXPERIENCE.test(clean)) return { name: "experience", label: clean.toUpperCase() };
  if (PROJECTS.test(clean)) {
    return {
      name: "projects",
      label: /achievement|hackathon|course\s?work/i.test(clean) && !/project/i.test(clean)
        ? "ACHIEVEMENTS & COURSEWORK"
        : "PROJECTS & ACHIEVEMENTS",
    };
  }
  if (EDUCATION.test(clean)) return { name: "education", label: clean.toUpperCase() };
  if (CERTIFICATIONS.test(clean)) return { name: "certifications", label: clean.toUpperCase() };

  // Short uppercase lines are real resume headings (AWARDS, LANGUAGES, etc.).
  // Mixed-case role titles stay inside their section as entry context.
  if (/^[A-Z][A-Z\s&/-]{2,60}$/.test(clean) && !ROLE_WORD.test(clean)) {
    return { name: "other", label: clean };
  }
  return null;
}

function cleanLine(line: string): string {
  return line.replace(/\s+/g, " ").trim();
}

function joinParagraph(lines: string[]): string {
  return cleanLine(lines.join(" "));
}

function splitItems(value: string): string[] {
  return value
    .split(/[,;|•]+/)
    .map((item) => item.trim().replace(/^[-*●▪◦]+\s*/, ""))
    .filter((item) => item.length > 0 && !isJunkSkillTerm(item));
}

const PRESERVED_SKILL_LABELS = ["Technical", "Tools", "Customer Support", "Domain", "Platforms", "Languages"];

function skillLabel(label: string, items: string[]): string {
  const lower = label.toLowerCase();
  const continued = lower.endsWith(" continued");
  const base = continued ? lower.replace(/\s+continued$/, "") : lower;
  const preserved = PRESERVED_SKILL_LABELS.find((value) => value.toLowerCase() === base);
  if (preserved) return continued ? `${preserved} Continued` : preserved;
  if (/personal|soft|behavior|behaviour/.test(lower)) return "Personal";
  if (/technical|tech|language|framework|testing|cloud|styling|core/.test(lower)) return "Technical";
  const known = items.map((item) => canonicalFor(item)).filter((key): key is string => Boolean(key));
  if (known.some((key) => categoryFor(key) === "soft")) return "Personal";
  if (known.length > 0) return "Technical";
  return label.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function mergeSkillGroups(groups: ResumeSkillGroup[]): ResumeSkillGroup[] {
  const result: ResumeSkillGroup[] = [];
  for (const group of groups) {
    const existing = result.find((item) => normalizeForMatch(item.label) === normalizeForMatch(group.label));
    if (!existing) {
      result.push({ label: group.label, items: group.items.slice(0, 16) });
      continue;
    }
    for (const item of group.items) {
      if (existing.items.length >= 16) break;
      if (existing.items.some((value) => normalizeForMatch(value) === normalizeForMatch(item))) continue;
      existing.items.push(item);
    }
  }
  return result;
}

export function parseSkillGroups(text: string, defaultLabel = "Technical"): ResumeSkillGroup[] {
  const groups: ResumeSkillGroup[] = [];
  for (const raw of text.split(/\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const labelled = /^([A-Za-z][A-Za-z &/]{0,30}):\s*(.+)$/.exec(line);
    const label = labelled?.[1]?.trim() || defaultLabel;
    const items = splitItems(labelled?.[2] ?? line);
    if (items.length === 0) continue;
    groups.push({ label: skillLabel(label, items), items });
  }
  return mergeSkillGroups(groups);
}

function isDateLine(line: string): boolean {
  return line.length <= 40 && /^(?:(?:19|20)\d{2}|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b|\b(?:present|current)\b)/i.test(line);
}

function looksLikeRoleLine(line: string): boolean {
  if (line.length > 110 || isDateLine(line)) return false;
  return (
    /[—–]|\s\|\s/.test(line) ||
    ROLE_WORD.test(line) ||
    /^(?:19|20)\d{2}\s*[-–]\s*(?:19|20|\b)/.test(line)
  );
}

export function entriesFromLines(lines: string[]): ResumeEntry[] {
  const entries: ResumeEntry[] = [];
  let current: ResumeEntry | null = null;
  let afterBullets = false;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      current = null;
      afterBullets = false;
      continue;
    }

    const bullet = BULLET_PREFIX.exec(line);
    if (bullet) {
      if (!current) {
        current = { title: "", details: [], bullets: [] };
        entries.push(current);
      }
      current.bullets.push(forceStrongStart(bullet[1] ?? ""));
      afterBullets = true;
      continue;
    }

    if (!current || afterBullets || looksLikeRoleLine(line)) {
      current = { title: cleanLine(line), details: [], bullets: [] };
      entries.push(current);
      afterBullets = false;
    } else {
      current.details.push(cleanLine(line));
    }
  }

  return entries.filter((entry) => entry.title || entry.details.length > 0 || entry.bullets.length > 0);
}

function addLines(target: string[], lines: string[]): void {
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const value = cleanLine(line);
    if (!target.some((existing) => normalizeForMatch(existing) === normalizeForMatch(value))) target.push(value);
  }
}

export function parseStructuredResume(text: string): ResumeDocument {
  const document = emptyResumeDocument();
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const headings: HeadingMatch[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const match = headingFor(lines[index] ?? "");
    if (match) headings.push({ index, ...match });
  }

  if (headings.length === 0) {
    addLines(document.header, lines.slice(0, 2));
    document.summary = joinParagraph(lines.slice(2, 5));
    document.additional.push({ heading: "ADDITIONAL INFORMATION", lines: lines.slice(5).filter((line) => line.trim()) });
    return document;
  }

  addLines(document.header, lines.slice(0, headings[0].index));

  for (let index = 0; index < headings.length; index += 1) {
    const heading = headings[index];
    const end = index + 1 < headings.length ? headings[index + 1].index : lines.length;
    const body = lines.slice(heading.index + 1, end);

    switch (heading.name) {
      case "summary":
        document.summary = joinParagraph(body);
        break;
      case "skills":
      case "personalSkills":
        document.skills = mergeSkillGroups([
          ...document.skills,
          ...parseSkillGroups(body.join("\n"), heading.name === "personalSkills" ? "Personal" : "Technical"),
        ]);
        break;
      case "experience":
        document.experience.push(...entriesFromLines(body));
        break;
      case "projects":
        if (!/achievement|hackathon|course\s?work/i.test(heading.label)) {
          document.projectsHeading = heading.label;
        }
        document.projects.push(...entriesFromLines(body));
        break;
      case "education":
        addLines(document.education, body);
        break;
      case "certifications":
        addLines(document.certifications, body);
        break;
      case "other":
        document.additional.push({
          heading: heading.label,
          lines: body.map((line) => line.trim()).filter(Boolean),
        });
        break;
    }
  }

  return document;
}
