import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Docxtemplater from "docxtemplater";
import PizZip from "pizzip";
import { describe, expect, it } from "vitest";
import { normalizeWhatsAppNumber } from "@/lib/notices";

const PUBLIC_DIR = fileURLToPath(new URL("../public", import.meta.url));

describe("normalizeWhatsAppNumber", () => {
  it.each([
    ["0300-1234567", "923001234567"],
    ["300 1234567", "923001234567"],
    ["+92 (300) 123-4567", "923001234567"],
    ["0092 300 1234567", "923001234567"],
  ])("normalizes %s to a WhatsApp-compatible number", (input, expected) => {
    expect(normalizeWhatsAppNumber(input)).toBe(expected);
  });

  it("rejects values outside the supported phone-number length", () => {
    expect(normalizeWhatsAppNumber("12345")).toBeNull();
  });
});

describe("notice DOCX templates", () => {
  it.each(["warning-letter.docx", "termination-letter.docx"])("keeps %s XML valid and fillable", (filename) => {
    const zip = new PizZip(readFileSync(path.join(PUBLIC_DIR, filename)));
    const templateXml = zip.file("word/document.xml")?.asText();
    expect(templateXml?.startsWith('<?xml version="1.0"')).toBe(true);

    const document = new Docxtemplater(zip, { paragraphLoop: true, linebreaks: true });
    document.render({
      noticeDate: "December 9, 2026",
      effectiveDate: "December 9, 2026",
      memberName: "Ayesha Khan",
      teamName: "Photography",
      issuerName: "Test Admin",
      issuerRole: "Admin",
    });

    const renderedXml = document.getZip().file("word/document.xml")?.asText();
    expect(renderedXml).not.toMatch(/\{(?:noticeDate|effectiveDate|memberName|teamName|issuerName|issuerRole)\}/);
  });
});
