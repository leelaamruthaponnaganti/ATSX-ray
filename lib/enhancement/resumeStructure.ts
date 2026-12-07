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
      .replace(/\s*\|\s*/g, " | ")
      .replace(/\s+([,.;:])/g, "$1")
      .replace(/([\[(])\s+/g, "$1")
      .replace(/\s+([\])])/g, "$1"),
  );
}

function cleanSummaryText(value: string): string {
  const cleaned = cleanOcrArtifacts(value)
    .replace(/^[+\-*/:|\s]+/, "")
    .replace(/^(?:professional summary|summary|profile|objective)\s*[:-]?\s*/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (!cleaned) return "";
  const sentences = cleaned.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  const limited = (sentences.length > 0 ? sentences : [cleaned]).slice(0, 3).join(" ").trim();
  return limited.slice(0, 520).trim();
}

function looksLikeEducationLine(line: string): boolean {
  const clean = cleanOcrArtifacts(line);
  if (!clean || looksLikeContactLine(clean)) return false;
  if (/\b(b\.?tech|b\.?e\.?|b\.?sc|m\.?sc|bca|mca|bachelor|master|diploma|intermediate|12th|xii|hsc|higher secondary|secondary|10th|x\b|ssc|cbse|icse|matric|university|college|school|institute|cgpa|gpa|percentage|board)\b/i.test(clean)) {
    return /\b(19|20)\d{2}\b|\b(10th|12th|xii|x\b|ssc|hsc|intermediate|secondary|cgpa|gpa|percentage|board|university|college|school|bca|b\.?tech|mca|diploma)\b/i.test(clean);
  }
  return false;
}

function looksLikeSkillLine(line: string): boolean {
  const clean = cleanOcrArtifacts(line);
  if (!clean || looksLikeContactLine(clean) || looksLikeEducationLine(clean)) return false;
  if (/^([A-Za-z][A-Za-z /&-]{0,35}):\s*.+$/.test(clean)) return true;
  const parts = clean.split(/[,;|•]+/).map((p) => p.trim()).filter(Boolean);
  return parts.length >= 3 && clean.length <= 180;
}

function looksLikeProjectOrExperienceLine(line: string): boolean {
  const clean = cleanOcrArtifacts(line);
  if (!clean) return false;
  if (BULLET_PREFIX.test(clean)) return true;
  if (ROLE_WORD.test(clean) && /\b(19|20)\d{2}\b|present|current|intern|project|developer|engineer/i.test(clean)) return true;
  if (/\b(project|hackathon|internship|experience|built|developed|created|designed|implemented)\b/i.test(clean) && clean.length <= 180) return true;
  return false;
}

function looksLikeCertificationLine(line: string): boolean {
  const clean = cleanOcrArtifacts(line);
  if (!clean) return false;
  return /\b(certif|certificate|certification|course|award|achievement|hackathon|winner|rank|leetcode|coursera|udemy|nptel|google|microsoft|aws)\b/i.test(clean) && !looksLikeEducationLine(clean);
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

function cleanSkillItem(value: string): string {
  return cleanOcrArtifacts(value)
    .replace(/^[-*●▪◦▸►‣–—]+\s*/, "")
    .replace(/^\s*(?:and|or)\s+/i, "")
    .replace(/[\s:;,-]+$/g, "")
    .replace(/\((?:knowledge of|basic|basics|familiar with)?\s*$/i, "")
    .replace(/\b(?:knowledge of|familiar with)\s*$/i, "")
    .trim();
}

function splitItems(value: string): string[] {
  return value
    .split(/[,;|•]+/)
    .map((item) => cleanSkillItem(item))
    .filter((item) => item.length > 1 && !isJunkSkillTerm(item));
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
    if (looksLikeContactLine(line) || looksLikeEducationLine(line)) continue;
    const bullet = BULLET_PREFIX.exec(line);
    let value = cleanLine(bullet?.[1] ?? line);
    value = value.replace(/^(?:additional information|languages?|hobbies(?:\s*&\s*interests)?|interests)\s*[:-]\s*/i, "").trim();
    if (!value) continue;
    result.push(value);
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

function looksLikeLink(line: string): boolean {
  return URL_RE.test(line) || /\b(linkedin|github|portfolio|behance|dribbble)\b/i.test(line);
}

function splitContactSegments(line: string): string[] {
  const cleaned = cleanOcrArtifacts(line);
  if (!cleaned) return [];
  if (EMAIL_RE.test(cleaned) || URL_RE.test(cleaned) || PHONE_RE.test(cleaned)) {
    const parts = cleaned
      .split(/\s*[|•]\s*|\s{2,}/)
      .map((part) => cleanOcrArtifacts(part))
      .filter(Boolean);
    return parts.length ? parts : [cleaned];
  }
  if (looksLikeLocationLine(cleaned)) return [cleaned.replace(/^(?:location|address|city|based in)\s*[:-]\s*/i, "").trim()];
  return [cleaned];
}

function isPersonNameLine(line: string): boolean {
  const clean = cleanOcrArtifacts(line).replace(/^[#*\s-]+/, "").trim();
  if (!clean || clean.length > 60 || clean.length < 4) return false;
  if (/[:\d,]/.test(clean)) return false;
  if (looksLikeContactLine(clean) || isNoiseLine(clean)) return false;
  if (headingFor(clean)) return false;
  if (looksLikeEducationLine(clean) || looksLikeSkillLine(clean) || looksLikeProjectOrExperienceLine(clean) || looksLikeCertificationLine(clean)) return false;
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 4) return false;
  if (!words.every((w) => /^[A-Za-z][A-Za-z'.-]*$/.test(w))) return false;
  const blocked = new Set(["resume","curriculum","vitae","profile","portfolio","engineer","developer","designer","manager","analyst","scientist","specialist","consultant","architect","administrator","intern","associate","student","fresher","professional","summary","objective","skills","education","experience","projects","certifications","achievements","languages","hobbies","interests","contact","details","technical","personal","soft","hard","strengths","declaration","name","phone","email","address","location","linkedin","github"]);
  if (words.some((w) => blocked.has(w.toLowerCase()))) return false;
  if (ROLE_WORD.test(clean)) return false;
  const lowerLine = clean.toLowerCase();
  const softSkillPhrases = ["time management","problem solving","critical thinking","communication skills","team work","teamwork","decision making","work ethic","self motivated","quick learner","public speaking","active listening","attention to detail","customer service","leadership skills","interpersonal skills","creative thinking","conflict resolution","stress management","project management"];
  if (softSkillPhrases.includes(lowerLine)) return false;
  // reject lines that are clearly section/label-like skill phrases (2-3 generic words)
  if (/\b(management|solving|thinking|communication|leadership|teamwork|collaboration|adaptability|creativity|punctuality|honesty|integrity|negotiation|motivation|initiative)\b/i.test(lowerLine) && words.length <= 3) return false;
  const isAllCaps = words.every((w) => w === w.toUpperCase());
  const isTitle = words.every((w) => /^[A-Z][a-z'.-]*$/.test(w) || /^[A-Z]{2,3}$/.test(w));
  return isAllCaps || isTitle;
}

function looksLikeLocationLine(line: string): boolean {
  const clean = cleanOcrArtifacts(line).replace(/^(?:location|address|city|based in)\s*[:-]\s*/i, "").trim();
  if (!clean || clean.length > 80 || looksLikeContactLine(clean) || headingFor(clean)) return false;
  if (looksLikeEducationLine(clean) || looksLikeSkillLine(clean) || isPersonNameLine(clean)) return false;
  if (/@/.test(clean) || /https?:|www\.|linkedin|github/i.test(clean)) return false;
  if (/\b(india|united states|usa|uk|uae|canada|australia|germany|singapore|dubai|bengaluru|bangalore|mumbai|delhi|hyderabad|chennai|pune|kolkata|noida|gurgaon|gurugram|remote)\b/i.test(clean)) return true;
  if (/^[A-Za-z .'-]+,\s*[A-Za-z .'-]+(?:,\s*[A-Za-z .'-]+)?(?:\s*-?\s*\d{5,6})?$/.test(clean) && !/\b(university|college|school|institute|project|company|pvt|ltd|inc|technologies|solutions)\b/i.test(clean)) return true;
  return false;
}

function formatPhone(value: string): string {
  return cleanLine(value).replace(/\s+/g, " ").trim();
}

export function extractCandidateHeader(text: string): string[] {
  const rawLines = text.replace(/\r\n?/g, "\n").split("\n").map((l) => cleanOcrArtifacts(l.replace(/\t/g, " "))).map(cleanLine);
  const lines = rawLines.filter((l) => l && !isDeclarationLine(l));

  const emails: string[] = [];
  const phones: string[] = [];
  const links: string[] = [];
  const locations: string[] = [];
  const contactLineIndexes: number[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const email = line.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0];
    if (email && !emails.some((e) => normalizeForMatch(e) === normalizeForMatch(email))) emails.push(email);
    const urlMatches = line.match(/(?:https?:\/\/|www\.)[^\s|,]+|(?:linkedin\.com|github\.com)\/[^\s|,]+|(?:[a-z0-9-]+\.)?(?:portfolio|behance\.net|dribbble\.com|medium\.com)(?:\/[^\s|,]+)?/ig) ?? [];
    for (const url of urlMatches) {
      const clean = url.replace(/[),.;]+$/, "");
      if (!links.some((l) => normalizeForMatch(l) === normalizeForMatch(clean))) links.push(clean);
    }
    const phoneMatches = line.match(/(?:\+?\d[\d\s().-]{8,}\d)/g) ?? [];
    for (const p of phoneMatches) {
      const digits = p.replace(/\D/g, "");
      if (digits.length >= 10 && digits.length <= 15) {
        const fmt = formatPhone(p);
        if (!phones.some((x) => x.replace(/\D/g, "") === digits)) phones.push(fmt);
      }
    }
    if (EMAIL_RE.test(line) || PHONE_RE.test(line) || URL_RE.test(line)) contactLineIndexes.push(i);
    if (looksLikeLocationLine(line)) {
      const loc = line.replace(/^(?:location|address|city)\s*[:-]\s*/i, "").trim();
      if (loc && !locations.some((x) => normalizeForMatch(x) === normalizeForMatch(loc))) locations.push(loc);
    }
  }

  // Name: scan all lines, prefer one near a contact anchor.
  let bestName = "";
  let bestScore = Number.POSITIVE_INFINITY;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!isPersonNameLine(line)) continue;
    const anchor = contactLineIndexes.length > 0
      ? Math.min(...contactLineIndexes.map((c) => Math.abs(c - i)))
      : i;
    // prefer near contact and near top; reject far-away random title-case lines unless no better option
    const score = anchor * 10 + i;
    if (score < bestScore) { bestScore = score; bestName = cleanLine(line); }
  }

  // fallback: first non-contact, non-heading, non-skill line in top 10
  if (!bestName) {
    const fallback = lines.slice(0, 10).find((line) => !looksLikeContactLine(line) && !headingFor(line) && !looksLikeSkillLine(line) && !looksLikeEducationLine(line) && /^[A-Za-z ]{4,60}$/.test(line) && line.split(/\s+/).length <= 5);
    if (fallback) bestName = cleanLine(fallback);
  }

  const orderedLinks = [
    ...links.filter((l) => /linkedin\.com/i.test(l)),
    ...links.filter((l) => /github\.com/i.test(l)),
    ...links.filter((l) => !/linkedin\.com|github\.com/i.test(l)),
  ];
  const contactParts = [...phones.slice(0, 1), ...emails.slice(0, 1), ...locations.slice(0, 1), ...orderedLinks]
    .filter(Boolean)
    .filter((v, i, arr) => arr.findIndex((x) => normalizeForMatch(x) === normalizeForMatch(v)) === i);

  const header: string[] = [];
  if (bestName) header.push(bestName);
  if (contactParts.length) header.push(contactParts.join(" | "));
  return header.slice(0, 4);
}

function normalizeHeader(lines: string[]): string[] {
  // kept for compatibility; prefer extractCandidateHeader on full text
  const cleaned = lines
    .flatMap(splitContactSegments)
    .map(cleanLine)
    .filter((line) => line && !isNoiseLine(line) && !DECLARATION.test(line));
  if (cleaned.length === 0) return [];
  const contactParts: string[] = [];
  let name = "";
  for (const line of cleaned) {
    if (!name && isPersonNameLine(line)) { name = line; continue; }
    if (looksLikeContactLine(line) || looksLikeLocationLine(line)) {
      for (const seg of splitContactSegments(line)) {
        if (!contactParts.some((c) => normalizeForMatch(c) === normalizeForMatch(seg))) contactParts.push(seg);
      }
      continue;
    }
    if (!name && !headingFor(line) && !looksLikeSkillLine(line) && line.length <= 60) name = line;
  }
  const out: string[] = [];
  if (name) out.push(name);
  if (contactParts.length) out.push(contactParts.join(" | "));
  return out.slice(0, 4);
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
    document.header = extractCandidateHeader(text);
    const headerKeys = new Set(document.header.flatMap((h) => splitContactSegments(h)).map((x) => normalizeForMatch(x)));
    if (document.header[0]) headerKeys.add(normalizeForMatch(document.header[0]));
    const remaining = content.filter((line) => {
      const k = normalizeForMatch(line);
      if (!k) return false;
      if (headerKeys.has(k)) return false;
      if (document.header.some((h) => normalizeForMatch(h).includes(k) || k.includes(normalizeForMatch(h)))) return false;
      return true;
    });
    const summaryLines: string[] = [];
    const unclassified: string[] = [];
    for (const line of remaining) {
      if (isDeclarationLine(line) || looksLikeContactLine(line)) continue;
      if (looksLikeEducationLine(line)) { addLines(document.education, [line]); continue; }
      if (looksLikeCertificationLine(line)) { addLines(document.certifications, [line]); continue; }
      if (looksLikeProjectOrExperienceLine(line)) { document.projects.push(...entriesFromLines([line])); continue; }
      if (looksLikeSkillLine(line)) { document.skills = mergeSkillGroups([...document.skills, ...parseSkillGroups(line, "Technical")]); continue; }
      if (/\b(english|hindi|tamil|telugu|marathi|bengali|kannada|malayalam|urdu|french|german|spanish)\b/i.test(line) && line.length < 120) {
        document.additional.push({ heading: "LANGUAGES", lines: [line] });
        continue;
      }
      if (/\b(hobby|hobbies|interest|interests|reading|music|sports|travel|gaming)\b/i.test(line) && line.length < 120) {
        document.additional.push({ heading: "HOBBIES & INTERESTS", lines: [line.replace(/^(?:hobbies|interests|hobbies\s*&\s*interests)\s*[:-]\s*/i, "").trim()] });
        continue;
      }
      if (summaryLines.join(" ").length < 260 && line.length > 35 && !/^[-•]/.test(line)) summaryLines.push(line);
      else unclassified.push(line);
    }
    document.summary = cleanSummaryText(summaryLines.join(" "));
    if (unclassified.length > 0) {
      const edu = unclassified.filter(looksLikeEducationLine);
      const certs = unclassified.filter((l) => looksLikeCertificationLine(l) && !looksLikeEducationLine(l));
      const rest = unclassified.filter((l) => !looksLikeEducationLine(l) && !looksLikeCertificationLine(l) && !looksLikeContactLine(l));
      if (edu.length) addLines(document.education, edu);
      if (certs.length) addLines(document.certifications, certs);
      if (rest.length) document.additional.push({ heading: "ADDITIONAL INFORMATION", lines: rest });
    }
    document.education = sortEducationReverseChronological(uniqueStrings(document.education));
    document.certifications = uniqueStrings(document.certifications).filter((line) => !isNoiseLine(line));
    return document;
  }

  document.header = extractCandidateHeader(text);

  for (let index = 0; index < headings.length; index += 1) {
    const heading = headings[index];
    const end = index + 1 < headings.length ? headings[index + 1].index : lines.length;
    const body = lines.slice(heading.index + 1, end);

    switch (heading.name) {
      case "summary":
        document.summary = cleanSummaryText(joinParagraph(body.filter((line) => !isNoiseLine(line))));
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

  // Post-clean: keep contact in header only; route education-like lines out of additional; remove junk.
  const movedContacts: string[] = [];
  const pullContacts = (lines: string[]) => lines.filter((line) => {
    if (looksLikeContactLine(line) && !/\b(university|college|school|institute|b\.|m\.|bca|mca|btech|class|xii|x\b)/i.test(line)) {
      movedContacts.push(line);
      return false;
    }
    return !isNoiseLine(line);
  });
  document.education = pullContacts(document.education);
  document.certifications = pullContacts(document.certifications);

  const cleanedAdditional: ResumeBlock[] = [];
  for (const block of document.additional) {
    const rawHeading = (block.heading || "ADDITIONAL INFORMATION").toUpperCase().replace(/\s*:?\s*$/, "").trim();
    const heading = /LANGUAGE/.test(rawHeading) ? "LANGUAGES"
      : /HOBB|INTEREST|ACTIVIT/.test(rawHeading) ? "HOBBIES & INTERESTS"
      : /COURSEWORK/.test(rawHeading) ? "COURSEWORK"
      : /ADDITIONAL|PERSONAL|PROFILE|OTHER/.test(rawHeading) ? "ADDITIONAL INFORMATION"
      : rawHeading || "ADDITIONAL INFORMATION";
    const lines: string[] = [];
    for (const raw of block.lines) {
      const line = cleanOcrArtifacts(raw).trim();
      if (!line || isNoiseLine(line)) continue;
      if (looksLikeContactLine(line) && !/\b(university|college|school|institute)\b/i.test(line)) { movedContacts.push(line); continue; }
      if (looksLikeEducationLine(line)) { addLines(document.education, [line]); continue; }
      const cleaned = line.replace(/^(?:additional information|languages?|hobbies(?:\s*&\s*interests)?|interests|coursework)\s*[:-]\s*/i, "").trim();
      if (cleaned) lines.push(cleaned);
    }
    if (lines.length) cleanedAdditional.push({ heading, lines });
  }
  // merge duplicate additional headings
  document.additional = [];
  for (const block of cleanedAdditional) {
    const existing = document.additional.find((b) => b.heading === block.heading);
    if (!existing) { document.additional.push(block); continue; }
    for (const line of block.lines) {
      if (!existing.lines.some((l) => normalizeForMatch(l) === normalizeForMatch(line))) existing.lines.push(line);
    }
  }

  // move coursework block into experience/projects section as a clean entry when no practical entries exist? no, keep as additional.
  document.education = sortEducationReverseChronological(uniqueStrings(pullContacts(document.education)));
  document.certifications = uniqueStrings(document.certifications).filter((line) => !isNoiseLine(line));
  document.summary = cleanSummaryText(document.summary);
  // Merge any recovered contacts but NEVER replace a good extracted name.
  const extracted = extractCandidateHeader(text);
  const mergedContacts = [...(document.header.slice(1).flatMap(splitContactSegments)), ...extracted.slice(1).flatMap(splitContactSegments), ...movedContacts.flatMap(splitContactSegments)]
    .map(cleanLine).filter(Boolean).filter((v, i, arr) => arr.findIndex((x) => normalizeForMatch(x) === normalizeForMatch(v)) === i);
  const name = (extracted[0] && isPersonNameLine(extracted[0]) ? extracted[0] : (document.header.find(isPersonNameLine) || ""));
  document.header = name ? [name, ...(mergedContacts.length ? [mergedContacts.join(" | ")] : [])] : (mergedContacts.length ? [mergedContacts.join(" | ")] : extracted);
  if (document.header.length === 0) {
    const fallback = lines.map(cleanOcrArtifacts).map(cleanLine).find((line) => isPersonNameLine(line));
    if (fallback) document.header = [fallback];
  }

  ensureResumeCompleteness(document, text);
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

function normalizeLoose(value: string): string {
  return normalizeForMatch(cleanOcrArtifacts(value).replace(/^[-•*]+\s*/, "").replace(/^[A-Za-z ]{1,35}:\s*/, ""));
}

function documentContainsLine(document: ResumeDocument, line: string): boolean {
  const key = normalizeLoose(line);
  if (!key || key.length < 3) return true;
  const hay: string[] = [
    ...document.header,
    document.summary,
    ...document.education,
    ...document.skills.flatMap((g) => [g.label, ...g.items]),
    ...document.experience.flatMap((e) => [e.title, ...e.details, ...e.bullets]),
    ...document.projects.flatMap((e) => [e.title, ...e.details, ...e.bullets]),
    ...document.certifications,
    ...document.additional.flatMap((b) => [b.heading, ...b.lines]),
  ];
  return hay.some((v) => {
    const k = normalizeLoose(v);
    if (!k) return false;
    return k === key || k.includes(key) || key.includes(k);
  });
}

/** Safety net: make sure no real, non-boilerplate raw line is silently dropped. */
export function ensureResumeCompleteness(document: ResumeDocument, rawText: string): void {
  const rawLines = rawText.replace(/\r\n?/g, "\n").split("\n").map((l) => cleanOcrArtifacts(l.replace(/\t/g, " "))).map(cleanLine);
  const headerBlob = normalizeForMatch(document.header.join(" "));

  for (const raw of rawLines) {
    const line = raw.trim();
    if (!line || isNoiseLine(line)) continue;
    if (headingFor(line)) continue;
    if (looksLikeContactLine(line)) {
      const segs = splitContactSegments(line).filter((s) => !isNoiseLine(s));
      for (const seg of segs) {
        const k = normalizeLoose(seg);
        if (!k || headerBlob.includes(k)) continue;
        // add missing contact/location to header contact line
        if (/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(seg) || /(?:\+?\d[\d\s().-]{8,}\d)/.test(seg) || looksLikeLink(seg) || looksLikeLocationLine(seg)) {
          if (document.header.length === 0) { document.header.push(seg); }
          else if (document.header.length === 1) { document.header.push(seg); }
          else if (!normalizeForMatch(document.header[1]).includes(k)) { document.header[1] = document.header[1] + " | " + seg; }
        }
      }
      continue;
    }
    if (document.header[0] && normalizeLoose(document.header[0]) === normalizeLoose(line)) continue;
    if (document.header[0] && isPersonNameLine(line)) {
      const nameKey = normalizeLoose(document.header[0]);
      const lineKey = normalizeLoose(line);
      if (nameKey === lineKey || nameKey.includes(lineKey) || lineKey.includes(nameKey)) continue;
    }
    if (documentContainsLine(document, line)) continue;

    // Route uncaptured real content to the right section.
    if (looksLikeEducationLine(line)) { addLines(document.education, [line]); continue; }
    if (looksLikeCertificationLine(line)) { addLines(document.certifications, [line]); continue; }
    if (looksLikeProjectOrExperienceLine(line)) { document.projects.push(...entriesFromLines([line])); continue; }
    if (looksLikeSkillLine(line)) { document.skills = mergeSkillGroups([...document.skills, ...parseSkillGroups(line, "Technical")]); continue; }
    if (/\b(english|hindi|tamil|telugu|marathi|bengali|kannada|malayalam|urdu|french|german|spanish)\b/i.test(line) && line.length < 120) {
      const existing = document.additional.find((b) => b.heading === "LANGUAGES");
      if (existing) { if (!existing.lines.some((l) => normalizeLoose(l) === normalizeLoose(line))) existing.lines.push(line.replace(/^(?:languages?)\s*[:-]\s*/i, "").trim() || line); }
      else document.additional.push({ heading: "LANGUAGES", lines: [line.replace(/^(?:languages?)\s*[:-]\s*/i, "").trim() || line] });
      continue;
    }
    if (/\b(hobby|hobbies|interest|interests|reading|music|sports|travel|gaming|cricket|football|chess)\b/i.test(line) && line.length < 120) {
      const cleaned = line.replace(/^(?:hobbies(?:\s*&\s*interests)?|interests)\s*[:-]\s*/i, "").trim() || line;
      const existing = document.additional.find((b) => b.heading === "HOBBIES & INTERESTS");
      if (existing) { if (!existing.lines.some((l) => normalizeLoose(l) === normalizeLoose(cleaned))) existing.lines.push(cleaned); }
      else document.additional.push({ heading: "HOBBIES & INTERESTS", lines: [cleaned] });
      continue;
    }
    // Last resort: keep real content in Additional Information rather than dropping it.
    if (line.length >= 3 && !/^[-•]+$/.test(line)) {
      const existing = document.additional.find((b) => b.heading === "ADDITIONAL INFORMATION");
      if (existing) { if (!existing.lines.some((l) => normalizeLoose(l) === normalizeLoose(line))) existing.lines.push(line); }
      else document.additional.push({ heading: "ADDITIONAL INFORMATION", lines: [line] });
    }
  }

  // final dedupe
  document.education = uniqueStrings(document.education);
  document.certifications = uniqueStrings(document.certifications);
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
