import { normalizeForMatch } from "../text/normalize.ts";
import { canonicalFor, categoryFor, displayLabel, isJunkSkillTerm } from "../text/synonyms.ts";
import { BULLET_PREFIX, forceStrongStart, applyWeakReplacements } from "./bulletStyle.ts";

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
  certificationsHeading?: string;
  achievements: string[];
  achievementsHeading?: string;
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
  rest?: string;
}

const SUMMARY = /^(?:professional\s+)?(?:summary|profile|objective|career\s+objective|personal\s+statement|about(?:\s+me)?)\b/i;
const PROGRAMMING_LANGUAGES = /^(?:(?:programming|technical|development)\s+)?languages?\s*(?:&|and)\s*(?:frameworks?|tools?|technologies)\b|^(?:programming|technical|development)\s+languages?\b/i;
const SKILLS = /^(?:(?:technical|core|key|computer|professional|soft|hard|job)\s+)?(?:skills?|skill\s+set|technologies|competencies|toolkit|proficienc(?:y|ies)|expertise|tools?(?:\s*(?:&|and)\s*technologies)?|areas?\s+of\s+expertise)\b/i;
const PERSONAL_SKILLS = /^(?:personal|soft)\s+skills?\b/i;
const EXPERIENCE = /^(?:(?:professional|work|relevant|employment|industry|career|intern(?:ship)?)\s+)?(?:experience|employment(?:\s+history)?|work\s+history|career\s+history|professional\s+background|internships?|internship\s+experience)\b/i;
const PROJECTS =
  /^(?:(?:personal|selected|academic|key|major|college)\s+)?projects?(?:\s*(?:&|and)\s*(?:achievements?|hackathons?))?\b|^(?:hackathons?|practical\s+experience|academic\s+projects?)\b/i;
const ACHIEVEMENTS = /^(?:(?:key|notable|academic|extra[\s-]?curricular)\s+)?(?:achievements?|awards?|honou?rs?|accomplishments?)\b/i;
const EDUCATION = /^(?:education(?:al)?(?:\s+(?:background|qualification|qualifications|details))?|academic\s+(?:background|qualification|qualifications|details)|qualifications?|educational\s+qualifications?)\b/i;
const CERTIFICATIONS = /^(?:certifications?|certificates?|licenses?|licences?|courses?(?:\s*(?:&|and|\/)\s*(?:certifications?|achievements?))?|training(?:\s*(?:&|and|\/)\s*certifications?)?)\b|^(?:certifications?|certificates?)\s*(?:&|and|\/)\s*(?:achievements?|awards?)\b/i;
const LANGUAGES = /^(?:languages?(?:\s+known)?|language\s+proficiency|spoken\s+languages?)\b/i;
const INTERESTS = /^(?:(?:hobbies|interests|activities)(?:\s*(?:&|and)\s*(?:hobbies|interests|activities))?|hobbies?\s*(?:&|and)\s*interests?)\b/i;
const ADDITIONAL = /^(?:additional|personal|other|miscellaneous)\s+(?:information|details|info)\b/i;
const DECLARATION = /^declaration\b/i;
const ROLE_WORD =
  /\b(engineer|developer|manager|analyst|intern|associate|designer|consultant|specialist|scientist|architect|administrator|representative|officer|executive|teacher|tutor|trainer)\b/i;

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_RE = /(?:\+?\d[\d\s().-]{7,}\d)/g;
const URL_RE = /(?:https?:\/\/|www\.)\S+|(?:linkedin\.com|github\.com)\/\S+/i;
const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const DATE_TOKEN = `(?:(?:${MONTH}\\.?\\s+)?(?:19|20)\\d{2}|\\d{1,2}/(?:19|20)?\\d{2}|present|current|ongoing|now)`;
const DATE_ONLY_RE = new RegExp(`^${DATE_TOKEN}(?:\\s*(?:[-–—]|to)\\s*${DATE_TOKEN})?$`, "i");

/** Phone-shaped numbers only: at least 10 digits, so year ranges such as "2018 - 2022" never match. */
function hasPhone(line: string): boolean {
  for (const match of line.match(PHONE_RE) ?? []) {
    const digits = match.replace(/\D/g, "");
    if (digits.length >= 10 && digits.length <= 15) return true;
  }
  return false;
}

export function isDateOnlyLine(line: string): boolean {
  const clean = cleanLine(line).replace(/^[(\[]|[)\]]$/g, "").trim();
  return Boolean(clean) && clean.length <= 45 && DATE_ONLY_RE.test(clean);
}

export function emptyResumeDocument(): ResumeDocument {
  return {
    header: [],
    summary: "",
    education: [],
    skills: [],
    experience: [],
    projects: [],
    projectsHeading: "",
    certifications: [],
    certificationsHeading: "",
    achievements: [],
    achievementsHeading: "",
    additional: [],
  };
}

const PRACTICAL_LABEL_ORDER = ["EXPERIENCE", "PROJECTS", "HACKATHONS", "COURSEWORK", "ACHIEVEMENTS"];

function normalizePracticalLabel(label: string): string {
  const upper = label.toUpperCase();
  const found: string[] = [];
  if (/EXPERIENCE/.test(upper)) found.push("EXPERIENCE");
  if (/PROJECT/.test(upper)) found.push("PROJECTS");
  if (/HACKATHON/.test(upper)) found.push("HACKATHONS");
  if (/COURSE\s?WORK/.test(upper)) found.push("COURSEWORK");
  if (/ACHIEVEMENT|AWARD|HONOU?R|ACCOMPLISHMENT/.test(upper)) found.push("ACHIEVEMENTS");
  return found.join(" / ");
}

function certificationLabelsFrom(label: string): string[] {
  const upper = label.toUpperCase();
  const found: string[] = [];
  if (/CERTIF/.test(upper)) found.push("CERTIFICATIONS");
  if (/ACHIEVEMENT|AWARD|HONOU?R|ACCOMPLISHMENT/.test(upper)) found.push("ACHIEVEMENTS");
  return found;
}

function orderedLabels(labels: string[], order: string[]): string {
  const present = new Set(
    labels
      .flatMap((label) => label.split(/\s*\/\s*/))
      .map((label) => label.trim().toUpperCase())
      .filter(Boolean),
  );
  return order.filter((label) => present.has(label)).join(" / ");
}

/** Heading that matches the practical content that actually exists. */
export function practicalSectionHeading(document: ResumeDocument): string {
  const stored = orderedLabels((document.projectsHeading || "").split(/\s*\/\s*/), PRACTICAL_LABEL_ORDER);
  if (stored) return stored;
  if (document.experience.length > 0 && document.projects.length > 0) return "EXPERIENCE / PROJECTS";
  if (document.experience.length > 0) return "EXPERIENCE";
  if (document.projects.length > 0) return "PROJECTS";
  return "";
}

/** Heading that matches the certifications content that actually exists. */
export function certificationsSectionHeading(document: ResumeDocument): string {
  const stored = orderedLabels((document.certificationsHeading || "").split(/\s*\/\s*/), ["CERTIFICATIONS"]);
  if (stored) return stored;
  return (document.certifications ?? []).length > 0 ? "CERTIFICATIONS" : "";
}

/** Heading that matches the achievements content that actually exists. */
export function achievementsSectionHeading(document: ResumeDocument): string {
  const stored = orderedLabels((document.achievementsHeading || "").split(/\s*\/\s*/), ["ACHIEVEMENTS"]);
  if (stored) return stored;
  return (document.achievements ?? []).length > 0 ? "ACHIEVEMENTS" : "";
}

