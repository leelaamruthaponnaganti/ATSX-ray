"use client";

import type { ResumeTemplateId } from "@/lib/enhancement/resumeTemplates";

const PREVIEW_STYLES: Record<ResumeTemplateId, { outer: string; text: string }> = {
  "classic-ats": {
    outer: "border-slate-200 bg-white text-slate-800",
    text: "font-serif text-[11px] leading-[1.75]",
  },
  "modern-clean": {
    outer: "border-indigo-100 bg-slate-50/70 text-slate-800",
    text: "font-sans text-[11px] leading-[1.65]",
  },
  "fresher-entry": {
    outer: "border-emerald-100 bg-emerald-50/30 text-slate-800",
    text: "font-sans text-[11px] leading-[1.6]",
  },
};

export function TailoredResumePreview({
  text,
  templateId,
}: {
  text: string;
  templateId: ResumeTemplateId;
}) {
  return (
    <div className={`overflow-hidden rounded-xl border shadow-sm ${PREVIEW_STYLES[templateId].outer}`}>
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-2.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
        <span>ATS preview</span>
        <span>Single column · selectable text</span>
      </div>
      <pre className={`max-h-[560px] overflow-auto whitespace-pre-wrap px-5 py-5 ${PREVIEW_STYLES[templateId].text}`}>
        {text}
      </pre>
    </div>
  );
}
