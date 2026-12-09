import Docxtemplater from "docxtemplater";
import { renderAsync } from "docx-preview";
import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";
import PizZip from "pizzip";
import type { NoticeType } from "@/lib/notices";

export type NoticeTemplateData = {
  noticeDate: string;
  effectiveDate: string;
  memberName: string;
  teamName: string;
  issuerName: string;
  issuerRole: string;
};

const DOCX_MIME_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

async function restoreWatermark(pages: HTMLElement[]) {
  const image = pages[0] && Array.from(pages[0].querySelectorAll("img")).find((candidate) => {
    const wrapper = candidate.parentElement;
    return wrapper?.style.width === "0px" &&
      wrapper.style.height === "0px" &&
      Number.parseFloat(candidate.style.width) > 200;
  });
  if (!image?.parentElement) return;

  const wrapper = image.parentElement;
  image.style.maxWidth = "none";
  const imageRect = image.getBoundingClientRect();
  const pageRect = pages[0].getBoundingClientRect();
  const left = `${imageRect.left - pageRect.left}px`;
  const top = `${imageRect.top - pageRect.top}px`;
  wrapper.remove();
  const watermarkImages = pages.map((page, index) => {
    const watermark = index === 0 ? image : image.cloneNode(false) as HTMLImageElement;
    page.style.isolation = "isolate";
    watermark.style.position = "absolute";
    watermark.style.left = left;
    watermark.style.top = top;
    watermark.style.maxWidth = "none";
    watermark.style.zIndex = "-1";
    watermark.style.pointerEvents = "none";
    watermark.alt = "";
    page.insertBefore(watermark, page.firstChild);
    return watermark;
  });
  await Promise.all(watermarkImages.map((watermark) => watermark.decode()));
}

export async function buildNoticePdf(type: NoticeType, data: NoticeTemplateData) {
  const templatePath = type === "warning" ? "/warning-letter.docx" : "/termination-letter.docx";
  const response = await fetch(templatePath);
  if (!response.ok) throw new Error("Unable to load the selected letter template.");

  const zip = new PizZip(await response.arrayBuffer());
  const document = new Docxtemplater(zip, { paragraphLoop: true, linebreaks: true });
  document.render(data);
  const completedDocx = document.getZip().generate({ type: "blob", mimeType: DOCX_MIME_TYPE });

  const renderTarget = window.document.createElement("div");
  renderTarget.style.position = "fixed";
  renderTarget.style.left = "-10000px";
  renderTarget.style.top = "0";
  renderTarget.style.width = "850px";
  renderTarget.style.background = "#ffffff";
  window.document.body.appendChild(renderTarget);

  try {
    await renderAsync(completedDocx, renderTarget);
    const pages = Array.from(renderTarget.querySelectorAll<HTMLElement>("section.docx"));
    if (!pages.length) throw new Error("Unable to render the selected letter template.");
    await restoreWatermark(pages);

    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    for (const [index, page] of pages.entries()) {
      const canvas = await html2canvas(page, {
        backgroundColor: "#ffffff",
        height: page.clientHeight,
        scale: 2,
        scrollX: 0,
        scrollY: 0,
        useCORS: true,
        width: page.clientWidth,
      });

      if (index > 0) pdf.addPage();
      pdf.addImage(
        canvas.toDataURL("image/jpeg", 0.96),
        "JPEG",
        0,
        0,
        210,
        297,
        undefined,
        "FAST",
      );
    }

    return pdf.output("blob");
  } finally {
    renderTarget.remove();
  }
}
