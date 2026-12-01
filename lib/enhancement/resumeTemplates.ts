import type { ResumeDocument, ResumeEntry, ResumeSkillGroup } from "./resumeStructure.ts";

export type ResumeTemplateId = "classic-ats" | "modern-clean" | "fresher-entry";

export type ResumeSectionKey =
  | "header"
  | "summary"
  | "skills"
  | "experience"
  | "projects"
  | "education"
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

export const RESUME_TEMPLATES: ResumeTemplateDefinition[] = [
  {
    id: "classic-ats",
    label: "Classic ATS",
    description: "Traditional single-column layout with full section spacing.",
    order: ["header", "summary", "skills", "experience", "projects", "education", "additional"],
    compactDetails: false,
    maxBullets: 5,
    maxSkillsPerGroup: 12,
  },
  {
    id: "modern-clean",
    label: "Modern Clean",
    description: "Same ATS-safe structure with tighter spacing and compact role details.",
    order: ["header", "summary", "skills", "experience", "projects", "education", "additional"],
    compactDetails: true,
    maxBullets: 5,
    maxSkillsPerGroup: 14,
  },
  {
    id: "fresher-entry",
    label: "Fresher / Entry-Level",
    description: "Leads with skills, projects, coursework and education for early-career profiles.",
    order: ["header", "summary", "skills", "projects", "education", "additional", "experience"],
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

function renderSkills(groups: ResumeSkillGroup[], maxPerGroup: number): string {
  return groups
    .flatMap((group) => wrappedSkillGroups(group, maxPerGroup))
    .map((group) => (group.items.length > 0 ? `${group.label}: ${group.items.join(", ")}` : ""))
    .filter(Boolean)
    .join("\n");
}

function renderEntry(entry: ResumeEntry, compactDetails: boolean, maxBullets: number): string {
  const lines: string[] = [];
  const context = [entry.title, ...entry.details].map((value) => value.trim()).filter(Boolean);

  if (context.length === 0) {
    lines.push(...entry.bullets.slice(0, maxBullets).map((bullet) => `- ${bullet}`));
    return lines.join("\n");
  }

  if (compactDetails && context.length > 1) {
    lines.push(`${context[0]} — ${context.slice(1).join(" · ")}`);
  } else {
    lines.push(...context);
  }

  lines.push(...entry.bullets.slice(0, maxBullets).map((bullet) => `- ${bullet}`));
  return lines.join("\n");
}

function renderEntries(entries: ResumeEntry[], compactDetails: boolean, maxBullets: number): string {
  return entries
    .map((entry) => renderEntry(entry, compactDetails, maxBullets))
    .filter(Boolean)
    .join("\n\n");
}

function projectsHeading(document: ResumeDocument): string {
  const label = document.projectsHeading.toUpperCase();
  if (!/project/i.test(label) && /achievement|hackathon|course\s?work/i.test(label)) return label;
  return "PROJECTS & ACHIEVEMENTS";
}

export function renderStructuredResume(document: ResumeDocument, id: ResumeTemplateId = DEFAULT_RESUME_TEMPLATE): string {
  const template = templateFor(id);
  const sections: Record<ResumeSectionKey, string> = {
    header: document.header.filter(Boolean).join("\n"),
    summary: document.summary.trim() ? `PROFESSIONAL SUMMARY\n${document.summary.trim()}` : "",
    skills: renderSkills(document.skills, template.maxSkillsPerGroup)
      ? `SKILLS\n${renderSkills(document.skills, template.maxSkillsPerGroup)}`
      : "",
    experience: document.experience.length > 0
      ? `EXPERIENCE\n${renderEntries(document.experience, template.compactDetails, template.maxBullets)}`
      : "",
    projects: document.projects.length > 0
      ? `${projectsHeading(document)}\n${renderEntries(document.projects, template.compactDetails, template.maxBullets)}`
      : "",
    education: document.education.length > 0 || document.certifications.length > 0
      ? `EDUCATION & CERTIFICATIONS\n${[...document.education, ...document.certifications].join("\n")}`
      : "",
    additional: document.additional
      .filter((section) => section.lines.length > 0)
      .map((section) => `${section.heading.toUpperCase()}\n${section.lines.join("\n")}`)
      .join("\n\n"),
  };

  return template.order
    .map((key) => sections[key].trim())
    .filter(Boolean)
    .join("\n\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
