import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";

const jd = `Senior Frontend Engineer. Requirements: React, TypeScript, Next.js, Tailwind CSS, REST APIs, CI/CD, Agile, accessibility, testing and clear communication. You will lead projects and mentor engineers. Improve performance and write unit tests.`;

const resume = `Jane Doe
jane.doe@example.com | +1 (415) 555-0131

SUMMARY
Frontend engineer with 5 years of experience building React and TypeScript applications.

EXPERIENCE
- Built a React dashboard used by 8,000 users and reduced load time by 32%.
- Led a team of 3 engineers migrating to Next.js, cutting deploy time by 40%.
- Implemented Jest tests, increasing coverage from 40% to 78%.

SKILLS
React, TypeScript, Next.js, REST APIs, Tailwind CSS, Git, Docker
EDUCATION
B.S. Computer Science, 2020`;

const lowJd = `Senior Frontend Engineer — Onebridge
Requirements: 3+ years of professional experience with React, ReactJS, TypeScript, Next.js and JavaScript. You will build accessible interfaces with Tailwind CSS, integrate REST APIs and GraphQL, write tests, ship through CI/CD pipelines and improve performance. Experience with AWS, Docker, monitoring and data analysis is preferred. Strong communication and leadership skills are required.`;

const lowResume = `Jordan Lee
jordan.lee@example.com

SUMMARY
I am a hard working person who likes computers and wants to work in technology. I have done some tasks and helped my team with the website.

EXPERIENCE
Assistant Developer — Corner Shop, 2021 - 2022
- Responsible for helping with the website.
- Worked on fixing bugs when they came up.
- Helped with data entry and weekly reports.
- Participated in meetings with the team.

SKILLS
HTML, CSS

EDUCATION
Some College, 2021`;

const graduateJd = `Designation: IT Customer Service New Associate
Company: Accenture
Ability to work as part of a global team across world regions. Our business solutions create value and success for customers.
We need people who can support clients in a service operations environment. This role includes email support, live chat support, ticketing, incident management, CRM, Jira and Microsoft Excel.
Required experience with Git/GitHub version control, DevOps workflows, web applications and real-time application development using these tools.
You will handle customer service requests and data entry with attention to detail. The largest network of centers offers excellent learning opportunities.`;

const graduateResume = `Aarav Sharma
aarav.sharma@example.com | +91 98765 43210

SUMMARY
Computer science graduate interested in technology and customer support.

TECHNICAL SKILLS
HTML, CSS, JavaScript

PERSONAL SKILLS
Communication, hard working, punctual

EDUCATION
B.Tech Computer Science, 2024

CERTIFICATIONS
Web Development Fundamentals, 2023

ACHIEVEMENTS
- Developed a realtime application using these tools for college project.
- Assisted with data entry and report preparation for the library.

HACKATHONS
- Participated in a 24 hour hackathon and worked on a web app.

COURSEWORK
Database Management Systems, Object Oriented Programming, Cloud Computing`;

const BANNED = [
  "people", "clients", "company", "services", "service", "operations", "power", "email", "work", "role",
  "ability", "new", "global", "business", "solutions", "team", "customers", "accenture", "world", "largest",
  "network", "centers", "value", "success",
];

