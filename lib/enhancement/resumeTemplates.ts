import type { ResumeBlock, ResumeDocument, ResumeEntry, ResumeSkillGroup } from "./resumeStructure.ts";

export type ResumeTemplateId = "classic-ats" | "modern-clean" | "fresher-entry";

export type ResumeSectionKey =
  | "header"
  | "summary"
  | "education"
  | "skills"
  | "experienceProjects"
  | "certificationsAchievements"
  | "additional";

export interface ResumeTemplateDefinition {
  id: ResumeTemplateId;
  label: string;
  description: string;
  order: ResumeSectionKey[];
  compactDetails: boolean;
  maxBullets: number;
  maxSkillsPerGroup: number;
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
    order: ["header", "summary", "education", "skills", "experienceProjects", "certificationsAchievements", "additional"],
    compactDetails: false,
    maxBullets: 5,
    maxSkillsPerGroup: 12,
  },
  {
    id: "modern-clean",
    label: "Modern Clean",
    description: "Same strict ATS order with tighter, modern spacing.",
    order: ["header", "summary", "education", "skills", "experienceProjects", "certificationsAchievements", "additional"],
    compactDetails: true,
    maxBullets: 5,
    maxSkillsPerGroup: 14,
  },
  {
    id: "fresher-entry",
    label: "Fresher / Entry-Level",
    description: "Early-career emphasis while keeping the required professional section order.",
    order: ["header", "summary", "education", "skills", "experienceProjects", "certificationsAchievements", "additional"],
    compactDetails: true,
    maxBullets: 4,
    maxSkillsPerGroup: 14,
  },
];

export const DEFAULT_RESUME_TEMPLATE: ResumeTemplateId = "classic-ats";

export function isResumeTemplateId(value: unknown): value is ResumeTemplateId {
  return RESUME_TEMPLATES.some((template) => template.id === value);
}

function templateFor(id: ResumeTemplateId): ResumeTemplateDefinition {
  return RESUME_TEMPLATES.find((template) => template.id === id) ?? RESUME_TEMPLATES[0];
}

const SKILL_LINE_LIMIT = 160;

function wrappedSkillGroups(group: ResumeSkillGroup, maxPerGroup: number): ResumeSkillGroup[] {
  const wrapped: ResumeSkillGroup[] = [];
  let label = group.label;
  let items: string[] = [];

  const flush = () => {
    if (items.length > 0) wrapped.push({ label, items });
    items = [];
  };

  for (const item of group.items.slice(0, maxPerGroup)) {
    const candidate = `${label}: ${[...items, item].join(", ")}`;
    if (items.length > 0 && candidate.length > SKILL_LINE_LIMIT) {
      flush();
      label = `${group.label} Continued`;
    }
    items.push(item);
  }
  flush();
  return wrapped;
}

function renderSkills(groups: ResumeSkillGroup[], maxPerGroup: number): string[] {
  return groups
    .flatMap((group) => wrappedSkillGroups(group, maxPerGroup))
    .map((group) => (group.items.length > 0 ? `${group.label}: ${group.items.join(", ")}` : ""))
    .filter(Boolean);
}

function entryLines(entry: ResumeEntry, compactDetails: boolean, maxBullets: number): string[] {
  const lines: string[] = [];
  const context = [entry.title, ...entry.details].map((value) => value.trim()).filter(Boolean);

  if (context.length === 0) {
    lines.push(...entry.bullets.slice(0, maxBullets).map((bullet) => `- ${bullet}`));
    return lines;
  }

  if (compactDetails && context.length > 1) {
    lines.push(`${context[0]} — ${context.slice(1).join(" · ")}`);
  } else {
    lines.push(...context);
  }

  lines.push(...entry.bullets.slice(0, maxBullets).map((bullet) => `- ${bullet}`));
  return lines;
}

