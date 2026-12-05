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
  education: string[];
  skills: ResumeSkillGroup[];
  experience: ResumeEntry[];
  projects: ResumeEntry[];
  projectsHeading: string;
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
  | "achievements"
  | "languages"
  | "interests"
  | "declaration"
  | "other";

interface HeadingMatch {
  index: number;
  name: SectionName;
  label: string;
}

const SUMMARY = /^(?:professional\s+)?(?:summary|profile|objective|about\s+me)\b/i;
const SKILLS = /^(?:(?:technical|core|key|computer|professional)\s+)?(?:skills?|technologies|competencies|toolkit|areas?\s+of\s+expertise)\b/i;
const PERSONAL_SKILLS = /^personal\s+skills?\b/i;
const EXPERIENCE = /^(?:(?:professional|work|relevant|employment|intern(?:ship)?)\s+)?(?:experience|employment\s+history|work\s+history|internship|internships)\b/i;
const PROJECTS =
  /^(?:(?:personal|selected|academic|key)\s+)?projects?(?:\s*(?:&|and)\s*(?:achievements?|hackathons?))?\b|^(?:hackathons?|practical\s+experience)\b/i;
const ACHIEVEMENTS = /^(?:(?:key|notable|academic)\s+)?(?:achievements?|awards?|honou?rs?|accomplishments?)\b/i;
const EDUCATION = /^(?:education(?:al)?(?:\s+(?:background|qualification|qualifications|details))?|academic\s+(?:background|qualification|qualifications|details)|qualifications)\b/i;
const CERTIFICATIONS = /^(?:certifications?|certificates?|licenses?|licences?|courses?(?:\s*&\s*certifications?)?)\b/i;
const LANGUAGES = /^(?:languages?(?:\s+known)?|language\s+proficiency)\b/i;
const INTERESTS = /^(?:(?:hobbies|interests)(?:\s*(?:&|and)\s*(?:hobbies|interests))?|activities)\b/i;
const DECLARATION = /^declaration\b/i;
const ROLE_WORD =
  /\b(engineer|developer|manager|analyst|intern|associate|designer|consultant|specialist|scientist|architect|administrator|representative|officer|executive|teacher|tutor|trainer)\b/i;

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_RE = /(?:\+?\d[\d\s().-]{7,}\d)/;
const URL_RE = /(?:https?:\/\/|www\.)\S+|(?:linkedin\.com|github\.com)\/\S+/i;

export function emptyResumeDocument(): ResumeDocument {
  return {
    header: [],
    summary: "",
    education: [],
    skills: [],
    experience: [],
    projects: [],
    projectsHeading: "EXPERIENCE / PROJECTS / HACKATHONS",
    certifications: [],
    additional: [],
  };
}

