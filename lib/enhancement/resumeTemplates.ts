import { achievementsSectionHeading, certificationsSectionHeading, isDateOnlyLine, practicalSectionHeading, splitResumeHeader, type ResumeBlock, type ResumeDocument, type ResumeEntry, type ResumeSkillGroup } from "./resumeStructure.ts";

export type ResumeTemplateId = "classic-ats" | "modern-clean" | "fresher-entry";

export type ResumeSectionKey =
  | "header"
  | "summary"
  | "education"
  | "skills"
  | "experienceProjects"
  | "certifications"
  | "achievements"
  | "additional";

export interface ResumeTemplateDefinition {
  id: ResumeTemplateId;
  label: string;
  description: string;
  order: ResumeSectionKey[];
  compactDetails: boolean;
}

export interface InlineRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
}

/** Parse the sample's **bold** / *italic* markers without dropping the text. */
export function parseInlineRuns(value: string): InlineRun[] {
  const runs: InlineRun[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIndex = 0;
  for (const match of value.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > lastIndex) runs.push({ text: value.slice(lastIndex, index) });
    const token = match[0];
    if (token.startsWith("**")) runs.push({ text: token.slice(2, -2), bold: true });
    else runs.push({ text: token.slice(1, -1), italic: true });
    lastIndex = index + token.length;
  }
  if (lastIndex < value.length) runs.push({ text: value.slice(lastIndex) });
  return runs.length ? runs : [{ text: value }];
}

export function stripInlineFormatting(value: string): string {
  return parseInlineRuns(value).map((run) => run.text).join("");
}

/** Split "Title | Date" and "Role | 2022 - Present" into clean, renderable groups. */
export function splitTitleDate(value: string): { title: string; date: string } | null {
  const match = /^(.*\S)\s*\|\s*([^|]+)$/.exec(value.trim());
  if (!match) return null;
  const date = match[2].trim();
  if (!isDateOnlyLine(date)) return null;
  return { title: match[1].trim(), date };
}

export interface ResumeRenderedSection {
  key: ResumeSectionKey;
  heading?: string;
  lines: string[];
  bulletsByLine?: Record<number, true>;
}

export const RESUME_TEMPLATES: ResumeTemplateDefinition[] = [
  {
    id: "classic-ats",
    label: "Classic ATS",
    description: "Traditional single-column ATS layout with clear section spacing.",
    order: ["header", "summary", "education", "skills", "experienceProjects", "certifications", "achievements", "additional"],
    compactDetails: false,
  },
  {
    id: "modern-clean",
    label: "Modern Clean",
    description: "Same strict ATS order with tighter, modern spacing.",
    order: ["header", "summary", "education", "skills", "experienceProjects", "certifications", "achievements", "additional"],
    compactDetails: true,
  },
  {
    id: "fresher-entry",
    label: "Fresher / Entry-Level",
    description: "Early-career emphasis while keeping the required professional section order.",
    order: ["header", "summary", "education", "skills", "experienceProjects", "certifications", "achievements", "additional"],
    compactDetails: true,
  },
];

export const DEFAULT_RESUME_TEMPLATE: ResumeTemplateId = "classic-ats";

export function isResumeTemplateId(value: unknown): value is ResumeTemplateId {
  return RESUME_TEMPLATES.some((template) => template.id === value);
}

function templateFor(id: ResumeTemplateId): ResumeTemplateDefinition {
  return RESUME_TEMPLATES.find((template) => template.id === id) ?? RESUME_TEMPLATES[0];
}

function renderSkills(groups: ResumeSkillGroup[]): string[] {
  return groups
    .filter((group) => group.items.length > 0)
    .map((group) => `${group.label}: ${group.items.join(", ")}`);
}

function entryLines(entry: ResumeEntry, compactDetails: boolean): string[] {
  const lines: string[] = [];
  const context = [entry.title, ...entry.details].map((value) => value.trim()).filter(Boolean);

  if (context.length === 0) {
    lines.push(...entry.bullets.map((bullet) => `- ${bullet}`));
    return lines;
  }

  if (compactDetails && context.length > 1) {
    lines.push(`${context[0]} — ${context.slice(1).join(" · ")}`);
  } else {
    lines.push(...context);
  }

  lines.push(...entry.bullets.map((bullet) => `- ${bullet}`));
  return lines;
}

function renderEntries(entries: ResumeEntry[], compactDetails: boolean): string[] {
  const lines: string[] = [];
  entries.forEach((entry, index) => {
    const rendered = entryLines(entry, compactDetails);
    if (rendered.length === 0) return;
    if (index > 0) lines.push("");
    lines.push(...rendered);
  });
  return lines;
}

function cleanAdditionalLine(line: string): string {
  return line.replace(/\s+/g, " ").trim();
}

function splitAdditionalItems(value: string): string[] {
  return value.split(/\s*[,|;]\s*/).map((part) => part.trim()).filter(Boolean);
}