function cleanLine(line: string): string {
  return line
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\s+([,;:)\]])/g, "$1")
    .replace(/([(\[])\s+/g, "$1")
    .trim();
}

const GLUED_WORD =
  /(?<=[a-z])(College|University|School|Institute|Academy|Degree|Higher|Secondary|Intermediate|Computer|Science|Engineering|Technology|Management|Systems|Applications|Development|Programming|Learning|Design|Marketing|Commerce|Mathematics|Accounts|Finance|Technologies|Solutions|Class)\b/g;

/** Recover spaces lost when PDF text runs are flattened ("Aditya DegreeCollege"). */
function repairGluedText(value: string): string {
  return value.replace(GLUED_WORD, " $1");
}

function cleanOcrArtifacts(value: string): string {
  return cleanLine(
    repairGluedText(
      value
        // Box glyphs are OCR bullet markers, never real content.
        .replace(/[\u25a1\u2610\u25a0\u25aa\u25ab]/g, " • ")
        .replace(/\bB\s*\.\s*Tech\b/gi, "B.Tech")
        .replace(/\bB\s*\.\s*E\b/gi, "B.E")
        .replace(/\bM\s*\.\s*Tech\b/gi, "M.Tech")
        .replace(/\bM\s*\.\s*Sc\b/gi, "M.Sc")
        .replace(/\bB\s*\.\s*Sc\b/gi, "B.Sc")
        .replace(/\bB\s*\.\s*C\s*\.\s*A\b/gi, "BCA")
        .replace(/\bM\s*\.\s*C\s*\.\s*A\b/gi, "MCA")
        .replace(/\bB\s*\.\s*Com\b/gi, "B.Com")
        .replace(/\bM\s*\.\s*Com\b/gi, "M.Com")
        .replace(/\bB\s*\.\s*B\s*\.\s*A\b/gi, "BBA")
        .replace(/\bM\s*\.\s*B\s*\.\s*A\b/gi, "MBA")
        .replace(/\b(\d{1,3})\s*%\b/g, "$1%")
        .replace(/\b(\d{1,2})\s*\/\s*(\d{4})\b/g, "$1/$2")
        .replace(/\b((?:19|20)\d{2})\s*[-–]\s*((?:19|20)\d{2}|Present|Current)\b/gi, "$1 - $2")
        .replace(/\s*\|\s*/g, " | ")
        .replace(/\s+([,.;:])/g, "$1")
        .replace(/([\[(])\s+/g, "$1")
        .replace(/\s+([\])])/g, "$1"),
    ),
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

// Degrees are matched generically so no qualification is assumed or preferred.
const DEGREE_ALTERNATION = String.raw`b\.?\s?tech|m\.?\s?tech|b\.?\s?sc|m\.?\s?sc|b\.?\s?com|m\.?\s?com|b\.?\s?ca|m\.?\s?ca|b\.?\s?ed|m\.?\s?ed|b\.?\s?pharm|m\.?\s?pharm|b\.?\s?arch|m\.?\s?arch|bba|mba|pgdm|pgdba|bachelor|master|diploma|b\.\s?e|m\.\s?e|b\.\s?a|m\.\s?a`;
const EDUCATION_WORDS = new RegExp(
  String.raw`\b(?:${DEGREE_ALTERNATION}|intermediate|12th|xii|hsc|higher secondary|secondary|10th|x|ssc|cbse|icse|matric|university|college|school|institute|cgpa|gpa|percentage|board)\b`,
  "i",
);

function looksLikeEducationLine(line: string): boolean {
  const clean = cleanOcrArtifacts(line);
  if (!clean || looksLikeContactLine(clean)) return false;
  if (!EDUCATION_WORDS.test(clean)) return false;
  // Prose such as "Final-year B.Tech student who builds web apps" is a summary, not an education record.
  return /\b(19|20)\d{2}\b|\b(10th|12th|xii|x\b|ssc|hsc|intermediate|secondary|cgpa|gpa|percentage|board)\b/i.test(clean);
}

function isInstitutionLine(line: string): boolean {
  const clean = cleanOcrArtifacts(line);
  if (!clean || clean.length > 120) return false;
  if (looksLikeContactLine(clean) || isDeclarationLine(clean)) return false;
  if (!/\b(university|college|school|institute|academy|polytechnic)\b/i.test(clean)) return false;
  // "Final-year B.Tech student at XYZ College" or "Developed an app for college project" is prose, not an institution record.
  if (looksLikeProjectOrExperienceLine(clean)) return false;
  return !/\b(?:student|final[- ]year|pursuing|aspiring|seeking|looking for|project|application|using these tools)\b/i.test(clean);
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

/** Awards/ranks/wins belong under ACHIEVEMENTS, not CERTIFICATIONS. */
function looksLikeAchievementLine(line: string): boolean {
  const clean = cleanOcrArtifacts(line);
  if (!clean) return false;
  return /\b(?:award|winner|won|rank|medal|prize|hackathon|achievement|accomplishment|honou?r|scholarship|topper)\b/i.test(clean) && !looksLikeEducationLine(clean);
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
  // "Soft Skills: Communication, Teamwork" is a content line, not a bare heading.
  const colon = clean.indexOf(":");
  if (colon > 0 && clean.slice(colon + 1).trim().length > 0) return null;
  if (/^[-•*●▪◦▸►‣–—\d]+[.)]?\s/.test(clean)) return null;
  if (EMAIL_RE.test(clean) || /^\+?\d[\d\s().-]+$/.test(clean) || hasPhone(clean) || isDateOnlyLine(clean)) return null;

  if (DECLARATION.test(clean)) return { name: "declaration", label: "DECLARATION" };
  if (ADDITIONAL.test(clean)) return { name: "other", label: "ADDITIONAL INFORMATION" };
  if (PERSONAL_SKILLS.test(clean)) return { name: "personalSkills", label: "SKILLS" };
  if (SUMMARY.test(clean)) return { name: "summary", label: "PROFESSIONAL SUMMARY" };
  if (PROGRAMMING_LANGUAGES.test(clean)) return { name: "skills", label: "SKILLS" };
  if (SKILLS.test(clean)) return { name: "skills", label: "SKILLS" };
  if (EXPERIENCE.test(clean)) return { name: "experience", label: "EXPERIENCE" };
  if (PROJECTS.test(clean)) return { name: "projects", label: clean.toUpperCase() };
  if (ACHIEVEMENTS.test(clean)) return { name: "achievements", label: "ACHIEVEMENTS" };
  if (EDUCATION.test(clean)) return { name: "education", label: "EDUCATION" };
  if (CERTIFICATIONS.test(clean)) return { name: "certifications", label: clean.toUpperCase() };
  if (LANGUAGES.test(clean)) return { name: "languages", label: "LANGUAGES" };
  if (INTERESTS.test(clean)) return { name: "interests", label: "HOBBIES & INTERESTS" };

  // Short uppercase lines are real resume headings (AWARDS, LANGUAGES, etc.).
  // Mixed-case role titles stay inside their section as entry context.
  // Degree abbreviations (BCA, MBA) are content, not headings.
  if (/^[A-Z][A-Z\s&/-]{2,60}$/.test(clean) && !EDUCATION_WORDS.test(clean) && !ROLE_WORD.test(clean) && !looksLikePersonName(clean)) {
    return { name: "other", label: clean.toUpperCase() };
  }
  return null;
}

/** Lexical person-name shape only (no heading lookup, so all-caps names survive). */
function looksLikePersonName(clean: string): boolean {
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 5) return false;
  if (!words.every((word) => /^[A-Za-z][A-Za-z'.-]*$/.test(word))) return false;
  if (words.some((word) => NON_NAME_WORDS.has(word.toLowerCase()))) return false;
  return !ROLE_WORD.test(clean);
}

function joinParagraph(lines: string[]): string {
  return cleanOcrArtifacts(lines.join(" "));
}

const HEADING_PHRASES = [
  "professional summary", "career objective", "personal statement", "summary", "profile", "objective", "about me",
  "technical skills", "core skills", "key skills", "professional skills", "computer skills", "soft skills", "personal skills", "skill set", "areas of expertise", "skills", "technologies", "competencies", "toolkit",
  "professional experience", "work experience", "relevant experience", "internship experience", "internships", "internship", "employment history", "work history", "career history", "professional background", "experience",
  "academic projects", "personal projects", "selected projects", "key projects", "major projects", "college projects", "academic projects", "practical experience", "hackathons", "hackathon", "projects", "project",
  "key achievements", "academic achievements", "notable achievements", "achievements", "accomplishments", "awards", "honors", "honours",
  "educational qualifications", "academic qualifications", "academic background", "education details", "education",
  "certifications", "certificates", "licenses", "licences", "courses", "training",
  "languages known", "language proficiency", "spoken languages", "languages",
  "hobbies and interests", "hobbies & interests", "hobbies", "interests", "activities",
  "additional information", "additional details", "personal information", "personal details", "other information", "miscellaneous",
  "declaration",
].sort((a, b) => b.length - a.length);

const HEADING_PREFIX_RE = new RegExp(
  String.raw`^(${HEADING_PHRASES.join("|")})(?:\s*(?:&|and|\/)\s*(?:achievements?|awards?|hackathons?|course\s?work|certifications?|interests?|activities))*\b\s*[:\-–]?\s*(.*)$`,
  "i",
);

/** Content that shares a line with its heading in flat PDFs ("EDUCATION B.Tech, 2024"). */
function headingRemainder(line: string): string {
  const match = HEADING_PREFIX_RE.exec(line.trim());
  const rest = match?.[2]?.trim() ?? "";
  if (!rest) return "";
  if (/^(?:of|and|&|\/|for|with|the|a|an|in|to|on)\b/i.test(rest)) return "";
  // Only treat a real content token as the remainder, not a lowercase continuation.
  return /^[A-Z0-9•\-]/.test(rest) ? rest : "";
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

const PRESERVED_SKILL_LABELS = ["Tools", "Customer Support", "Domain", "Platforms"];

function skillLabel(label: string, items: string[]): string {
  const lower = label.toLowerCase().trim();
  // A previously wrapped line ("Technical Continued") folds back into its base group.
  const base = lower.replace(/\s+continued$/, "").trim();
  if (/soft\s*skills?|personal|behavior|behaviour|interpersonal/.test(base)) return "Soft Skills";
  if (/tool|platform|software/.test(base)) return "Tools";
  if (/domain|industry/.test(base)) return "Domain";
  if (/technical|tech|language|framework|testing|cloud|styling|core|programming/.test(base)) return "Technical Skills";
  const preserved = PRESERVED_SKILL_LABELS.find((value) => value.toLowerCase() === base);
  if (preserved) return preserved;
  const known = items.map((item) => canonicalFor(item)).filter((key): key is string => Boolean(key));
  if (known.length > 0 && known.every((key) => categoryFor(key) === "soft")) return "Soft Skills";
  if (known.length > 0) return "Technical Skills";
  return label.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function mergeSkillGroups(groups: ResumeSkillGroup[]): ResumeSkillGroup[] {
  const result: ResumeSkillGroup[] = [];
  for (const group of groups) {
    const existing = result.find((item) => normalizeForMatch(item.label) === normalizeForMatch(group.label));
    if (!existing) {
      result.push({ label: group.label, items: [...group.items] });
      continue;
    }
    for (const item of group.items) {
      if (existing.items.some((value) => normalizeForMatch(value) === normalizeForMatch(item))) continue;
      existing.items.push(item);
    }
  }
  return result;
}

export function parseSkillGroups(text: string, defaultLabel = "Technical Skills"): ResumeSkillGroup[] {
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

const HAS_DATE = /\b(?:19|20)\d{2}\b|\b(?:present|current|ongoing)\b/i;

function dateContext(line: string): { parts: string[]; dateIndex: number } | null {
  const parts = cleanLine(line).split(/\s*[|•]\s*/).map((part) => part.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  const dateIndex = parts.findIndex(isDateOnlyLine);
  return dateIndex >= 0 ? { parts, dateIndex } : null;
}

function lastContentIndex(lines: string[]): number {
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    if (cleanLine(lines[index])) return index;
  }
  return -1;
}

function canAttachToPrevious(previous: string): boolean {
  const clean = cleanLine(previous);
  if (!clean || isNoiseLine(clean) || headingFor(clean)) return false;
  if (BULLET_PREFIX.test(clean)) return false;
  if (looksLikeContactLine(clean) || isDateOnlyLine(clean) || HAS_DATE.test(clean)) return false;
  return true;
}

/**
 * Attach dates that PDF/DOCX extraction put on their own line ("2022 - Present")
 * or combined with a location ("Remote | 2022 - Present") to the title they belong to.
 */
export function mergeStandaloneDates(lines: string[]): string[] {
  const out: string[] = [];
  let pendingDate = "";

  for (const raw of lines) {
    const line = cleanLine(raw);
    if (!line) {
      if (pendingDate) {
        out.push(pendingDate);
        pendingDate = "";
      }
      out.push(raw);
      continue;
    }

    if (isDateOnlyLine(line)) {
      const previousIndex = lastContentIndex(out);
      if (previousIndex >= 0 && canAttachToPrevious(out[previousIndex])) {
        out[previousIndex] = `${cleanLine(out[previousIndex])} | ${line}`;
      } else {
        pendingDate = line;
      }
      continue;
    }

    const context = dateContext(line);
    const previousIndex = lastContentIndex(out);
    if (context && previousIndex >= 0) {
      const previous = cleanLine(out[previousIndex]);
      const nonDate = context.parts.filter((_, index) => index !== context.dateIndex).join(" | ");
      const contextIsSafe =
        nonDate.length > 0 &&
        nonDate.length <= 60 &&
        !EDUCATION_WORDS.test(nonDate) &&
        !ROLE_WORD.test(nonDate) &&
        !/\b(project|hackathon|internship)\b/i.test(nonDate) &&
        !headingFor(nonDate);
      if (canAttachToPrevious(previous) && (looksLikeLocationLine(nonDate) || (ROLE_WORD.test(previous) && contextIsSafe))) {
        out[previousIndex] = `${previous} | ${line}`;
        continue;
      }
    }

    if (pendingDate) {
      out.push(`${line} | ${pendingDate}`);
      pendingDate = "";
      continue;
    }
    out.push(line);
  }

  if (pendingDate) out.push(pendingDate);
  return out;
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

function isCgpaLine(line: string): boolean {
  const clean = cleanOcrArtifacts(line);
  return /\b(?:cgpa|gpa|percentage|score)\b/i.test(clean)
    || /\b\d{1,3}(?:\.\d{1,2})?\s*%/i.test(clean)
    || /\b\d{1,2}\.\d{1,2}\s*(?:\/\s*\d{1,2})?\b/.test(clean);
}

function isDegreeLine(line: string): boolean {
  const clean = cleanOcrArtifacts(line);
  if (!clean || isCgpaLine(clean)) return false;
  if (new RegExp(`\\b(?:${DEGREE_ALTERNATION})\\b`, "i").test(clean)) return true;
  return /\b(?:intermediate|12th|xii|hsc|higher secondary|secondary|10th|ssc|cbse|icse|matric)\b/i.test(clean);
}

/**
 * Order each education record as institution, then degree/course, then CGPA.
 * Records stay newest-first by the degree's year.
 */
function orderEducationEntries(lines: string[]): string[] {
  const degrees = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => isDegreeLine(line));
  if (degrees.length === 0) return sortEducationReverseChronological(lines);

  const records = degrees.map(({ line, index }) => ({
    institution: [] as string[],
    degree: [line],
    cgpa: [] as string[],
    anchor: index,
    year: yearFromText(line),
  }));

  const nearest = (index: number) => {
    let best = 0;
    for (let i = 1; i < records.length; i += 1) {
      if (Math.abs(records[i].anchor - index) < Math.abs(records[best].anchor - index)) best = i;
    }
    return records[best];
  };

  lines.forEach((line, index) => {
    if (isDegreeLine(line)) return;
    const record = nearest(index);
    if (isCgpaLine(line)) record.cgpa.push(line);
    else if (isInstitutionLine(line)) record.institution.push(line);
    else record.degree.push(line);
  });

  for (const record of records) {
    record.year = yearFromText([...record.institution, ...record.degree, ...record.cgpa].join(" "));
  }
  records.sort((a, b) => (a.year !== b.year ? b.year - a.year : a.anchor - b.anchor));
  return records.flatMap((record) => [...record.institution, ...record.degree, ...record.cgpa]);
}

function normalizeEducation(lines: string[]): string[] {
  return orderEducationEntries(uniqueStrings(lines));
}

function looksLikeContactLine(line: string): boolean {
  return EMAIL_RE.test(line) || hasPhone(line) || URL_RE.test(line);
}

function looksLikeLink(line: string): boolean {
  return URL_RE.test(line) || /\b(linkedin|github|portfolio|behance|dribbble)\b/i.test(line);
}

const CLICK_PLACEHOLDER =
  /^(?:(?:linkedin|github|portfolio|website|behance|dribbble|medium|twitter|x|link|profile)\b[\s:|\-]*)?(?:click\s*(?:here)?|here|link|profile|view\s+(?:profile|resume)|see\s+profile)\s*$/i;

/** Keep only real contact values: a profile URL or a clean phone/email/location. */
function cleanContactSegment(value: string): string {
  let clean = cleanOcrArtifacts(value).trim();
  if (!clean) return "";
  const url = clean.match(
    /(?:https?:\/\/|www\.)\S+|(?:linkedin\.com|github\.com|behance\.net|dribbble\.com|medium\.com|twitter\.com)\/\S+/i,
  )?.[0];
  if (url) return url.replace(/[),.;]+$/, "");
  // Hyperlink display text such as "LinkedIn: Click here" has no recoverable URL.
  clean = clean
    .replace(/^(?:e-?mail|phone|mobile|tel|contact(?:\s+no)?|linkedin|github|portfolio|website|address|location|city)\s*[:\-]\s*/i, "")
    .trim();
  if (!clean || CLICK_PLACEHOLDER.test(clean) || /\bclick here\b/i.test(clean)) return "";
  return clean;
}

function splitContactSegments(line: string): string[] {
  const cleaned = cleanOcrArtifacts(line);
  if (!cleaned) return [];
  if (EMAIL_RE.test(cleaned) || URL_RE.test(cleaned) || hasPhone(cleaned)) {
    const parts = cleaned
      .split(/\s*[|•]\s*|\s{2,}/)
      .map((part) => cleanContactSegment(part))
      .filter(Boolean);
    return parts.length ? parts : [cleaned];
  }
  if (looksLikeLocationLine(cleaned)) {
    return [cleanContactSegment(cleaned.replace(/^(?:location|address|city|based in)\s*[:-]\s*/i, ""))].filter(Boolean);
  }
  return [cleanContactSegment(cleaned)].filter(Boolean);
}

const NON_NAME_WORDS = new Set(
  `resume curriculum vitae profile portfolio engineer engineering developer designer manager analyst scientist
  specialist consultant architect administrator intern internship associate student fresher professional summary
  objective skills skill technologies technology computer science engineering mathematics commerce arts degree
  bachelor master diploma intermediate secondary higher school college university institute board certification
  certifications certificate achievements achievement languages language hobbies hobby interests interest activities
  contact details additional information personal technical soft hard strengths weakness declaration name phone
  email address location linkedin github portfolio reading books listening music travelling traveling travel movies
  films sports cricket football chess gaming games cooking photography dancing singing gardening painting swimming
  hiking cycling fitness yoga volunteer volunteering teamwork communication management solving thinking leadership
  collaboration adaptability creativity punctuality honesty integrity negotiation motivation initiative attitude
  qualities quality learner motivated enthusiastic confident reliable dedicated hardworking hard working public
  speaking listening problem time work ethic positive quick self team player oriented detail`.split(/\s+/).filter(Boolean),
);

const SOFT_SKILL_PHRASES = new Set([
  "time management",
  "problem solving",
  "critical thinking",
  "creative thinking",
  "analytical thinking",
  "communication skills",
  "team work",
  "teamwork",
  "team player",
  "decision making",
  "work ethic",
  "self motivated",
  "quick learner",
  "public speaking",
  "active listening",
  "attention to detail",
  "detail oriented",
  "customer service",
  "leadership skills",
  "leadership qualities",
  "interpersonal skills",
  "conflict resolution",
  "stress management",
  "project management",
  "hard working",
  "positive attitude",
  "problem solver",
]);

function isHobbyOrSkillPhrase(clean: string): boolean {
  const lower = clean.toLowerCase().replace(/\s+/g, " ").trim();
  if (SOFT_SKILL_PHRASES.has(lower)) return true;
  if (/\b(hobby|hobbies|interest|interests|reading|listening|travelling|traveling|books|music|sports|cricket|football|chess|gaming|cooking|photography)\b/i.test(lower)) return true;
  // A line that resolves to a known skill ("Web Development", "Time Management") is never a person's name.
  const canonical = canonicalFor(lower);
  if (canonical) return true;
  return /\b(management|solving|thinking|communication|leadership|teamwork|collaboration|adaptability|creativity|punctuality|honesty|integrity|negotiation|motivation|initiative)\b/i.test(lower);
}

function isPersonNameLine(line: string): boolean {
  const clean = cleanOcrArtifacts(line).replace(/^[#*_\s-]+|[*_\s]+$/g, "").trim();
  if (!clean || clean.length > 60 || clean.length < 4) return false;
  if (/[:\d,()|/&]/.test(clean)) return false;
  if (looksLikeContactLine(clean) || isNoiseLine(clean)) return false;
  if (headingFor(clean)) return false;
  if (looksLikeEducationLine(clean) || looksLikeSkillLine(clean) || looksLikeProjectOrExperienceLine(clean) || looksLikeCertificationLine(clean)) return false;
  if (!looksLikePersonName(clean)) return false;
  const words = clean.split(/\s+/).filter(Boolean);
  if (isHobbyOrSkillPhrase(clean)) return false;
  const isAllCaps = words.every((w) => w === w.toUpperCase());
  const isTitle = words.every((w) => /^[A-Z][a-z'.-]*$/.test(w) || /^[A-Z]{2,3}$/.test(w));
  return isAllCaps || isTitle;
}

const LANGUAGE_TERMS = /\b(english|hindi|tamil|telugu|marathi|bengali|kannada|malayalam|urdu|french|german|spanish|mandarin|japanese|korean|arabic|gujarati|punjabi|odia|assamese)\b/i;
const HOBBY_TERMS = /\b(hobby|hobbies|interest|interests|reading|listening|travelling|traveling|music|sports|cricket|football|chess|gaming|cooking|photography|dancing|singing|gardening|painting|swimming|hiking|cycling|yoga)\b/i;

function isLanguageOrHobbyList(line: string): boolean {
  const parts = line.split(/\s*[,|]\s*/).map((part) => part.trim()).filter(Boolean);
  if (parts.length < 2) return false;
  // A comma-separated list of known languages/skills is content, never the candidate's city.
  return parts.every((part) => LANGUAGE_TERMS.test(part) || HOBBY_TERMS.test(part) || canonicalFor(part) !== null);
}

function looksLikeLocationLine(line: string): boolean {
  const clean = cleanOcrArtifacts(line).replace(/^(?:location|address|city|based in)\s*[:-]\s*/i, "").trim();
  if (!clean || clean.length > 80 || looksLikeContactLine(clean) || headingFor(clean)) return false;
  // "English, Hindi" and "Reading Books, Travelling" are not the candidate's city.
  if (isLanguageOrHobbyList(clean)) return false;
  // A university/college line is education, never the candidate's city.
  if (/\b(university|college|school|institute|academy|polytechnic)\b/i.test(clean)) return false;
  // "Remote | 2022 - Present" is an experience date context, not the candidate's location.
  if (isDateOnlyLine(clean) || /\b(?:19|20)\d{2}\b/.test(clean)) return false;
  if (looksLikeEducationLine(clean) || looksLikeSkillLine(clean) || isPersonNameLine(clean)) return false;
  if (/@/.test(clean) || /https?:|www\.|linkedin|github/i.test(clean)) return false;
  if (/\b(india|united states|usa|uk|uae|canada|australia|germany|singapore|dubai|bengaluru|bangalore|mumbai|delhi|hyderabad|chennai|pune|kolkata|noida|gurgaon|gurugram|remote)\b/i.test(clean)) return true;
  if (/^[A-Za-z .'-]+,\s*[A-Za-z .'-]+(?:,\s*[A-Za-z .'-]+)?(?:\s*-?\s*\d{5,6})?$/.test(clean) && !/\b(university|college|school|institute|project|company|pvt|ltd|inc|technologies|solutions)\b/i.test(clean)) return true;
  return false;
}

function formatPhone(value: string): string {
  return cleanLine(value).replace(/\s+/g, " ").trim();
}

/**
 * Name candidates from one line: the line itself, a "Name: ..." label value,
 * and the leading part of a mixed header line ("LEELA ... | email").
 */
function candidateNamesFromLine(line: string): string[] {
  const out = [line];
  const labelled = line.replace(/^(?:name|candidate(?:\s+name)?)\s*[:\-]\s*/i, "").trim();
  if (labelled !== line) out.push(labelled);
  for (const part of line.split(/\s*[|•;]\s*|\s{2,}/)) {
    const clean = part.trim();
    if (clean && clean !== line) out.push(clean);
  }
  // Leading words before a contact token on the same line.
  const beforeContact = line
    .split(EMAIL_RE)[0]
    .split(PHONE_RE)[0]
    .replace(/\s*[|,;:-]+\s*$/, "")
    .trim();
  if (beforeContact && beforeContact !== line) out.push(beforeContact);
  return out.filter(Boolean);
}

function personNameFromLine(line: string): string {
  return candidateNamesFromLine(line).find((candidate) => isPersonNameLine(candidate)) ?? "";
}

/**
 * Return a confidently detected person name, or "" when the top of the resume only
 * contains hobbies, skills, headings or other non-name phrases.
 */
export function extractCandidateName(text: string): string {
  const lines = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => cleanLine(cleanOcrArtifacts(line.replace(/\t/g, " "))))
    .filter((line) => line && !isDeclarationLine(line));

  const contactIndexes: number[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    if (looksLikeContactLine(lines[index]) || looksLikeLocationLine(lines[index])) contactIndexes.push(index);
  }

  let bestName = "";
  let bestScore = Number.POSITIVE_INFINITY;
  for (let index = 0; index < lines.length; index += 1) {
    const name = personNameFromLine(lines[index]);
    if (!name) continue;
    const anchor = contactIndexes.length > 0
      ? Math.min(...contactIndexes.map((contact) => Math.abs(contact - index)))
      : Number.POSITIVE_INFINITY;
    // Only the top of the resume or a genuine contact neighbour is trustworthy.
    if (index > 15 && anchor > 2) continue;
    const score = (Number.isFinite(anchor) ? anchor : 0) * 10 + index;
    if (score < bestScore) {
      bestScore = score;
      bestName = name;
    }
  }

  if (!bestName) {
    // Never drop a real name at the top: strict name checks already block hobbies/skills.
    bestName = lines.slice(0, 20).map(personNameFromLine).find(Boolean) ?? "";
  }
  return bestName;
}

export function extractCandidateHeader(text: string): string[] {
  const rawLines = text.replace(/\r\n?/g, "\n").split("\n").map((l) => cleanOcrArtifacts(l.replace(/\t/g, " "))).map(cleanLine);
  const lines = rawLines.filter((l) => l && !isDeclarationLine(l));
  const bestName = extractCandidateName(text);

  const emails: string[] = [];
  const phones: string[] = [];
  const links: string[] = [];
  const locations: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const email = line.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0];
    if (email && !emails.some((e) => normalizeForMatch(e) === normalizeForMatch(email))) emails.push(email);
    const urlMatches = line.match(/(?:https?:\/\/|www\.)[^\s|,]+|(?:linkedin\.com|github\.com|behance\.net|dribbble\.com|medium\.com)\/[^\s|,]+/ig) ?? [];
    for (const url of urlMatches) {
      const clean = cleanContactSegment(url);
      if (clean && !links.some((l) => normalizeForMatch(l) === normalizeForMatch(clean))) links.push(clean);
    }
    const phoneMatches = line.match(/(?:\+?\d[\d\s().-]{8,}\d)/g) ?? [];
    for (const p of phoneMatches) {
      const digits = p.replace(/\D/g, "");
      if (digits.length >= 10 && digits.length <= 15) {
        const fmt = formatPhone(p);
        if (!phones.some((x) => x.replace(/\D/g, "") === digits)) phones.push(fmt);
      }
    }
    if (looksLikeLocationLine(line)) {
      const loc = cleanContactSegment(line.replace(/^(?:location|address|city)\s*[:-]\s*/i, ""));
      if (loc && !locations.some((x) => normalizeForMatch(x) === normalizeForMatch(loc))) locations.push(loc);
    }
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

/** Separate the optional name from the contact line for every preview/export renderer. */
export function splitResumeHeader(header: string[]): { name: string; contact: string } {
  const lines = header.map((line) => cleanLine(line)).filter(Boolean);
  let name = lines[0] && !looksLikeContactLine(lines[0]) && isPersonNameLine(lines[0]) ? lines[0] : "";
  if (!name) name = lines.map(personNameFromLine).find(Boolean) ?? "";
  const contactParts = lines
    .filter((line) => line !== name)
    .flatMap(splitContactSegments)
    .map(cleanLine)
    .filter((line) => line && !isNoiseLine(line));
  return {
    name,
    contact: contactParts
      .filter((value, index, all) => all.findIndex((candidate) => normalizeForMatch(candidate) === normalizeForMatch(value)) === index)
      .join(" | "),
  };
}

export function parseStructuredResume(text: string): ResumeDocument {
  const document = emptyResumeDocument();
  const lines = text.replace(/\r\n?/g, "\n").split("\n").map((line) => line.replace(/\t/g, " "));
  const headings: HeadingMatch[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const match = headingFor(lines[index] ?? "");
    if (match) headings.push({ index, ...match, rest: headingRemainder(lines[index] ?? "") });
  }

  if (headings.length === 0) {
    const content = lines.map(cleanOcrArtifacts).map(cleanLine).filter((line) => line && !isNoiseLine(line));
    document.header = extractCandidateHeader(text);
    const headerKeys = new Set(document.header.flatMap((h) => splitContactSegments(h)).map((x) => normalizeForMatch(x)));
    if (document.header[0]) headerKeys.add(normalizeForMatch(document.header[0]));
    const remaining = mergeStandaloneDates(content.filter((line) => {
      const k = normalizeForMatch(line);
      if (!k) return false;
      if (headerKeys.has(k)) return false;
      if (document.header.some((h) => normalizeForMatch(h).includes(k) || k.includes(normalizeForMatch(h)))) return false;
      return true;
    }));
    const summaryLines: string[] = [];
    const unclassified: string[] = [];
    for (const line of remaining) {
      if (isDeclarationLine(line) || looksLikeContactLine(line)) continue;
      if (looksLikeEducationLine(line)) { addLines(document.education, [line]); continue; }
      if (isInstitutionLine(line)) {
        const previous = document.education[document.education.length - 1];
        if (previous && /(?:19|20)\d{2}/.test(previous) && !/\b(university|college|school|institute)\b/i.test(previous)) {
          document.education[document.education.length - 1] = `${previous} | ${line}`;
        } else {
          addLines(document.education, [line]);
        }
        continue;
      }
      if (looksLikeAchievementLine(line)) { addLines(document.achievements, [line]); continue; }
      if (looksLikeCertificationLine(line)) { addLines(document.certifications, [line]); continue; }
      if (looksLikeProjectOrExperienceLine(line)) { document.projects.push(...entriesFromLines([line])); continue; }
      if (looksLikeSkillLine(line)) { document.skills = mergeSkillGroups([...document.skills, ...parseSkillGroups(line, "Technical Skills")]); continue; }
      if (/\b(english|hindi|tamil|telugu|marathi|bengali|kannada|malayalam|urdu|french|german|spanish)\b/i.test(line) && line.length < 120) {
        document.additional.push({ heading: "LANGUAGES", lines: [line] });
        continue;
      }
      if (/\b(hobby|hobbies|interest|interests|reading|music|sports|travell?ing|travel|gaming)\b/i.test(line) && line.length < 120) {
        document.additional.push({ heading: "HOBBIES & INTERESTS", lines: [line.replace(/^(?:hobbies|interests|hobbies\s*&\s*interests)\s*[:-]\s*/i, "").trim()] });
        continue;
      }
      if (summaryLines.join(" ").length < 260 && line.length > 35 && !/^[-•]/.test(line)) summaryLines.push(line);
      else unclassified.push(line);
    }
    document.summary = cleanSummaryText(summaryLines.join(" "));
    if (unclassified.length > 0) {
      const edu = unclassified.filter((l) => looksLikeEducationLine(l) || isInstitutionLine(l));
      const achievements = unclassified.filter((l) => looksLikeAchievementLine(l) && !looksLikeEducationLine(l));
      const certs = unclassified.filter((l) => looksLikeCertificationLine(l) && !looksLikeAchievementLine(l) && !looksLikeEducationLine(l));
      const rest = unclassified.filter((l) => !looksLikeEducationLine(l) && !isInstitutionLine(l) && !looksLikeCertificationLine(l) && !looksLikeAchievementLine(l) && !looksLikeContactLine(l));
      if (edu.length) addLines(document.education, edu);
      if (achievements.length) addLines(document.achievements, achievements);
      if (certs.length) addLines(document.certifications, certs);
      if (rest.length) document.additional.push({ heading: "ADDITIONAL INFORMATION", lines: rest });
    }
    document.education = normalizeEducation(document.education);
    document.certifications = uniqueStrings(document.certifications).filter((line) => !isNoiseLine(line));
    document.achievements = uniqueStrings(document.achievements).filter((line) => !isNoiseLine(line));
    document.projectsHeading = practicalSectionHeading(document);
    document.certificationsHeading = certificationsSectionHeading(document);
    document.achievementsHeading = achievementsSectionHeading(document);
    dedupeResumeDocument(document);
    return document;
  }

  document.header = extractCandidateHeader(text);
  const practicalLabels: string[] = [];
  const certificationLabels: string[] = [];
  const achievementLabels: string[] = [];

  for (let index = 0; index < headings.length; index += 1) {
    const heading = headings[index];
    const end = index + 1 < headings.length ? headings[index + 1].index : lines.length;
    const body = mergeStandaloneDates([
      ...(heading.rest ? [heading.rest] : []),
      ...lines.slice(heading.index + 1, end),
    ]);

    switch (heading.name) {
      case "summary":
        document.summary = cleanSummaryText(joinParagraph(body.filter((line) => !isNoiseLine(line))));
        break;
      case "skills":
      case "personalSkills":
        document.skills = mergeSkillGroups([
          ...document.skills,
          ...parseSkillGroups(body.join("\n"), heading.name === "personalSkills" ? "Soft Skills" : "Technical Skills"),
        ]);
        break;
      case "experience": {
        const entries = entriesFromLines(body);
        if (entries.length > 0) {
          practicalLabels.push("EXPERIENCE");
          document.experience.push(...entries);
        }
        break;
      }
      case "projects": {
        const entries = entriesFromLines(body);
        if (entries.length > 0) {
          practicalLabels.push(normalizePracticalLabel(heading.label) || "PROJECTS");
          document.projects.push(...entries);
        }
        break;
      }
      case "achievements":
        if (body.some((line) => cleanLine(line))) {
          achievementLabels.push("ACHIEVEMENTS");
          addLines(document.achievements, body, { preserveBullets: true });
        }
        break;
      case "education":
        addLines(document.education, body);
        break;
      case "certifications": {
        if (body.some((line) => cleanLine(line))) {
          const labels = certificationLabelsFrom(heading.label);
          const combined = labels.includes("CERTIFICATIONS") && labels.includes("ACHIEVEMENTS");
          if (combined) {
            const certLines = body.filter((line) => line && cleanLine(line) && !looksLikeAchievementLine(line));
            const achievementLines = body.filter((line) => line && cleanLine(line) && looksLikeAchievementLine(line));
            if (certLines.length) {
              certificationLabels.push("CERTIFICATIONS");
              addLines(document.certifications, certLines, { preserveBullets: true });
            }
            if (achievementLines.length) {
              achievementLabels.push("ACHIEVEMENTS");
              addLines(document.achievements, achievementLines, { preserveBullets: true });
            }
          } else if (labels.includes("ACHIEVEMENTS")) {
            achievementLabels.push("ACHIEVEMENTS");
            addLines(document.achievements, body, { preserveBullets: true });
          } else {
            certificationLabels.push("CERTIFICATIONS");
            addLines(document.certifications, body, { preserveBullets: true });
          }
        }
        break;
      }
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
        const cleaned = body
          .map((line) => cleanLine(cleanOcrArtifacts(line)))
          .filter((line) => line && !isNoiseLine(line) && !looksLikeContactLine(line) && !looksLikeEducationLine(line));
        const languageLines: string[] = [];
        const hobbyLines: string[] = [];
        const remainingLines: string[] = [];
        for (const line of cleaned) {
          const language = /^languages?(?:\s+known)?\s*[:-]\s*(.+)$/i.exec(line);
          if (language) { languageLines.push(...splitItems(language[1])); continue; }
          const hobby = /^(?:hobbies?|interests?|activities)(?:\s*(?:&|and)\s*(?:hobbies?|interests?|activities))?\s*[:-]\s*(.+)$/i.exec(line);
          if (hobby) { hobbyLines.push(...splitItems(hobby[1])); continue; }
          remainingLines.push(line);
        }
        if (languageLines.length > 0) document.additional.push({ heading: "LANGUAGES", lines: [languageLines.join(", ")] });
        if (hobbyLines.length > 0) document.additional.push({ heading: "HOBBIES & INTERESTS", lines: [hobbyLines.join(", ")] });
        const linesOut = parseAdditionalLines(remainingLines);
        if (linesOut.length === 0) break;
        if (/award|achievement|honou?r|accomplishment/i.test(heading.label)) {
          achievementLabels.push("ACHIEVEMENTS");
          addLines(document.achievements, linesOut);
        } else if (/language/i.test(heading.label)) {
          document.additional.push({ heading: "LANGUAGES", lines: [linesOut.flatMap((line) => splitItems(line).length ? splitItems(line) : [line]).join(", ")] });
        } else if (/hobb|interest|activity/i.test(heading.label)) {
          document.additional.push({ heading: "HOBBIES & INTERESTS", lines: linesOut });
        } else if (/project|hackathon|coursework|practical/i.test(heading.label)) {
          practicalLabels.push(normalizePracticalLabel(heading.label) || "PROJECTS");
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
  document.achievements = pullContacts(document.achievements);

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
      if (looksLikeEducationLine(line) || isInstitutionLine(line)) { addLines(document.education, [line]); continue; }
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
  document.education = normalizeEducation(pullContacts(document.education));
  document.certifications = uniqueStrings(document.certifications).filter((line) => !isNoiseLine(line));
  document.achievements = uniqueStrings(document.achievements).filter((line) => !isNoiseLine(line));
  document.projectsHeading = orderedLabels(practicalLabels, PRACTICAL_LABEL_ORDER) || practicalSectionHeading(document);
  document.certificationsHeading = orderedLabels(certificationLabels, ["CERTIFICATIONS"]) || certificationsSectionHeading(document);
  document.achievementsHeading = orderedLabels(achievementLabels, ["ACHIEVEMENTS"]) || achievementsSectionHeading(document);
  document.summary = cleanSummaryText(document.summary);
  // Merge any recovered contacts but NEVER invent or replace the candidate name.
  const extracted = extractCandidateHeader(text);
  const mergedContacts = [...(document.header.slice(1).flatMap(splitContactSegments)), ...extracted.slice(1).flatMap(splitContactSegments), ...movedContacts.flatMap(splitContactSegments)]
    .map(cleanLine).filter(Boolean).filter((v, i, arr) => arr.findIndex((x) => normalizeForMatch(x) === normalizeForMatch(v)) === i);
  const name = extractCandidateName(text) || (document.header[0] && isPersonNameLine(document.header[0]) ? document.header[0] : "");
  document.header = [...(name ? [name] : []), ...(mergedContacts.length ? [mergedContacts.join(" | ")] : [])];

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
  return normalizeForMatch(applyWeakReplacements(cleanOcrArtifacts(value).replace(/^[-•*]+\s*/, "").replace(/^[A-Za-z ]{1,35}:\s*/, "")));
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
    ...(document.achievements ?? []),
    ...document.additional.flatMap((b) => [b.heading, ...b.lines]),
  ];
  return hay.some((v) => {
    const k = normalizeLoose(v);
    if (!k) return false;
    return k === key || k.includes(key) || key.includes(k);
  });
}

/** Case/punctuation/space-insensitive key used to spot duplicates ("Soft Skills" == "SoftSkills"). */
function duplicateKey(value: string): string {
  // Known skills collapse synonyms too ("Teamwork" == "Collaboration", "TimeManagement" == "Time Management").
  const canonical = canonicalFor(value) ?? canonicalFor(normalizeLoose(value));
  return (canonical ?? normalizeLoose(value)).replace(/\s+/g, "");
}

/** Pretty spelling for a known skill listed without a space ("TimeManagement"). */
function skillDisplayName(value: string): string {
  if (canonicalFor(value)) return value;
  const spaced = value.replace(/([a-z])([A-Z])/g, "$1 $2");
  const canonical = canonicalFor(spaced);
  return canonical ? displayLabel(canonical) : value;
}

function uniqueByKey(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const key = duplicateKey(value);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}

function splitListLine(line: string): { parts: string[]; separator: string } {
  const byPipe = line.split(/\s*[|•;]\s*/).map((part) => part.trim()).filter(Boolean);
  if (byPipe.length > 1) return { parts: byPipe, separator: " | " };
  const parts = line.split(/\s*,\s*/).map((part) => part.trim()).filter(Boolean);
  if (parts.length > 1 && parts.every((part) => part.length <= 40)) return { parts, separator: ", " };
  return { parts: [line.trim()], separator: ", " };
}

/** Remove duplicates within and across sections without dropping unique real content. */
export function dedupeResumeDocument(document: ResumeDocument): void {
  // Skill items are unique across every group; equal labels merge.
  const mergedSkills: ResumeSkillGroup[] = [];
  const seenSkill = new Set<string>();
  const isSoftLabel = (label: string) => /^(?:soft|personal|interpersonal|behaviou?ral)\b/i.test(label);
  // Keep soft skills in the soft group when the same item is listed twice.
  const groupsInPriority = [...document.skills].sort((a, b) => Number(isSoftLabel(b.label)) - Number(isSoftLabel(a.label)));
  for (const group of groupsInPriority) {
    const labelKey = duplicateKey(group.label);
    let target = mergedSkills.find((candidate) => duplicateKey(candidate.label) === labelKey);
    if (!target) {
      target = { label: group.label, items: [] };
      mergedSkills.push(target);
    }
    for (const item of group.items) {
      const key = duplicateKey(item);
      if (!key || seenSkill.has(key)) continue;
      seenSkill.add(key);
      target.items.push(skillDisplayName(item));
    }
  }
  // Restore the author's original group order.
  const groupOrder = new Map(document.skills.map((group, index) => [duplicateKey(group.label), index]));
  mergedSkills.sort((a, b) => (groupOrder.get(duplicateKey(a.label)) ?? 0) - (groupOrder.get(duplicateKey(b.label)) ?? 0));
  document.skills = mergedSkills.filter((group) => group.items.length > 0);

  document.education = uniqueByKey(document.education);
  document.certifications = uniqueByKey(document.certifications);
  document.achievements = uniqueByKey(document.achievements ?? []);

  const seenBullet = new Set<string>();
  const seenDetail = new Set<string>();
  for (const entry of [...document.experience, ...document.projects]) {
    entry.details = entry.details.filter((value) => {
      const key = duplicateKey(value);
      if (!key || seenDetail.has(key)) return false;
      seenDetail.add(key);
      return true;
    });
    entry.bullets = entry.bullets.filter((value) => {
      const key = duplicateKey(value);
      if (!key || seenBullet.has(key)) return false;
      seenBullet.add(key);
      return true;
    });
  }

  // The same entry must not appear under both Experience and Projects.
  const experienceKeys = new Set(
    document.experience.map((entry) => duplicateKey([entry.title, ...entry.details].join(" "))).filter(Boolean),
  );
  document.projects = document.projects.filter((entry) => {
    const key = duplicateKey([entry.title, ...entry.details].join(" "));
    if (!key || !experienceKeys.has(key)) return true;
    const existing = document.experience.find(
      (candidate) => duplicateKey([candidate.title, ...candidate.details].join(" ")) === key,
    );
    if (!existing) return true;
    for (const bullet of entry.bullets) {
      if (!existing.bullets.some((value) => duplicateKey(value) === duplicateKey(bullet))) existing.bullets.push(bullet);
    }
    return false;
  });

  // Additional Information never repeats a skill, education, certification or practical line.
  const seen = new Set<string>();
  const remember = (value: string) => {
    const key = duplicateKey(value);
    if (key) seen.add(key);
  };
  document.education.forEach(remember);
  document.certifications.forEach(remember);
  (document.achievements ?? []).forEach(remember);
  document.skills.forEach((group) => {
    remember(group.label);
    group.items.forEach(remember);
  });
  [...document.experience, ...document.projects].forEach((entry) => {
    remember(entry.title);
    entry.details.forEach(remember);
    entry.bullets.forEach(remember);
  });

  const movedSoftSkills: string[] = [];
  document.additional = document.additional
    .map((block) => {
      const lines: string[] = [];
      for (const line of block.lines) {
        if (/\bclick here\b/i.test(line)) continue;
        const { parts, separator } = splitListLine(line);
        const kept = parts.filter((part) => {
          const key = duplicateKey(part);
          if (!key || seen.has(key)) return false;
          seen.add(key);
          // A soft skill belongs in SKILLS, never under HOBBIES/LANGUAGES.
          const canonical = canonicalFor(part);
          if (canonical && categoryFor(canonical) === "soft") {
            movedSoftSkills.push(part);
            return false;
          }
          return true;
        });
        if (kept.length === 0) continue;
        const value = kept.join(separator);
        if (!lines.some((existing) => duplicateKey(existing) === duplicateKey(value))) lines.push(value);
      }
      return { heading: block.heading, lines };
    })
    .filter((block) => block.lines.length > 0);

  if (movedSoftSkills.length > 0) {
    let soft = document.skills.find((group) => /soft|personal/i.test(group.label));
    if (!soft) {
      soft = { label: "Soft Skills", items: [] };
      document.skills.push(soft);
    }
    soft.items.push(...movedSoftSkills);
  }
}

/** Safety net: make sure no real, non-boilerplate raw line is silently dropped. */
export function ensureResumeCompleteness(document: ResumeDocument, rawText: string): void {
  const rawLines = rawText.replace(/\r\n?/g, "\n").split("\n").map((l) => cleanOcrArtifacts(l.replace(/\t/g, " "))).map(cleanLine);
  const header = splitResumeHeader(document.header);
  let headerName = header.name;
  const headerContacts = header.contact ? splitContactSegments(header.contact) : [];
  const hasContact = (key: string) =>
    headerContacts.some((contact) => {
      const normalized = normalizeLoose(contact);
      return normalized === key || normalized.includes(key) || key.includes(normalized);
    });
  let inSummary = false;

  for (const raw of rawLines) {
    const line = raw.trim();
    if (!line) continue;
    const heading = headingFor(line);
    if (heading) { inSummary = heading.name === "summary"; continue; }
    if (isNoiseLine(line) || isDateOnlyLine(line)) continue;
    // Hyperlink display text ("LinkedIn: Click here") has no recovery value once the URL is gone.
    if (/\bclick here\b/i.test(line) || /^(?:linkedin|github|portfolio|website|behance|dribbble)\s*:?\s*$/i.test(line)) continue;
    // The summary is rewritten during tailoring; its old prose must not leak into another section.
    if (inSummary) continue;
    if (looksLikeContactLine(line)) {
      const segs = splitContactSegments(line).filter((s) => !isNoiseLine(s));
      for (const seg of segs) {
        const k = normalizeLoose(seg);
        if (!k || hasContact(k)) continue;
        // add missing contact/location to header contact line
        if (EMAIL_RE.test(seg) || hasPhone(seg) || looksLikeLink(seg) || looksLikeLocationLine(seg)) {
          headerContacts.push(seg);
        }
      }
      continue;
    }
    if (headerName && normalizeLoose(headerName) === normalizeLoose(line)) continue;
    if (headerName && isPersonNameLine(line)) {
      const nameKey = normalizeLoose(headerName);
      const lineKey = normalizeLoose(line);
      if (nameKey === lineKey || nameKey.includes(lineKey) || lineKey.includes(nameKey)) continue;
    }
    // A confidently name-shaped line at the top becomes the header name instead of being lost.
    if (!headerName && isPersonNameLine(line)) {
      headerName = line;
      continue;
    }
    if (documentContainsLine(document, line)) continue;

    // Route uncaptured real content to the right section.
    if (looksLikeEducationLine(line) || isInstitutionLine(line)) { addLines(document.education, [line]); continue; }
    if (looksLikeAchievementLine(line)) { addLines(document.achievements, [line]); continue; }
    if (looksLikeCertificationLine(line)) { addLines(document.certifications, [line]); continue; }
    if (looksLikeProjectOrExperienceLine(line)) { document.projects.push(...entriesFromLines([line])); continue; }
    if (looksLikeSkillLine(line)) { document.skills = mergeSkillGroups([...document.skills, ...parseSkillGroups(line, "Technical Skills")]); continue; }
    if (/\b(english|hindi|tamil|telugu|marathi|bengali|kannada|malayalam|urdu|french|german|spanish)\b/i.test(line) && line.length < 120) {
      const existing = document.additional.find((b) => b.heading === "LANGUAGES");
      if (existing) { if (!existing.lines.some((l) => normalizeLoose(l) === normalizeLoose(line))) existing.lines.push(line.replace(/^(?:languages?)\s*[:-]\s*/i, "").trim() || line); }
      else document.additional.push({ heading: "LANGUAGES", lines: [line.replace(/^(?:languages?)\s*[:-]\s*/i, "").trim() || line] });
      continue;
    }
    if (/\b(hobby|hobbies|interest|interests|reading|music|sports|travell?ing|travel|gaming|cricket|football|chess)\b/i.test(line) && line.length < 120) {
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
  document.education = normalizeEducation(document.education);
  document.certifications = uniqueStrings(document.certifications);
  document.achievements = uniqueStrings(document.achievements ?? []);
  const finalContacts = headerContacts
    .map(cleanLine)
    .filter(Boolean)
    .filter((value, index, all) => all.findIndex((candidate) => normalizeForMatch(candidate) === normalizeForMatch(value)) === index);
  document.header = [...(headerName ? [headerName] : []), ...(finalContacts.length ? [finalContacts.join(" | ")] : [])];
  dedupeResumeDocument(document);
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
    lines.push(practicalSectionHeading(document) || "EXPERIENCE");
    for (const entry of practical) {
      const heading = [entry.title, ...entry.details].filter(Boolean).join(" | ");
      if (heading) lines.push(heading);
      for (const bullet of entry.bullets) lines.push(`- ${bullet}`);
      lines.push("");
    }
  }
  if (document.certifications.length) {
    lines.push(certificationsSectionHeading(document) || "CERTIFICATIONS", ...document.certifications, "");
  }
  if ((document.achievements ?? []).length) {
    lines.push(achievementsSectionHeading(document) || "ACHIEVEMENTS", ...document.achievements, "");
  }
  for (const block of document.additional) {
    if (!block.lines.length) continue;
    lines.push(block.heading.toUpperCase(), ...block.lines, "");
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