function cleanLine(line: string): string {
  return line
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\s+([,;:)\]])/g, "$1")
    .replace(/([(\[])\s+/g, "$1")
    .trim();
}

function cleanOcrArtifacts(value: string): string {
  return cleanLine(
    value
      .replace(/\bB\s*\.\s*Tech\b/gi, "B.Tech")
      .replace(/\bB\s*\.\s*E\b/gi, "B.E")
      .replace(/\bM\s*\.\s*Tech\b/gi, "M.Tech")
      .replace(/\bM\s*\.\s*Sc\b/gi, "M.Sc")
      .replace(/\bB\s*\.\s*Sc\b/gi, "B.Sc")
      .replace(/\bB\s*\.\s*C\s*\.\s*A\b/gi, "BCA")
      .replace(/\bM\s*\.\s*C\s*\.\s*A\b/gi, "MCA")
      .replace(/\b(\d{1,3})\s*%\b/g, "$1%")
      .replace(/\b(\d{1,2})\s*\/\s*(\d{4})\b/g, "$1/$2")
      .replace(/\b((?:19|20)\d{2})\s*[-–]\s*((?:19|20)\d{2}|Present|Current)\b/gi, "$1 - $2")
      .replace(/\s+\|\s+/g, " | "),
  );
}

function isDeclarationLine(line: string): boolean {
  const clean = cleanLine(line);
  return (
    DECLARATION.test(clean) ||
    /\bi\s+(?:do\s+)?hereby\s+declare\b/i.test(clean) ||
    /\bdeclaration\s*:/i.test(clean)
  );
}

function isNoiseLine(line: string): boolean {
  const clean = cleanLine(line);
  if (!clean) return true;
  if (isDeclarationLine(clean)) return true;
  if (/^(?:place|date|signature)\s*:/i.test(clean) && clean.length < 60) return true;
  return false;
}

function headingFor(line: string): { name: SectionName; label: string } | null {
  const clean = cleanOcrArtifacts(line).replace(/^[#*\s]+/, "").replace(/:$/, "").trim();
  if (!clean || clean.length > 80) return null;
  if (/^[-•*●▪◦▸►‣–—\d]+[.)]?\s/.test(clean)) return null;
  if (EMAIL_RE.test(clean) || /^\+?\d[\d\s().-]+$/.test(clean)) return null;

  if (DECLARATION.test(clean)) return { name: "declaration", label: "DECLARATION" };
  if (PERSONAL_SKILLS.test(clean)) return { name: "personalSkills", label: "SKILLS" };
  if (SUMMARY.test(clean)) return { name: "summary", label: "PROFESSIONAL SUMMARY" };
  if (SKILLS.test(clean)) return { name: "skills", label: "SKILLS" };
  if (EXPERIENCE.test(clean)) return { name: "experience", label: "EXPERIENCE" };
  if (PROJECTS.test(clean)) return { name: "projects", label: /hackathon/i.test(clean) ? "HACKATHONS" : "PROJECTS" };
  if (ACHIEVEMENTS.test(clean)) return { name: "achievements", label: "ACHIEVEMENTS" };
  if (EDUCATION.test(clean)) return { name: "education", label: "EDUCATION" };
  if (CERTIFICATIONS.test(clean)) return { name: "certifications", label: "CERTIFICATIONS" };
  if (LANGUAGES.test(clean)) return { name: "languages", label: "LANGUAGES" };
  if (INTERESTS.test(clean)) return { name: "interests", label: "HOBBIES & INTERESTS" };

  // Short uppercase lines are real resume headings (AWARDS, LANGUAGES, etc.).
  // Mixed-case role titles stay inside their section as entry context.
  if (/^[A-Z][A-Z\s&/-]{2,60}$/.test(clean) && !ROLE_WORD.test(clean)) {
    return { name: "other", label: clean.toUpperCase() };
  }
  return null;
}

function joinParagraph(lines: string[]): string {
  return cleanOcrArtifacts(lines.join(" "));
}

function splitItems(value: string): string[] {
  return value
    .split(/[,;|•]+/)
    .map((item) => cleanOcrArtifacts(item).replace(/^[-*●▪◦▸►‣–—]+\s*/, ""))
    .filter((item) => item.length > 0 && !isJunkSkillTerm(item));
}

const PRESERVED_SKILL_LABELS = ["Technical", "Tools", "Customer Support", "Domain", "Platforms", "Languages", "Soft Skills"];

function skillLabel(label: string, items: string[]): string {
  const lower = label.toLowerCase();
  const continued = lower.endsWith(" continued");
  const base = continued ? lower.replace(/\s+continued$/, "") : lower;
  const preserved = PRESERVED_SKILL_LABELS.find((value) => value.toLowerCase() === base);
  if (preserved) return continued ? `${preserved} Continued` : preserved;
  if (/personal|soft|behavior|behaviour|interpersonal/.test(lower)) return "Soft Skills";
  if (/tool|platform|software/.test(lower)) return "Tools";
  if (/domain|industry/.test(lower)) return "Domain";
  if (/technical|tech|language|framework|testing|cloud|styling|core|programming/.test(lower)) return "Technical";
  const known = items.map((item) => canonicalFor(item)).filter((key): key is string => Boolean(key));
  if (known.some((key) => categoryFor(key) === "soft")) return "Soft Skills";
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
    const line = cleanOcrArtifacts(raw).trim();
    if (!line || isDeclarationLine(line)) continue;
    const labelled = /^([A-Za-z][A-Za-z &/]{0,35}):\s*(.+)$/.exec(line);
    const label = labelled?.[1]?.trim() || defaultLabel;
    const items = splitItems(labelled?.[2] ?? line);
    if (items.length === 0) continue;
    groups.push({ label: skillLabel(label, items), items });
  }
  return mergeSkillGroups(groups);
}

function isDateLine(line: string): boolean {
  return line.length <= 45 && /^(?:(?:19|20)\d{2}|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b|\b(?:present|current|ongoing)\b)/i.test(line);
}

function looksLikeRoleLine(line: string): boolean {
  if (line.length > 120 || isDateLine(line)) return false;
  return (
    /[—–]| \| /.test(line) ||
    ROLE_WORD.test(line) ||
    /^(?:19|20)\d{2}\s*[-–]\s*(?:(?:19|20)\d{2}|present|current|ongoing)\b/i.test(line)
  );
}

export function entriesFromLines(lines: string[]): ResumeEntry[] {
  const entries: ResumeEntry[] = [];
  let current: ResumeEntry | null = null;
  let afterBullets = false;

  for (const raw of lines) {
    const line = cleanOcrArtifacts(raw).trim();
    if (!line || isDeclarationLine(line)) {
      if (!line) {
        current = null;
        afterBullets = false;
      }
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

  return entries
    .map((entry) => ({
      title: entry.title,
      details: entry.details.filter(Boolean),
      bullets: entry.bullets.filter(Boolean),
    }))
    .filter((entry) => entry.title || entry.details.length > 0 || entry.bullets.length > 0);
}

function addLines(target: string[], lines: string[], opts?: { preserveBullets?: boolean }): void {
  for (const raw of lines) {
    const line = cleanOcrArtifacts(raw).trim();
    if (!line || isNoiseLine(line)) continue;
    const bullet = BULLET_PREFIX.exec(line);
    const value = opts?.preserveBullets && bullet ? `- ${cleanLine(bullet[1] ?? "")}` : cleanLine(bullet?.[1] ?? line);
    if (!value || value === "-") continue;
    if (!target.some((existing) => normalizeForMatch(existing.replace(/^[-•]\s+/, "")) === normalizeForMatch(value.replace(/^[-•]\s+/, "")))) target.push(value);
  }
}

function parseAdditionalLines(lines: string[]): string[] {
  const result: string[] = [];
  for (const raw of lines) {
    const line = cleanOcrArtifacts(raw).trim();
    if (!line || isNoiseLine(line)) continue;
    const bullet = BULLET_PREFIX.exec(line);
    result.push(cleanLine(bullet?.[1] ?? line));
  }
  return result;
}

function yearFromText(value: string): number {
  const years = [...value.matchAll(/\b(19|20)\d{2}\b/g)].map((match) => Number(match[0]));
  if (years.length === 0) return -1;
  return Math.max(...years);
}

function sortEducationReverseChronological(lines: string[]): string[] {
  const decorated = lines.map((line, index) => ({ line, index, year: yearFromText(line) }));
  const hasYear = decorated.some((item) => item.year >= 0);
  if (!hasYear) return lines;
  return decorated
    .sort((a, b) => {
      if (a.year !== b.year) return b.year - a.year;
      return a.index - b.index;
    })
    .map((item) => item.line);
}

function looksLikeContactLine(line: string): boolean {
  return EMAIL_RE.test(line) || PHONE_RE.test(line) || URL_RE.test(line);
}

function normalizeHeader(lines: string[]): string[] {
  const cleaned = lines.map(cleanOcrArtifacts).map(cleanLine).filter((line) => line && !isNoiseLine(line));
  if (cleaned.length === 0) return [];
  const nameIndex = cleaned.findIndex((line) => !looksLikeContactLine(line) && line.length <= 80);
  const ordered = nameIndex > 0 ? [cleaned[nameIndex], ...cleaned.filter((_, index) => index !== nameIndex)] : cleaned;
  const unique = ordered.filter((line, index) => ordered.findIndex((other) => normalizeForMatch(other) === normalizeForMatch(line)) === index);
  return unique.slice(0, 6);
}

export function parseStructuredResume(text: string): ResumeDocument {
  const document = emptyResumeDocument();
  const lines = text.replace(/\r\n?/g, "\n").split("\n").map((line) => line.replace(/\t/g, " "));
  const headings: HeadingMatch[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const match = headingFor(lines[index] ?? "");
    if (match) headings.push({ index, ...match });
  }

  if (headings.length === 0) {
    const content = lines.map(cleanOcrArtifacts).map(cleanLine).filter((line) => line && !isNoiseLine(line));
    document.header = normalizeHeader(content.slice(0, 4));
    document.summary = joinParagraph(content.slice(2, 5));
    const rest = content.slice(5);
    if (rest.length > 0) document.additional.push({ heading: "ADDITIONAL INFORMATION", lines: rest });
    return document;
  }

  const headerLines: string[] = [];
  for (const raw of lines.slice(0, headings[0].index)) {
    const line = cleanOcrArtifacts(raw).trim();
    if (!line || isNoiseLine(line)) continue;
    headerLines.push(line);
  }
  document.header = normalizeHeader(headerLines);

  for (let index = 0; index < headings.length; index += 1) {
    const heading = headings[index];
    const end = index + 1 < headings.length ? headings[index + 1].index : lines.length;
    const body = lines.slice(heading.index + 1, end);

    switch (heading.name) {
      case "summary":
        document.summary = joinParagraph(body.filter((line) => !isNoiseLine(line)));
        break;
      case "skills":
      case "personalSkills":
        document.skills = mergeSkillGroups([
          ...document.skills,
          ...parseSkillGroups(body.join("\n"), heading.name === "personalSkills" ? "Soft Skills" : "Technical"),
        ]);
        break;
      case "experience":
        document.experience.push(...entriesFromLines(body));
        break;
      case "projects":
        document.projectsHeading = "EXPERIENCE / PROJECTS / HACKATHONS";
        document.projects.push(...entriesFromLines(body));
        break;
      case "achievements":
        addLines(document.certifications, body, { preserveBullets: true });
        break;
      case "education":
        addLines(document.education, body);
        break;
      case "certifications":
        addLines(document.certifications, body, { preserveBullets: true });
        break;
      case "languages": {
        const items = parseAdditionalLines(body).flatMap((line) => splitItems(line).length ? splitItems(line) : [line]);
        if (items.length > 0) {
          document.additional.push({ heading: "LANGUAGES", lines: [items.join(", ")] });
        }
        break;
      }
      case "interests":
        {
          const linesOut = parseAdditionalLines(body);
          if (linesOut.length > 0) {
            document.additional.push({ heading: "HOBBIES & INTERESTS", lines: linesOut });
          }
        }
        break;
      case "declaration":
        // intentionally removed
        break;
      case "other": {
        const linesOut = parseAdditionalLines(body);
        if (linesOut.length === 0) break;
        if (/award|achievement|honou?r|accomplishment/i.test(heading.label)) {
          addLines(document.certifications, linesOut);
        } else if (/language/i.test(heading.label)) {
          document.additional.push({ heading: "LANGUAGES", lines: [linesOut.flatMap((line) => splitItems(line).length ? splitItems(line) : [line]).join(", ")] });
        } else if (/hobb|interest|activity/i.test(heading.label)) {
          document.additional.push({ heading: "HOBBIES & INTERESTS", lines: linesOut });
        } else if (/project|hackathon|coursework|practical/i.test(heading.label)) {
          document.projects.push(...entriesFromLines(body));
        } else {
          document.additional.push({ heading: heading.label.toUpperCase(), lines: linesOut });
        }
        break;
      }
    }
  }

  document.education = sortEducationReverseChronological(uniqueStrings(document.education));
  document.certifications = uniqueStrings(document.certifications).filter((line) => !isNoiseLine(line));
  document.header = normalizeHeader(document.header);

  // Merge accidental header contact lines that ended up in education/additional.
  const movedContacts: string[] = [];
  document.education = document.education.filter((line) => {
    if (looksLikeContactLine(line) && !/\b(university|college|school|institute|b\.|m\.|bca|mca|btech|class|xii|x\b)/i.test(line)) {
      movedContacts.push(line);
      return false;
    }
    return true;
  });
  if (movedContacts.length > 0) document.header = normalizeHeader([...document.header, ...movedContacts]);

  return document;
}

function uniqueStrings(values: string[]): string[] {
  const out: string[] = [];
  for (const value of values) {
    const clean = cleanOcrArtifacts(value).trim();
    if (!clean) continue;
    if (!out.some((existing) => normalizeForMatch(existing) === normalizeForMatch(clean))) out.push(clean);
  }
  return out;
}

export function documentToPlainText(document: ResumeDocument): string {
  const lines: string[] = [];
  if (document.header.length) lines.push(...document.header, "");
  if (document.summary.trim()) lines.push("PROFESSIONAL SUMMARY", document.summary.trim(), "");
  if (document.education.length) lines.push("EDUCATION", ...document.education, "");
  if (document.skills.length) {
    lines.push("SKILLS");
    for (const group of document.skills) lines.push(`${group.label}: ${group.items.join(", ")}`);
    lines.push("");
  }
  const practical = [...document.experience, ...document.projects];
  if (practical.length) {
    lines.push("EXPERIENCE / PROJECTS / HACKATHONS");
    for (const entry of practical) {
      const heading = [entry.title, ...entry.details].filter(Boolean).join(" | ");
      if (heading) lines.push(heading);
      for (const bullet of entry.bullets) lines.push(`- ${bullet}`);
      lines.push("");
    }
  }
  if (document.certifications.length) lines.push("CERTIFICATIONS & ACHIEVEMENTS", ...document.certifications, "");
  for (const block of document.additional) {
    if (!block.lines.length) continue;
    lines.push(block.heading.toUpperCase(), ...block.lines, "");
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
