import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { jsPDF } from "jspdf";
import { formatResumeLines, sanitizeResumeExportText } from "./resumeDocumentExportModel.mjs";

/** @param {"pdf" | "docx"} format @param {string} draft @returns {Promise<Blob>} */
export async function createResumeExport(format, draft) {
  const cleanText = sanitizeResumeExportText(draft);
  if (!cleanText) throw new Error("Add an editable resume draft before exporting.");
  if (format === "pdf") return createPdf(cleanText);
  if (format === "docx") return createDocx(cleanText);
  throw new Error("Choose PDF or DOCX export.");
}

function createPdf(text) {
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const margin = 48;
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const maxWidth = pageWidth - margin * 2;
  let y = margin;

  for (const item of formatResumeLines(text)) {
    if (item.kind === "blank") {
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
      if (y + lines.length * lineHeight > pageHeight - margin) {
        pdf.addPage();
        y = margin;
      }
      pdf.text(lines, x, y, { baseline: "top" });
      y += lines.length * lineHeight + (section ? 5 : 2);
    }
    if (y > pageHeight - margin) {
      pdf.addPage();
      y = margin;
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