function renderEntries(entries: ResumeEntry[], compactDetails: boolean, maxBullets: number): string[] {
  const lines: string[] = [];
  entries.forEach((entry, index) => {
    const rendered = entryLines(entry, compactDetails, maxBullets);
    if (rendered.length === 0) return;
    if (index > 0) lines.push("");
    lines.push(...rendered);
  });
  return lines;
}

function cleanAdditionalLine(line: string): string {
  return line
    .replace(/^(?:additional information|languages?|hobbies(?:\s*&\s*interests)?|interests|coursework)\s*[:-]\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeAdditional(document: ResumeDocument): ResumeBlock[] {
  const blocks: ResumeBlock[] = [];
  for (const block of document.additional) {
    const rawHeading = cleanAdditionalLine(block.heading.trim()).toUpperCase().replace(/\s*:?\s*$/, "");
    const heading = /LANGUAGE/.test(rawHeading) ? "LANGUAGES"
      : /HOBB|INTEREST|ACTIVIT/.test(rawHeading) ? "HOBBIES & INTERESTS"
      : /COURSEWORK/.test(rawHeading) ? "COURSEWORK"
      : /ADDITIONAL|PERSONAL|PROFILE|OTHER/.test(rawHeading) ? "ADDITIONAL INFORMATION"
      : rawHeading || "ADDITIONAL INFORMATION";
    const lines = block.lines.map((line) => cleanAdditionalLine(line.trim())).filter(Boolean);
    if (lines.length === 0) continue;
    const targetHeading = (heading === "LANGUAGES" || heading === "HOBBIES & INTERESTS" || heading === "COURSEWORK" || heading === "ADDITIONAL INFORMATION") ? heading : "ADDITIONAL INFORMATION";
    const finalLines = (targetHeading === "ADDITIONAL INFORMATION" && heading !== "ADDITIONAL INFORMATION")
      ? [heading + ": " + lines.join(" | ")]
      : lines;
    const existing = blocks.find((item) => item.heading === targetHeading);
    if (existing) {
      for (const line of finalLines) {
        if (!existing.lines.some((value: string) => value.toLowerCase() === line.toLowerCase())) existing.lines.push(line);
      }
    } else {
      blocks.push({ heading: targetHeading, lines: finalLines });
    }
  }
  return blocks;
}

export function buildResumeSections(document: ResumeDocument, id: ResumeTemplateId = DEFAULT_RESUME_TEMPLATE): ResumeRenderedSection[] {
  const template = templateFor(id);
  const education = document.education.map((line) => line.trim()).filter(Boolean);
  const skills = renderSkills(document.skills, template.maxSkillsPerGroup);
  const practical = renderEntries([...document.experience, ...document.projects], template.compactDetails, template.maxBullets);
  const certs = document.certifications.map((line) => line.trim()).filter(Boolean).map((line)=> line.startsWith('- ') ? line : line);
  const additionalBlocks = normalizeAdditional(document);
  const additionalLines: string[] = [];
  additionalBlocks.forEach((block, index) => {
    if (index > 0) additionalLines.push("");
    additionalLines.push(`${block.heading}: ${block.lines.join(" | ")}`);
  });

  const byKey: Record<ResumeSectionKey, ResumeRenderedSection> = {
    header: { key: "header", lines: document.header.map((line) => line.trim()).filter(Boolean) },
    summary: { key: "summary", heading: "PROFESSIONAL SUMMARY", lines: document.summary.trim() ? [document.summary.trim()] : [] },
    education: { key: "education", heading: "EDUCATION", lines: education },
    skills: { key: "skills", heading: "SKILLS", lines: skills },
    experienceProjects: { key: "experienceProjects", heading: document.projectsHeading?.trim() || "EXPERIENCE / PROJECTS / HACKATHONS", lines: practical },
    certificationsAchievements: { key: "certificationsAchievements", heading: "CERTIFICATIONS & ACHIEVEMENTS", lines: certs },
    additional: { key: "additional", heading: "ADDITIONAL INFORMATION", lines: additionalLines },
  };

  return template.order.map((key) => byKey[key]).filter((section) => section.lines.length > 0);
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