function additionalHeadingLabel(heading: string): string {
  const upper = heading.toUpperCase();
  if (/LANGUAGE/.test(upper)) return "Languages";
  if (/HOBB|INTEREST|ACTIVIT/.test(upper)) return "Hobbies & Interests";
  if (/COURSEWORK/.test(upper)) return "Coursework";
  if (/ADDITIONAL|PERSONAL|PROFILE|OTHER|MISC/.test(upper)) return "Additional Information";
  return heading.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function normalizeAdditional(document: ResumeDocument): ResumeBlock[] {
  const blocks: ResumeBlock[] = [];
  const add = (heading: string, lines: string[]) => {
    const existing = blocks.find((item) => item.heading === heading);
    if (!existing) {
      blocks.push({ heading, lines });
      return;
    }
    for (const line of lines) {
      if (!existing.lines.some((value) => value.toLowerCase() === line.toLowerCase())) existing.lines.push(line);
    }
  };

  for (const block of document.additional) {
    const rawHeading = cleanAdditionalLine(block.heading).toUpperCase().replace(/\s*:?\s*$/, "");
    const base = /LANGUAGE/.test(rawHeading) ? "LANGUAGES"
      : /HOBB|INTEREST|ACTIVIT/.test(rawHeading) ? "HOBBIES & INTERESTS"
      : /COURSEWORK/.test(rawHeading) ? "COURSEWORK"
      : /ADDITIONAL|PERSONAL|PROFILE|OTHER|MISC/.test(rawHeading) || !rawHeading ? "ADDITIONAL INFORMATION"
      : rawHeading;
    for (const rawLine of block.lines) {
      const line = cleanAdditionalLine(rawLine);
      if (!line) continue;
      // "Hobbies: Reading Books" becomes its own label line plus items below.
      const labeled = /^([A-Za-z][A-Za-z &/]{1,30}):\s*(.+)$/.exec(line);
      if (labeled) {
        const label = labeled[1].toUpperCase();
        const items = splitAdditionalItems(labeled[2]);
        add(label, /LANGUAGES?/.test(label) ? [items.join(", ")] : items);
      } else if (/HOBBIES/.test(base)) add(base, splitAdditionalItems(line));
      else add(base, [line]);
    }
  }
  return blocks;
}

export function buildResumeSections(document: ResumeDocument, id: ResumeTemplateId = DEFAULT_RESUME_TEMPLATE): ResumeRenderedSection[] {
  const template = templateFor(id);
  const header = splitResumeHeader(document.header);
  const education = document.education.map((line) => line.trim()).filter(Boolean);
  const skills = renderSkills(document.skills);
  const practical = renderEntries([...document.experience, ...document.projects], template.compactDetails);
  const certs = document.certifications.map((line) => line.trim()).filter(Boolean);
  const achievements = (document.achievements ?? []).map((line) => line.trim()).filter(Boolean);
  const additionalBlocks = normalizeAdditional(document);
  // Each label sits on its own line with its items below it, never one crammed line.
  const additionalLines = additionalBlocks.flatMap((block, index) => [
    ...(index > 0 ? [""] : []),
    ...(block.heading === "ADDITIONAL INFORMATION" ? [] : [additionalHeadingLabel(block.heading)]),
    ...block.lines,
  ]);

  const byKey: Record<ResumeSectionKey, ResumeRenderedSection> = {
    header: { key: "header", lines: [...(header.name ? [header.name] : []), ...(header.contact ? [header.contact] : [])] },
    summary: { key: "summary", heading: "PROFESSIONAL SUMMARY", lines: document.summary.trim() ? [document.summary.trim()] : [] },
    education: { key: "education", heading: "EDUCATION", lines: education },
    skills: { key: "skills", heading: "SKILLS", lines: skills },
    experienceProjects: { key: "experienceProjects", heading: practicalSectionHeading(document) || "EXPERIENCE", lines: practical },
    certifications: { key: "certifications", heading: certificationsSectionHeading(document) || "CERTIFICATIONS", lines: certs },
    achievements: { key: "achievements", heading: achievementsSectionHeading(document) || "ACHIEVEMENTS", lines: achievements },
    additional: { key: "additional", heading: "ADDITIONAL INFORMATION", lines: additionalLines },
  };

  return template.order
    .map((key) => byKey[key])
    .filter((section) => section.lines.length > 0)
    // Markdown emphasis from pasted/LLM text must never leak into the preview or exports.
    .map((section) => ({ ...section, lines: section.lines.map(stripInlineFormatting) }));
}

export function renderStructuredResume(document: ResumeDocument, id: ResumeTemplateId = DEFAULT_RESUME_TEMPLATE): string {
  return buildResumeSections(document, id)
    .map((section) => {
      if (section.key === "header") return section.lines.join("\n");
      return [section.heading ?? "", ...section.lines].filter(Boolean).join("\n");
    })
    .filter(Boolean)
    .join("\n\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function renderStructuredResumeMarkdown(document: ResumeDocument, id: ResumeTemplateId = DEFAULT_RESUME_TEMPLATE): string {
  return buildResumeSections(document, id)
    .map((section) => {
      if (section.key === "header") {
        const [name, ...rest] = section.lines;
        const lines: string[] = [];
        if (name) lines.push(`# ${name}`);
        if (rest.length) lines.push(rest.join("  \n"));
        return lines.join("\n\n");
      }
      const lines = [section.heading ? `## ${section.heading}` : ""];
      for (const line of section.lines) {
        if (!line.trim()) {
          lines.push("");
          continue;
        }
        if (line.startsWith("- ")) lines.push(line);
        else if (/^[A-Za-z].+:\s/.test(line) && section.key === "skills") lines.push(`- ${line}`);
        else lines.push(line);
      }
      return lines.filter(Boolean).join("\n");
    })
    .filter(Boolean)
    .join("\n\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function buildResumeFileName(role: string, company: string, templateId: ResumeTemplateId): string {
  const slug = (value: string) => value.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase() || "resume";
  return `${slug(role || "target-role")}-${slug(company || "company")}-${templateId}-tailored-resume`;
}
