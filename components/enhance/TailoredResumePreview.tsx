"use client";

import type { ResumeTemplateId } from "@/lib/enhancement/resumeTemplates";
import { buildResumeSections, splitTitleDate } from "@/lib/enhancement/resumeTemplates";
import { parseStructuredResume, splitResumeHeader } from "@/lib/enhancement/resumeStructure";

const PREVIEW_STYLES: Record<ResumeTemplateId, { outer: string; name: string; heading: string; body: string; rule: string; meta: string }> = {
  "classic-ats": {
    outer: "border-slate-200 bg-white text-slate-900",
    name: "text-[22px] font-bold tracking-[0.01em] text-slate-950",
    heading: "text-[12px] font-bold uppercase tracking-[0.14em] text-slate-950 border-b border-slate-500 pb-1",
    body: "text-[12px] leading-[1.7] text-slate-800",
    rule: "border-slate-500",
    meta: "text-[11px] leading-[1.6] text-slate-700",
  },
  "modern-clean": {
    outer: "border-slate-200 bg-white text-slate-900",
    name: "text-[22px] font-bold tracking-[0.01em] text-slate-950",
    heading: "text-[12px] font-bold uppercase tracking-[0.14em] text-slate-950 border-b border-slate-500 pb-1",
    body: "text-[12px] leading-[1.65] text-slate-800",
    rule: "border-slate-500",
    meta: "text-[11px] leading-[1.6] text-slate-700",
  },
  "fresher-entry": {
    outer: "border-slate-200 bg-white text-slate-900",
    name: "text-[22px] font-bold tracking-[0.01em] text-slate-950",
    heading: "text-[12px] font-bold uppercase tracking-[0.14em] text-slate-950 border-b border-slate-500 pb-1",
    body: "text-[12px] leading-[1.6] text-slate-800",
    rule: "border-slate-500",
    meta: "text-[11px] leading-[1.6] text-slate-700",
  },
};

export function TailoredResumePreview({
  text,
  templateId,
}: {
  text: string;
  templateId: ResumeTemplateId;
}) {
  const doc = parseStructuredResume(text);
  const sections = buildResumeSections(doc, templateId);
  const style = PREVIEW_STYLES[templateId];

  return (
    <div className={`overflow-hidden rounded-xl border shadow-sm ${style.outer}`}>
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-2.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500" style={{ fontFamily: '"Times New Roman", Times, serif' }}>
        <span>ATS preview</span>
        <span>Header first · Single column · Selectable</span>
      </div>
      <div className="min-h-[420px] space-y-4 px-7 py-7 sm:px-8" style={{ fontFamily: '"Times New Roman", Times, serif' }}>
        {sections.map((section) => {
          if (section.key === "header") {
            const centered = splitResumeHeader(section.lines);
            return (
              <div key={section.key} className={`border-b pb-3 text-center ${style.rule}`}>
                {centered.name ? <div className={style.name}>{centered.name}</div> : null}
                {centered.contact ? <div className={`mt-1 ${style.meta}`}>{centered.contact}</div> : null}
              </div>
            );
          }
          return (
            <section key={`${section.key}-${section.heading ?? ""}`} aria-label={section.heading ?? section.key}>
              {section.heading ? <h3 className={style.heading}>{section.heading}</h3> : null}
              <div className={`mt-2 space-y-1 ${style.body}`}>
                {section.lines.map((line, index) => {
                  if (!line.trim()) return <div key={`${section.key}-gap-${index}`} className="h-1" />;
                  if (line.startsWith("- ")) {
                    return (
                      <div key={`${section.key}-${index}`} className="flex gap-2 pl-1">
                        <span className="mt-[2px] text-slate-700">•</span>
                        <span>{line.slice(2)}</span>
                      </div>
                    );
                  }
                  const dated = splitTitleDate(line);
                  if (dated) {
                    return (
                      <div key={`${section.key}-${index}`} className="flex items-baseline justify-between gap-3">
                        <span>{dated.title}</span>
                        <span className="shrink-0">{dated.date}</span>
                      </div>
                    );
                  }
                  const labeled = /^([A-Za-z][A-Za-z /&-]{0,35}):\s*(.+)$/.exec(line);
                  if (labeled) {
                    return (
                      <div key={`${section.key}-${index}`}>
                        <span className="font-semibold text-slate-900">{labeled[1]}:</span> <span>{labeled[2]}</span>
                      </div>
                    );
                  }
                  return <div key={`${section.key}-${index}`}>{line}</div>;
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
