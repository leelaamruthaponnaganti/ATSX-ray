"use client";

import type { ResumeTemplateId } from "@/lib/enhancement/resumeTemplates";
import { buildResumeSections, type ResumeTemplateId as TId } from "@/lib/enhancement/resumeTemplates";
import { parseStructuredResume } from "@/lib/enhancement/resumeStructure";

const PREVIEW_STYLES: Record<TId, { outer: string; name: string; heading: string; body: string }> = {
  "classic-ats": {
    outer: "border-slate-200 bg-white text-slate-800",
    name: "font-serif text-[20px] font-bold tracking-[0.01em] text-slate-900",
    heading: "font-serif text-[11px] font-bold tracking-[0.16em] text-slate-900 border-b border-slate-300 pb-1",
    body: "font-serif text-[11px] leading-[1.7] text-slate-700",
  },
  "modern-clean": {
    outer: "border-indigo-100 bg-slate-50/70 text-slate-800",
    name: "font-sans text-[20px] font-bold tracking-[0.01em] text-slate-900",
    heading: "font-sans text-[10.5px] font-extrabold tracking-[0.18em] text-indigo-900 border-b border-indigo-100 pb-1",
    body: "font-sans text-[11px] leading-[1.65] text-slate-700",
  },
  "fresher-entry": {
    outer: "border-emerald-100 bg-emerald-50/30 text-slate-800",
    name: "font-sans text-[20px] font-bold tracking-[0.01em] text-slate-900",
    heading: "font-sans text-[10.5px] font-extrabold tracking-[0.18em] text-emerald-900 border-b border-emerald-100 pb-1",
    body: "font-sans text-[11px] leading-[1.6] text-slate-700",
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
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-2.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
        <span>ATS preview</span>
        <span>Header first · Single column · Selectable</span>
      </div>
      <div className="min-h-[420px] space-y-4 px-7 py-7 sm:px-8">
        {sections.map((section) => {
          if (section.key === "header") {
            const [name, ...rest] = section.lines;
            return (
              <div key={section.key} className="border-b border-slate-200 pb-3">
                {name ? <div className={style.name}>{name}</div> : null}
                {rest.length ? <div className={`mt-1 ${style.body} text-slate-600`}>{rest.join(" | ")}</div> : null}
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
                        <span className="mt-[2px] text-slate-500">•</span>
                        <span>{line.slice(2)}</span>
                      </div>
                    );
                  }
                  const labeled = /^([A-Za-z][A-Za-z /&-]{0,35}):\s*(.+)$/.exec(line);
                  if (labeled) {
                    return (
                      <div key={`${section.key}-${index}`}>
                        <span className="font-semibold text-slate-800">{labeled[1]}:</span> <span>{labeled[2]}</span>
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