function makePdf(text) {
  const escaped = text.replace(/[()\\]/g, (char) => `\\${char}`);
  const stream = `BT /F1 11 Tf 50 750 Td (${escaped}) Tj ET`;
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n",
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    `5 0 obj\n<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream\nendobj\n`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [];
  for (const object of objects) {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += object;
  }
  const xrefOffset = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

async function makeDocx(text) {
  const { Document, Packer, Paragraph } = await import("docx");
  const document = new Document({
    sections: [
      {
        children: text.split("\n").map((line) => new Paragraph({ text: line })),
      },
    ],
  });
  return Buffer.from(await Packer.toBuffer(document));
}

/** Multi-page PDF. Lines may be strings (stacked top-to-bottom) or [text, x, y] pieces. */
function makePdfPages(pages) {
  const escape = (value) => value.replace(/[()\\]/g, (char) => `\\${char}`);
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>"];
  // 1 catalog, 2 pages, 3 font, then page/content pairs.
  objects.push(`<< /Type /Pages /Kids [${pages.map((_, index) => `${4 + index * 2} 0 R`).join(" ")}] /Count ${pages.length} >>`);
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  pages.forEach((lines, index) => {
    const ops = ["BT", "/F1 11 Tf"];
    lines.forEach((line, lineIndex) => {
      if (Array.isArray(line)) {
        const [text, x, y] = line;
        ops.push(`1 0 0 1 ${x} ${y} Tm (${escape(String(text))}) Tj`);
      } else {
        if (lineIndex === 0) ops.push("50 750 Td");
        else ops.push("0 -16 Td");
        ops.push(`(${escape(String(line))}) Tj`);
      }
    });
    ops.push("ET");
    const stream = ops.join("\n");
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + index * 2} 0 R >>`);
    objects.push(`<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`);
  });
  let pdf = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((body, index) => {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

/** Single-page PDF with a real link annotation whose visible text is only "Click here". */
function makePdfWithLink({ text, rect, url }) {
  const escape = (value) => value.replace(/[()\\]/g, (char) => `\\${char}`);
  const [x1, y1, x2, y2] = rect;
  const ops = ["BT", "/F1 11 Tf"];
  text.split("\n").forEach((line, index) => {
    ops.push(`1 0 0 1 50 ${750 - index * 16} Tm (${escape(line)}) Tj`);
  });
  ops.push("ET");
  const stream = ops.join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [4 0 R] /Count 1 >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Annots [5 0 R] /Contents 6 0 R >>`,
    `<< /Type /Annot /Subtype /Link /Rect [${x1} ${y1} ${x2} ${y2}] /Border [0 0 0] /A << /S /URI /URI (${escape(url)}) >> >>`,
    `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((body, index) => {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

let passed = 0;
let failed = 0;
function report(name, ok, detail = "") {
  if (ok) {
    passed += 1;
    console.log(`  PASS  ${name}${detail ? ` — ${detail}` : ""}`);
  } else {
    failed += 1;
    console.error(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function postJson(path, body) {
  return fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function postForm(path, file, jobDescription, fileName = "resume") {
  const form = new FormData();
  form.append("resume", new File([file], fileName));
  form.append("jobDescription", jobDescription);
  return fetch(`${BASE}${path}`, { method: "POST", body: form });
}

async function readJsonBody(response) {
  const text = await response.text();
  try {
    return { ok: true, data: JSON.parse(text), text };
  } catch {
    return { ok: false, data: null, text };
  }
}

async function safeJson(response) {
  const body = await readJsonBody(response);
  if (!body.ok || !isJsonContentType(response)) {
    throw new Error(`Expected JSON response, got ${response.status} ${response.headers.get("content-type") ?? "?"}: ${body.text.slice(0, 160)}`);
  }
  return body.data;
}

function isJsonContentType(response) {
  return /(?:^|;)\s*application\/(?:[\w.+-]+\+)?json\b/i.test(response.headers.get("content-type") ?? "");
}

function isJsonError(response, body, expectedStatus) {
  return (
    response.status === expectedStatus &&
    body.ok &&
    isJsonContentType(response) &&
    typeof body.data?.error?.code === "string" &&
    typeof body.data?.error?.message === "string"
  );
}

function normalizeSimple(value) {
  return value.toLowerCase().replace(/[^a-z0-9+#\s-]/g, " ").replace(/\s+/g, " ").trim();
}

function summaryOf(text) {
  const match = /^(?:PROFESSIONAL SUMMARY|SUMMARY)\s*\n([\s\S]*?)(?:\n[A-Z][A-Z &/-]{2,60}(?:\n|$)|$)/im.exec(text ?? "");
  return match?.[1]?.replace(/\s+/g, " ").trim() ?? "";
}

function keywordTerms(data) {
  return [
    ...(data?.skills?.matched ?? []).map((item) => item.keyword),
    ...(data?.skills?.semantic ?? []).map((item) => item.keyword),
    ...(data?.skills?.missing ?? []).map((item) => item.keyword),
  ].map(normalizeSimple);
}

function assertResult(data) {
  const fourPillars = ["hardSkills", "roleAlignment", "contextImpact", "parsability"].every(
    (key) => typeof data?.breakdown?.[key] === "number",
  );
  return (
    typeof data.score === "number" &&
    data.score >= 0 &&
    data.score <= 100 &&
    typeof data.verdict === "string" &&
    "detectedRole" in data &&
    fourPillars &&
    Array.isArray(data.skills.matched) &&
    Array.isArray(data.skills.semantic) &&
    Array.isArray(data.skills.missing) &&
    typeof data.xray.rawText === "string" &&
    Array.isArray(data.impact.bullets)
  );
}

async function run() {
  console.log(`\nSmoke testing ${BASE}\n`);

  const healthResponse = await fetch(`${BASE}/api/health`);
  const health = await safeJson(healthResponse);
  report("GET /api/health", healthResponse.status === 200 && health?.status === "ok", JSON.stringify(health ?? {}));

  for (const path of ["/api/analyze", "/api/enhance", "/api/export-docx"]) {
    const response = await fetch(`${BASE}${path}`, { method: "GET" });
    const body = await readJsonBody(response);
    report(`${path} wrong method returns JSON 405`, isJsonError(response, body, 405), `status ${response.status}`);
  }

  const healthPost = await fetch(`${BASE}/api/health`, { method: "POST" });
  const healthPostBody = await readJsonBody(healthPost);
  report("/api/health wrong method returns JSON 405", isJsonError(healthPost, healthPostBody, 405));

  const malformed = await fetch(`${BASE}/api/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{not-json",
  });
  const malformedBody = await readJsonBody(malformed);
  report(
    "Malformed JSON returns JSON 400",
    isJsonError(malformed, malformedBody, 400),
    `code ${malformedBody.data?.error?.code ?? "n/a"}`,
  );

  const wrongContentType = await fetch(`${BASE}/api/analyze`, {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: resume,
  });
  const wrongContentTypeBody = await readJsonBody(wrongContentType);
  report("Unsupported content type returns JSON 415", isJsonError(wrongContentType, wrongContentTypeBody, 415));

  const json = await postJson("/api/analyze", {
    resumeText: resume,
    jobDescription: jd,
    fileName: "Pasted resume text",
    fileType: "text",
  });
  const jsonData = await safeJson(json);
  report(
    "POST JSON analysis",
    json.status === 200 && assertResult(jsonData),
    `status ${json.status}, score ${jsonData?.score ?? "n/a"}`,
  );
  report("Four-pillar weighting reported", /45%.*15%.*20%.*20%/.test(jsonData?.scoringNote ?? ""));

  const clientExtracted = await postJson("/api/analyze", {
    resumeText: resume,
    jobDescription: jd,
    fileName: "client-extracted.txt",
    fileType: "text",
  });
  const clientExtractedData = await safeJson(clientExtracted);
  report(
    "Client-extracted text analysis",
    clientExtracted.status === 200 && assertResult(clientExtractedData),
    `status ${clientExtracted.status}, score ${clientExtractedData?.score ?? "n/a"}`,
  );

  const { DEMO_RESUME_TEXT, SAMPLE_JOB_DESCRIPTION, LOW_SCORE_DEMO_RESUME, LOW_SCORE_SAMPLE_JOB_DESCRIPTION } =
    await import("../lib/sample-data.ts");
  const demoResponse = await postJson("/api/analyze", {
    resumeText: DEMO_RESUME_TEXT,
    jobDescription: SAMPLE_JOB_DESCRIPTION,
    fileName: "Demo resume (sample text)",
    fileType: "text",
  });
  const demoData = await safeJson(demoResponse);
  report(
    "Sample demo analysis works",
    demoResponse.status === 200 && assertResult(demoData),
    `status ${demoResponse.status}, score ${demoData?.score ?? "n/a"}`,
  );

  const oneClickResponse = await postJson("/api/analyze", {
    resumeText: LOW_SCORE_DEMO_RESUME,
    jobDescription: LOW_SCORE_SAMPLE_JOB_DESCRIPTION,
    fileName: "Low-score demo resume",
    fileType: "text",
  });
  const oneClickData = await safeJson(oneClickResponse);
  report(
    "One-click demo analysis works",
    oneClickResponse.status === 200 && assertResult(oneClickData),
    `status ${oneClickResponse.status}, score ${oneClickData?.score ?? "n/a"}`,
  );

  const pdfResponse = await postForm("/api/analyze", makePdf(resume.replace(/\n/g, " ")), jd, "resume.pdf");
  const pdfData = await safeJson(pdfResponse);
  report(
    "Multipart PDF analysis (unpdf)",
    pdfResponse.status === 200 && assertResult(pdfData),
    `status ${pdfResponse.status}, chars ${pdfData?.xray?.rawText?.length ?? 0}, pages ${pdfData?.xray?.metadata?.pages ?? "n/a"}`,
  );

  const docxResponse = await postForm("/api/analyze", await makeDocx(resume), jd, "resume.docx");
  const docxData = await safeJson(docxResponse);
  report(
    "Multipart DOCX analysis (mammoth)",
    docxResponse.status === 200 && assertResult(docxData),
    `status ${docxResponse.status}, chars ${docxData?.xray?.rawText?.length ?? 0}`,
  );

  const pdfPages = [
    [
      "LEELA AMRUTHA PONNAGANTI",
      "leela.ponnaganti@example.com | +91 98765 43210 | Hyderabad, India",
      "LinkedIn: Click here",
      "PROFESSIONAL SUMMARY",
      "Customer support graduate with strong communication and Excel skills.",
      "EDUCATION",
      "B.Com Computer Applications, 2023",
      "Intermediate MPC, 2020",
      "SSC, 2018",
      "TECHNICAL SKILLS",
      "Excel, SQL, HTML",
      "SOFT SKILLS: Time Management, Communication",
    ],
    [
      "LEELA AMRUTHA PONNAGANTI",
      "EXPERIENCE",
      "Support Intern - HelpCo",
      "2022 - 2023",
      "- Handled customer tickets and email support.",
      "CERTIFICATIONS",
      "Excel Fundamentals, 2022",
      "ADDITIONAL INFORMATION",
      "Time Management | Communication | Reading Books | Listening to music",
      "Page 2 of 2",
    ],
  ];
  const layeredPdfResponse = await postForm("/api/analyze", makePdfPages(pdfPages), jd, "leela.pdf");
  const layeredPdfData = await safeJson(layeredPdfResponse);
  const layeredRaw = layeredPdfData?.xray?.rawText ?? "";
  const layeredLines = layeredRaw.split("\n").filter((line) => line.trim());
  report(
    "Layered PDF keeps line breaks and headings",
    layeredPdfResponse.status === 200 &&
      layeredLines.length >= 18 &&
      layeredRaw.includes("LEELA AMRUTHA PONNAGANTI") &&
      layeredRaw.includes("PROFESSIONAL SUMMARY") &&
      layeredRaw.includes("TECHNICAL SKILLS") &&
      layeredRaw.includes("ADDITIONAL INFORMATION") &&
      !layeredRaw.includes("Page 2 of 2"),
    `${layeredLines.length} lines, first "${layeredLines[0] ?? ""}"`,
  );
  const layeredEnhance = await postJson("/api/enhance", {
    resumeText: layeredRaw,
    jobDescription: jd,
    targetRole: "Customer Support Associate",
    targetCompany: "HelpCo",
    experienceLevel: "Fresher / Graduate",
  });
  const layeredTailored = (await safeJson(layeredEnhance))?.enhancedText ?? "";
  report(
    "PDF resume keeps real name and drops link placeholders",
    layeredEnhance.status === 200 &&
      layeredTailored.startsWith("LEELA AMRUTHA PONNAGANTI") &&
      !/click here/i.test(layeredTailored) &&
      /^PROFESSIONAL SUMMARY$/m.test(layeredTailored) &&
      /^EDUCATION$/m.test(layeredTailored) &&
      /^CERTIFICATIONS$/m.test(layeredTailored) &&
      /^Soft Skills: Time Management, Communication$/m.test(layeredTailored) &&
      /Reading Books/.test(layeredTailored) &&
      !/Time Management \|/.test(layeredTailored),
    layeredTailored.split("\n")[0] ?? "no header",
  );

  const linkedPdf = makePdfWithLink({
    text: [
      "LEELA AMRUTHA PONNAGANTI",
      "leela.ponnaganti@example.com | +91 98765 43210",
      "LinkedIn: Click here",
      "PROFESSIONAL SUMMARY",
      "Customer support graduate with Excel and SQL skills.",
      "SKILLS",
      "Excel, SQL",
    ].join("\n"),
    rect: [50, 714, 160, 732],
    url: "https://www.linkedin.com/in/leela-ponnaganti",
  });
  const linkedPdfResponse = await postForm("/api/analyze", linkedPdf, jd, "linked.pdf");
  const linkedPdfData = await safeJson(linkedPdfResponse);
  const linkedRaw = linkedPdfData?.xray?.rawText ?? "";
  report(
    "PDF link annotations recover hidden LinkedIn/GitHub URLs",
    linkedPdfResponse.status === 200 && linkedRaw.includes("https://www.linkedin.com/in/leela-ponnaganti"),
    `status ${linkedPdfResponse.status}`,
  );
  const linkedEnhance = await postJson("/api/enhance", {
    resumeText: linkedRaw,
    jobDescription: jd,
    targetRole: "Customer Support Associate",
    targetCompany: "HelpCo",
    experienceLevel: "Fresher / Graduate",
  });
  const linkedTailored = (await safeJson(linkedEnhance))?.enhancedText ?? "";
  report(
    "Tailored header shows the real profile link instead of 'Click here'",
    linkedEnhance.status === 200 &&
      linkedTailored.includes("https://www.linkedin.com/in/leela-ponnaganti") &&
      !/click here/i.test(linkedTailored),
    linkedTailored.split("\n")[1] ?? "no header",
  );

  const twoColPdf = makePdfPages([
    [
      ["LEELA AMRUTHA PONNAGANTI", 170, 760],
      ["leela.ponnaganti@example.com | +91 98765 43210", 140, 744],
      ["SKILLS", 50, 700],
      ["EXPERIENCE", 300, 700],
      ["Excel", 50, 684],
      ["Support Intern - HelpCo", 300, 684],
      ["SQL", 50, 668],
      ["2022 - 2023", 470, 668],
      ["Communication", 50, 652],
      ["- Handled customer tickets and email support.", 300, 652],
      ["EDUCATION", 50, 620],
      ["PROJECTS", 300, 620],
      ["B.Com Computer Applications, 2023", 50, 604],
      ["Portfolio Website", 300, 604],
      ["SSC, 2018", 50, 588],
      ["- Built a simple website.", 300, 588],
    ],
  ]);
  const twoColResponse = await postForm("/api/analyze", twoColPdf, jd, "two-col.pdf");
  const twoColData = await safeJson(twoColResponse);
  const twoColRaw = twoColData?.xray?.rawText ?? "";
  const twoColLines = twoColRaw.split("\n").map((line) => line.trim()).filter(Boolean);
  const twoColSkillIdx = twoColLines.indexOf("SKILLS");
  const twoColExpIdx = twoColLines.indexOf("EXPERIENCE");
  const twoColEduIdx = twoColLines.indexOf("EDUCATION");
  const twoColProjIdx = twoColLines.indexOf("PROJECTS");
  report(
    "Two-column PDF keeps columns separate and readable",
    twoColResponse.status === 200 &&
      twoColLines.includes("LEELA AMRUTHA PONNAGANTI") &&
      twoColSkillIdx > -1 && twoColEduIdx > twoColSkillIdx &&
      twoColExpIdx > -1 && twoColProjIdx > twoColExpIdx &&
      !twoColLines.some((line) => /SKILLS.*EXPERIENCE|EXPERIENCE.*SKILLS/.test(line)) &&
      !twoColLines.some((line) => /Excel.*Support Intern|Support Intern.*Excel/.test(line)) &&
      twoColLines.includes("Excel") &&
      twoColLines.includes("Support Intern - HelpCo") &&
      twoColLines.includes("B.Com Computer Applications, 2023"),
    `skills@${twoColSkillIdx} edu@${twoColEduIdx} exp@${twoColExpIdx} proj@${twoColProjIdx}`,
  );

  const txtResponse = await postForm("/api/analyze", Buffer.from(resume, "utf8"), jd, "resume.txt");
  const txtData = await safeJson(txtResponse);
  report(
    "Multipart TXT analysis (plain text)",
    txtResponse.status === 200 && assertResult(txtData),
    `status ${txtResponse.status}, chars ${txtData?.xray?.rawText?.length ?? 0}`,
  );

  const scannedResponse = await postForm(
    "/api/analyze",
    makePdf("Jordan Lee jordan@example.com"),
    jd,
    "scanned.pdf",
  );
  const scannedBody = await readJsonBody(scannedResponse);
  report(
    "Scanned/image PDF guard",
    isJsonError(scannedResponse, scannedBody, 422) &&
      scannedBody.data?.error?.message ===
        "Scanned/Image PDF Detected: ATS bots cannot read images. Please upload a text-based PDF or DOCX.",
    `status ${scannedResponse.status}, code ${scannedBody.data?.error?.code ?? "n/a"}`,
  );

  const corruptPdfResponse = await postForm(
    "/api/analyze",
    Buffer.from("%PDF-1.4 this is not a valid PDF", "latin1"),
    jd,
    "corrupt.pdf",
  );
  const corruptPdfBody = await readJsonBody(corruptPdfResponse);
  report(
    "Corrupt PDF returns JSON error",
    isJsonError(corruptPdfResponse, corruptPdfBody, 422) && corruptPdfBody.data?.error?.code === "PDF_UNREADABLE",
    `status ${corruptPdfResponse.status}, code ${corruptPdfBody.data?.error?.code ?? "n/a"}`,
  );

  const corruptDocxResponse = await postForm(
    "/api/analyze",
    Buffer.from("PK\x03\x04word/document.xml not really a zip", "latin1"),
    jd,
    "corrupt.docx",
  );
  const corruptDocxBody = await readJsonBody(corruptDocxResponse);
  report(
    "Corrupt DOCX returns JSON error",
    isJsonError(corruptDocxResponse, corruptDocxBody, 422) && corruptDocxBody.data?.error?.code === "DOCX_UNREADABLE",
    `status ${corruptDocxResponse.status}, code ${corruptDocxBody.data?.error?.code ?? "n/a"}`,
  );

  const stuffed = await postJson("/api/analyze", {
    resumeText: `${resume}\nReact React React React React React`,
    jobDescription: jd,
  });
  const stuffedData = await safeJson(stuffed);
  report("Keyword stuffing guard (>4)", stuffed.status === 200 && stuffedData?.impact?.stuffing?.length > 0, `flags ${stuffedData?.impact?.stuffing?.length ?? 0}`);

  const enhance = await postJson("/api/enhance", {
    resumeText: lowResume,
    jobDescription: lowJd,
    targetRole: "Senior Frontend Engineer",
    targetCompany: "Onebridge",
    experienceLevel: "1–3 Years",
    missingKeywords: ["React", "TypeScript", "Next.js", "Tailwind CSS", "CI/CD", "GraphQL"],
  });
  const enhanceData = await safeJson(enhance);
  const enhancedText = enhanceData?.enhancedText ?? "";
  const candidateSummary = summaryOf(enhancedText);
  const enhancedLines = enhancedText.split(/\n/).map((l) => l.trim()).filter(Boolean);
  const headerFirst = enhancedLines[0] === "Jordan Lee" && /jordan\.lee@example\.com/i.test(enhancedLines[1] || "");
  const summaryIdx = enhancedText.indexOf("PROFESSIONAL SUMMARY");
  const eduIdx = enhancedText.indexOf("EDUCATION");
  const skillsIdx = enhancedText.indexOf("\nSKILLS\n");
  const expIdx = enhancedText.indexOf("\nEXPERIENCE\n");
  report(
    "POST /api/enhance preserves real sections in strict order",
    enhance.status === 200 &&
      headerFirst &&
      summaryIdx > -1 && eduIdx > summaryIdx && skillsIdx > summaryIdx && skillsIdx > eduIdx && expIdx > skillsIdx &&
      !/^PROJECTS$/m.test(enhancedText) &&
      !/^DECLARATION$/im.test(enhancedText) &&
      !/i hereby declare/i.test(enhancedText) &&
      !/\[quantify|\[add |\[insert/i.test(enhancedText) &&
      typeof enhanceData.beforeScore === "number" &&
      typeof enhanceData.projectedScore === "number" &&
      enhanceData.projectedScore > enhanceData.beforeScore,
    `status ${enhance.status}, ${enhanceData?.beforeScore ?? "n/a"}% -> ${enhanceData?.projectedScore ?? "n/a"}%`,
  );
  report(
    "Professional Summary is company-free and role-name-free",
    Boolean(candidateSummary) &&
      !/onebridge/i.test(candidateSummary) &&
      !/\bfrontend engineer\b/i.test(candidateSummary) &&
      !/career goal/i.test(candidateSummary) &&
      /\b(html|css)\b/i.test(candidateSummary),
    candidateSummary || "summary not found",
  );

  const graduateAnalysisResponse = await postJson("/api/analyze", {
    resumeText: graduateResume,
    jobDescription: graduateJd,
    fileName: "Graduate resume",
    fileType: "text",
  });
  const graduateAnalysis = await safeJson(graduateAnalysisResponse);
  const bannedFound = BANNED.filter((term) => keywordTerms(graduateAnalysis).includes(term));
  report(
    "Junk keyword extraction filter",
    graduateAnalysisResponse.status === 200 && bannedFound.length === 0,
    `banned terms found: ${bannedFound.length ? bannedFound.join(", ") : "none"}`,
  );
  report(
    "Full target role title detected",
    graduateAnalysis?.detectedRole === "IT Customer Service New Associate",
    `detected: ${graduateAnalysis?.detectedRole ?? "n/a"}`,
  );
  const projectsCheck = graduateAnalysis?.impact?.sections?.find((section) => section.label === "Projects");
  report(
    "Achievements/Hackathons/Coursework count as practical sections",
    projectsCheck?.present === true,
    `Projects check: ${projectsCheck?.present ?? "n/a"}`,
  );

  const graduateEnhance = await postJson("/api/enhance", {
    resumeText: graduateResume,
    jobDescription: graduateJd,
    targetRole: graduateAnalysis?.detectedRole ?? "IT Customer Service New Associate",
    targetCompany: "Accenture",
    experienceLevel: "Fresher / Graduate",
    missingKeywords: graduateAnalysis?.skills?.missing?.map((item) => item.keyword) ?? [],
    beforeScore: graduateAnalysis?.score,
  });
  const graduateTailored = await safeJson(graduateEnhance);
  const tailoredText = graduateTailored?.enhancedText ?? "";
  const { parseStructuredResume } = await import("../lib/enhancement/resumeStructure.ts");
  const { RESUME_TEMPLATES, renderStructuredResume, renderStructuredResumeMarkdown } = await import("../lib/enhancement/resumeTemplates.ts");
  const requiredCanonicalHeadings = ["PROFESSIONAL SUMMARY", "EDUCATION", "SKILLS", "HACKATHONS / COURSEWORK", "CERTIFICATIONS", "ACHIEVEMENTS"];
  const realFacts = [
    "Aarav Sharma",
    "HTML",
    "Communication",
    "B.Tech Computer Science",
    "Web Development Fundamentals",
    "24 hour hackathon",
    "Database Management Systems",
  ];
  const preservedReal =
    requiredCanonicalHeadings.every((heading) => new RegExp(`^${heading}$`, "m").test(tailoredText)) &&
    realFacts.every((fact) => tailoredText.includes(fact));
  const woven = Array.isArray(graduateTailored?.keywordsWoven) ? graduateTailored.keywordsWoven : [];
  const uniqueWoven = new Set(woven.map(normalizeSimple));
  const wovenPresent = woven.every((term) => normalizeSimple(tailoredText).includes(normalizeSimple(term)));
  const wovenJunk = woven.filter((term) => BANNED.includes(normalizeSimple(term)));
  const skillsBlock = /^SKILLS\s*\n([\s\S]*?)(?:\n[A-Z][A-Z &/()-]{2,60}(?:\n|$)|$)/im.exec(tailoredText)?.[1] ?? "";
  const skillLines = skillsBlock.split("\n").map((line) => line.trim()).filter(Boolean);
  const conciseSkills = skillLines.length > 0 && skillLines.every((line) => line.length < 180 && /:/.test(line));
  const junkInTechnical = skillLines
    .flatMap((line) => line.replace(/^[^:]+:\s*/, "").split(/[,;|]+/))
    .map((part) => normalizeSimple(part))
    .some((part) => BANNED.includes(part));
  const tailoredLines = tailoredText.split(/\n/).map((l)=>l.trim()).filter(Boolean);
  const topHeaderFirst = tailoredLines[0] === "Aarav Sharma" && /aarav\.sharma@example\.com/i.test(tailoredLines[1] || "");
  const orderOk = requiredCanonicalHeadings
    .map((h)=>tailoredText.indexOf(h)).every((idx, i, arr) => idx > -1 && (i === 0 || arr[i-1] < idx));

  report(
    "Tailored resume preserves only real sections in strict order",
    graduateEnhance.status === 200 &&
      preservedReal &&
      topHeaderFirst &&
      orderOk &&
      !/^DECLARATION$/im.test(tailoredText) &&
      !/i hereby declare/i.test(tailoredText) &&
      !/\[quantify|\[add |\[insert/i.test(tailoredText),
    `status ${graduateEnhance.status}`,
  );
  report("Skills use concise labeled lists, not prose", conciseSkills && !junkInTechnical, skillLines.join(" | ").slice(0, 160));

  const structuredResume = parseStructuredResume(tailoredText);
  const renderedTemplates = Object.fromEntries(
    RESUME_TEMPLATES.map((template) => [template.id, renderStructuredResume(structuredResume, template.id)]),
  );
  const templatesKeepFacts = RESUME_TEMPLATES.every((template) => {
    const text = renderedTemplates[template.id];
    const md = renderStructuredResumeMarkdown(structuredResume, template.id);
    const lines = text.split(/\n/).map((l)=>l.trim()).filter(Boolean);
    return (
      lines[0] === "Aarav Sharma" &&
      text.includes("PROFESSIONAL SUMMARY") &&
      text.includes("EDUCATION") &&
      text.includes("SKILLS") &&
      text.includes("B.Tech Computer Science") &&
      text.indexOf("EDUCATION") < text.indexOf("SKILLS") &&
      text.indexOf("PROFESSIONAL SUMMARY") < text.indexOf("EDUCATION") &&
      !/accenture/i.test(summaryOf(text)) &&
      md.startsWith("# Aarav Sharma") &&
      md.includes("## PROFESSIONAL SUMMARY")
    );
  });
  const fresherText = renderedTemplates["fresher-entry"];
  report(
    "Selectable ATS templates keep structure and facts",
    templatesKeepFacts &&
      renderedTemplates["classic-ats"] === tailoredText &&
      !fresherText.includes("\t") &&
      !/\|\s*\|/.test(fresherText),
    `templates ${RESUME_TEMPLATES.map((template) => template.label).join(", ")}`,
  );
  report(
    "Bullet rewritten with real tools, no placeholders",
    tailoredText.includes("Engineered a real-time web application for college project.") &&
      !/using these tools/i.test(tailoredText) &&
      !/contributed to[^.]*contributed to/i.test(tailoredText) &&
      !/\bgit\/github\b|\bdevops\b/i.test(tailoredText),
    tailoredText.split(/\n/).find((line) => line.includes("Engineered a real-time")) ?? "expected bullet not found",
  );
  report(
    "Keywords woven counter is accurate and clean",
    uniqueWoven.size === woven.length && wovenPresent && wovenJunk.length === 0 && !junkInTechnical,
    `count ${woven.length}, junk ${wovenJunk.length || "none"}`,
  );
  report(
    "Projected score never regresses and uses grounded keywords",
    graduateTailored?.beforeScore === graduateAnalysis?.score &&
      typeof graduateTailored?.projectedScore === "number" &&
      graduateTailored.projectedScore >= graduateTailored.beforeScore &&
      /(web applications|real-time applications|data entry)/i.test(tailoredText) &&
      !/career goal/i.test(summaryOf(tailoredText)),
    `${graduateTailored?.beforeScore ?? "n/a"}% -> ${graduateTailored?.projectedScore ?? "n/a"}%`,
  );

  report(
    "Graduate Professional Summary excludes company and role title",
    !/accenture/i.test(summaryOf(tailoredText)) &&
      !/career goal/i.test(summaryOf(tailoredText)) &&
      !/\bit customer service new associate\b/i.test(summaryOf(tailoredText)),
    summaryOf(tailoredText).slice(0, 140),
  );

  const exportResponse = await postJson("/api/export-docx", {
    text: fresherText || tailoredText || enhanceData?.enhancedText || resume,
    fileName: "smoke-tailored-resume",
  });
  const docxBytes = Buffer.from(await exportResponse.arrayBuffer());
  report(
    "POST /api/export-docx",
    exportResponse.status === 200 &&
      docxBytes.subarray(0, 2).toString() === "PK" &&
      (exportResponse.headers.get("content-type") ?? "").includes("wordprocessingml"),
    `status ${exportResponse.status}, ${docxBytes.length} bytes`,
  );

  const exportError = await postJson("/api/export-docx", { text: "short" });
  const exportErrorBody = await readJsonBody(exportError);
  report("DOCX export error returns JSON 400", isJsonError(exportError, exportErrorBody, 400));

  const pdfExport = await postJson("/api/export-pdf", {
    text: fresherText || tailoredText || enhanceData?.enhancedText || resume,
    fileName: "smoke-tailored-resume",
  });
  const pdfBytes = Buffer.from(await pdfExport.arrayBuffer());
  report(
    "POST /api/export-pdf",
    pdfExport.status === 200 &&
      pdfBytes.subarray(0, 4).toString() === "%PDF" &&
      (pdfExport.headers.get("content-type") ?? "").includes("application/pdf"),
    `status ${pdfExport.status}, ${pdfBytes.length} bytes`,
  );
  const pdfExportError = await postJson("/api/export-pdf", { text: "short" });
  const pdfExportErrorBody = await readJsonBody(pdfExportError);
  report("PDF export error returns JSON 400", isJsonError(pdfExportError, pdfExportErrorBody, 400));

  const shortJd = await postJson("/api/analyze", { resumeText: resume, jobDescription: "too short" });
  const shortJdBody = await readJsonBody(shortJd);
  report("Short JD returns JSON 400", isJsonError(shortJd, shortJdBody, 400));

  const emptyResume = await postJson("/api/analyze", { resumeText: "", jobDescription: jd });
  const emptyResumeBody = await readJsonBody(emptyResume);
  report("Empty resume returns JSON 400", isJsonError(emptyResume, emptyResumeBody, 400));

  const wrongType = new FormData();
  wrongType.append("resume", new File([Buffer.from("hello")], "resume.exe", { type: "application/octet-stream" }));
  wrongType.append("jobDescription", jd);
  const wrongResponse = await fetch(`${BASE}/api/analyze`, { method: "POST", body: wrongType });
  const wrongResponseBody = await readJsonBody(wrongResponse);
  report("Unsupported file returns JSON 415", isJsonError(wrongResponse, wrongResponseBody, 415));

  const huge = new FormData();
  huge.append("resume", new File([Buffer.alloc(10 * 1024 * 1024 + 1, 0x41)], "huge.pdf", { type: "application/pdf" }));
  huge.append("jobDescription", jd);
  const hugeResponse = await fetch(`${BASE}/api/analyze`, { method: "POST", body: huge });
  const hugeResponseBody = await readJsonBody(hugeResponse);
  report("Oversized file returns JSON 413", isJsonError(hugeResponse, hugeResponseBody, 413));

  const builderSource = fs.readFileSync(path.join(ROOT, "components/enhance/TailoredResumeBuilder.tsx"), "utf8");
  report(
    "Tailored builder uses neutral Role/Company placeholders",
    builderSource.includes('placeholder="Role"') && builderSource.includes('placeholder="Company name"') && !builderSource.includes('placeholder="Onebridge"') && !builderSource.includes('placeholder="Senior Frontend Engineer"'),
    "Role/Company name placeholders"
  );
  const previewSource = fs.readFileSync(path.join(ROOT, "components/enhance/TailoredResumePreview.tsx"), "utf8");
  report(
    "Preview uses Times New Roman and header/heading dividers",
    previewSource.includes('Times New Roman') && (previewSource.match(/border-b/g) || []).length >= 3,
    "Times New Roman + borders"
  );
  const docxSource = fs.readFileSync(path.join(ROOT, "app/api/export-docx/route.ts"), "utf8");
  const pdfSource = fs.readFileSync(path.join(ROOT, "app/api/export-pdf/route.ts"), "utf8");
  report(
    "DOCX/PDF exports use Times fonts and divider rules",
    docxSource.includes('Times New Roman') && docxSource.includes('border: { bottom: RULE }') && pdfSource.includes('Times-Roman') && pdfSource.includes('__RULE__'),
    "Times + rule lines"
  );
  const commerceResume = `Riya Menon
riya@example.com | +91 98765 43210 | Kochi, India

EDUCATION
MBA (Finance), 2023
B.Com (Hons), 2021
BBA, 2019
Diploma in Business Analytics, 2018
Higher Secondary (12th), 2016
Secondary School (10th), 2014

SKILLS
Technical: Excel, SQL`;

  const commerceRes = await postJson("/api/enhance", {
    resumeText: commerceResume,
    jobDescription: "We need a business analyst with Excel, SQL and reporting skills.",
    targetRole: "Business Analyst",
    targetCompany: "Analytics Corp",
    experienceLevel: "Fresher / Graduate",
    missingKeywords: ["Excel", "SQL"],
  });
  const commerceData = await safeJson(commerceRes);
  const commerceText = commerceData?.enhancedText ?? "";
  const commerceDegrees = ["MBA", "B.Com", "BBA", "Diploma", "12th", "10th"];
  report(
    "Education is dynamic — no degree assumed or injected",
    commerceRes.status === 200 &&
      commerceDegrees.every((degree) => commerceText.includes(degree)) &&
      !/bca/i.test(commerceText) &&
      !/analytics corp/i.test(commerceText),
    `kept ${commerceDegrees.filter((degree) => commerceText.includes(degree)).length}/${commerceDegrees.length} degrees, no BCA, no company-as-employer`
  );
  report(
    "Tailored output has no malformed ++ token",
    !/\+\+/.test(tailoredText || ""),
    "no ++"
  );

  const duplicateResume = `Priya Nair
priya@example.com | +91 90000 00000

PROFESSIONAL SUMMARY
Support associate with a background in customer service.

SKILLS
Technical: Excel, SQL
SoftSkills: TimeManagement, Communication, Problem Solving

ADDITIONAL INFORMATION
Time Management | Problem Solving | Communication | Teamwork
HOBBIES & INTERESTS: Reading Books, Travelling, Listening to music

LANGUAGES
English, Hindi

EXPERIENCE
Support Associate - HelpCo
2021 - 2023
- Handled customer tickets.
- Handled customer tickets.
- Handled customer tickets.`;
  const duplicateRes = await postJson("/api/enhance", {
    resumeText: duplicateResume,
    jobDescription: "Support associate with customer service, Excel and SQL.",
    targetRole: "Support Associate",
    targetCompany: "HelpCo",
    experienceLevel: "1–3 Years",
    missingKeywords: ["Excel", "SQL"],
  });
  const duplicateText = (await safeJson(duplicateRes))?.enhancedText ?? "";
  const duplicateHeader = duplicateText.split(/\n/)[1] ?? "";
  report(
    "No duplicate bullets or skills; soft skills stay in SKILLS",
    duplicateRes.status === 200 &&
      (duplicateText.match(/Handled customer tickets\./g) || []).length === 1 &&
      (duplicateText.match(/Teamwork/g) || []).length === 1 &&
      /Soft Skills:.*Teamwork/.test(duplicateText) &&
      !/^Teamwork$/m.test(duplicateText) &&
      /Soft Skills:[^\n]*Time Management/.test(duplicateText) &&
      !/TimeManagement/.test(duplicateText) &&
      !/Technical:[^\n]*Time Management/.test(duplicateText) &&
      duplicateText.includes("English, Hindi") &&
      !/hindi/i.test(duplicateHeader) &&
      /^EXPERIENCE$/m.test(duplicateText) &&
      !/EXPERIENCE \/ PROJECTS/.test(duplicateText),
    `bullets ${(duplicateText.match(/Handled customer tickets\./g) || []).length}, header "${duplicateHeader}"`,
  );

  const focusRes = await postJson("/api/enhance", {
    resumeText: `Deepa Rao
deepa.rao@example.com

TECHNICAL SKILLS
Python, SQL, HTML, C

SOFT SKILLS
Communication, Time Management

ADDITIONAL INFORMATION
Hobbies: Reading books, Listening to music`,
    jobDescription: "Python fullstack developer role using Python, SQL, HTML and REST APIs.",
    targetRole: "Python Fullstack Developer",
    targetCompany: "Nimbus",
    experienceLevel: "Fresher / Graduate",
    missingKeywords: ["Python", "SQL"],
  });
  const focusText = (await safeJson(focusRes))?.enhancedText ?? "";
  report(
    "Target-role skills kept, off-role languages filtered",
    focusRes.status === 200 &&
      /^Technical Skills:.*Python/m.test(focusText) &&
      /^Soft Skills:.*Communication/m.test(focusText) &&
      !/^Soft Skills:.*Python/m.test(focusText) &&
      !/\bC\b/.test(focusText),
    focusText.split(/\n/).find((line) => line.startsWith("Technical Skills")) ?? "no skills line",
  );
  report(
    "Additional info labels sit on their own line above items",
    /^Hobbies(?: & Interests)?$/m.test(focusText) &&
      /^Reading books$/m.test(focusText) &&
      !/Hobbies:\s*Reading books/.test(focusText),
    focusText.split(/\n/).filter(Boolean).slice(-3).join(" | "),
  );

  const layoutRes = await postJson("/api/enhance", {
    resumeText: `Kiran Das
kiran.das@example.com

EDUCATION
Aditya Degree College, Bangalore | 2021 - 2024
BCA
CGPA: 8.4/10

EXPERIENCE
Developer Intern - TechNova
- □ Delivered Gained hands-on experience building APIs.`,
    jobDescription: "Developer role using Python and REST APIs.",
    targetRole: "Software Developer",
    targetCompany: "TechNova",
    experienceLevel: "Fresher / Graduate",
    missingKeywords: [],
  });
  const layoutText = (await safeJson(layoutRes))?.enhancedText ?? "";
  const eduLines = layoutText.split("\n");
  const instituteAt = eduLines.findIndex((line) => /Aditya Degree College/.test(line));
  const degreeAt = eduLines.findIndex((line) => /^BCA$/m.test(line));
  const cgpaAt = eduLines.findIndex((line) => /^CGPA:/m.test(line));
  report(
    "Education renders institution, then degree, then CGPA",
    layoutRes.status === 200 && instituteAt >= 0 && degreeAt > instituteAt && cgpaAt > degreeAt,
    `institute@${instituteAt} degree@${degreeAt} cgpa@${cgpaAt}`,
  );
  report(
    "Box glyphs become bullets and glued verbs collapse",
    layoutRes.status === 200 &&
      !/[□\u25a1]/.test(layoutText) &&
      !/Delivered Gained/i.test(layoutText) &&
      eduLines.includes("- Gained hands-on experience building APIs."),
    eduLines.find((line) => /hands-on experience/.test(line)) ?? "no bullet",
  );

  const projectOnlyRes = await postJson("/api/enhance", {
    resumeText: `Sneha Iyer
sneha@example.com

PROJECTS
Portfolio Website | 2023
- Designed a responsive site.
- Designed a responsive site.`,
    jobDescription: "Frontend support role using HTML and CSS.",
    targetRole: "Support Associate",
    targetCompany: "HelpCo",
    experienceLevel: "1–3 Years",
    missingKeywords: [],
  });
  const projectOnlyText = (await safeJson(projectOnlyRes))?.enhancedText ?? "";
  report(
    "Single-category resume keeps an accurate heading and readable summary",
    projectOnlyRes.status === 200 &&
      /^PROJECTS$/m.test(projectOnlyText) &&
      !/EXPERIENCE \/ PROJECTS/.test(projectOnlyText) &&
      (projectOnlyText.match(/Designed a responsive site\./g) || []).length === 1 &&
      /^PROFESSIONAL SUMMARY$/m.test(projectOnlyText) &&
      !/\bsupport associate\b/i.test(summaryOf(projectOnlyText)) &&
      /designing a responsive site/i.test(summaryOf(projectOnlyText)),
    summaryOf(projectOnlyText).slice(0, 140) || "summary not found",
  );

  console.log(`\n${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exitCode = 1;
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
