import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { jsPDF } from "jspdf";
import { formatResumeLines, sanitizeResumeExportText } from "./resumeDocumentExportModel.mjs";

const MIN_READABLE_ONE_PAGE_SCALE = 0.88;

/** @param {"pdf" | "docx"} format @param {string} draft @returns {Promise<Blob>} */
export async function createResumeExport(format, draft, options = {}) {
  if (format !== "pdf" && format !== "docx") throw new Error("Choose PDF or DOCX export.");
  const cleanText = sanitizeResumeExportText(draft);
  if (!cleanText) throw new Error("Add an editable resume draft before exporting.");
  if (format === "pdf") return options?.onePage ? createOnePagePdf(cleanText) : createPdf(cleanText);
  if (format === "docx") return createDocx(cleanText);
}

function createOnePagePdf(text) {
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const fit = calculateOnePageLayout(text, pdf, { pageWidth, pageHeight });
  const { margin, layout, usedHeight } = fit;
  let y = margin + Math.max(0, (pageHeight - margin * 2 - usedHeight) / 2);
  for (const entry of layout) {
    if (entry.item.kind === "blank") {
      y += entry.height;
      continue;
    }
    const bullet = entry.item.kind === "bullet";
    pdf.setFont("helvetica", entry.item.kind === "name" || entry.item.kind === "section" ? "bold" : "normal");
    pdf.setFontSize(entry.fontSize);
    pdf.text(entry.lines, margin + (bullet ? 10 : 0), y, { baseline: "top" });
    y += entry.height + entry.after;
  }
  return pdf.output("blob");
}

/** Calculate the bounded, readable one-page layout independently of browser downloads. */
export function calculateOnePageLayout(text, pdf, { pageWidth, pageHeight, margin = 28 } = {}) {
  if (!pdf || !Number.isFinite(pageWidth) || !Number.isFinite(pageHeight) || pageWidth <= margin * 2 || pageHeight <= margin * 2) {
    throw new Error("The one-page PDF layout dimensions are invalid.");
  }
  const maxWidth = pageWidth - margin * 2;
  let scale = 1;
  let layout = [];
  let usedHeight = Number.POSITIVE_INFINITY;

  for (; scale >= MIN_READABLE_ONE_PAGE_SCALE; scale = Math.round((scale - 0.04) * 100) / 100) {
    layout = [];
    usedHeight = 0;
    for (const item of formatResumeLines(text)) {
      if (item.kind === "blank") {
        const height = 5 * scale;
        layout.push({ item, lines: [], fontSize: 0, height, after: 0 });
        usedHeight += height;
        continue;
      }
      const name = item.kind === "name";
      const section = item.kind === "section";
      const bullet = item.kind === "bullet";
      const fontSize = (name ? 17 : section ? 10.5 : 9.5) * scale;
      pdf.setFont("helvetica", name || section ? "bold" : "normal");
      pdf.setFontSize(fontSize);
      const prefix = bullet ? "- " : "";
      const xOffset = bullet ? 10 : 0;
      const lines = pdf.splitTextToSize(prefix + item.text, maxWidth - xOffset);
      const height = lines.length * fontSize * 1.38;
      const after = (section ? 4 : 1.5) * scale;
      layout.push({ item, lines, fontSize, height, after });
      usedHeight += height + after;
    }
    if (usedHeight <= pageHeight - margin * 2) break;
  }

  if (usedHeight > pageHeight - margin * 2) {
    throw new Error("This draft is too long for a readable one-page PDF. Shorten the draft or use the standard PDF export.");
  }
  return { layout, usedHeight, margin, scale };
}

function createPdf(text) {
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const margin = 48;
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const maxWidth = pageWidth - margin * 2;
  const bottom = pageHeight - margin;
  let y = margin;

  for (const item of formatResumeLines(text)) {
    if (item.kind === "blank") {
      if (y + 8 > bottom) {
        pdf.addPage();
        y = margin;
      }
      y += 8;
    } else {
      const name = item.kind === "name";
      const section = item.kind === "section";
      const bullet = item.kind === "bullet";
      const fontSize = name ? 19 : section ? 11 : 10;
      pdf.setFont("helvetica", name || section ? "bold" : "normal");
      pdf.setFontSize(fontSize);
      const prefix = bullet ? "- " : "";
      const x = margin + (bullet ? 12 : 0);
      const lines = pdf.splitTextToSize(prefix + item.text, maxWidth - (bullet ? 12 : 0));
      const lineHeight = fontSize * 1.45;
      for (const line of lines) {
        if (y + lineHeight > bottom) {
          pdf.addPage();
          y = margin;
        }
        pdf.text(line, x, y, { baseline: "top" });
        y += lineHeight;
      }
      y += section ? 5 : 2;
    }
  }
  return pdf.output("blob");
}

async function createDocx(text) {
  const paragraphs = formatResumeLines(text).map((item) => {
    if (item.kind === "blank") return new Paragraph({ text: "", spacing: { after: 100 } });
    if (item.kind === "name") {
      return new Paragraph({
        children: [new TextRun({ text: item.text, bold: true, size: 36 })],
        spacing: { after: 220 },
      });
    }
    if (item.kind === "section") {
      return new Paragraph({
        text: item.text,
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 220, after: 80 },
      });
    }
    if (item.kind === "bullet") {
      return new Paragraph({ text: item.text, bullet: { level: 0 }, spacing: { after: 70 } });
    }
    return new Paragraph({ text: item.text, spacing: { after: 70 } });
  });

  const document = new Document({
    creator: "InterviewOS",
    title: "Resume draft",
    description: "Locally generated editable resume draft",
    sections: [{ properties: {}, children: paragraphs }],
  });
  return Packer.toBlob(document);
}
