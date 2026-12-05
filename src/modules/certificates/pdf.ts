import "server-only";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";

export type CertificateData = {
  certificate_no: string;
  verification_code: string;
  status: string;
  recipient_name: string;
  event_title: string;
  club_name: string;
  event_date: string;
  issued_at: string;
};

// Standard PDF fonts cover Latin text only; other characters are replaced
// so generation never fails (e.g. a name written in Bangla script).
function latin(text: string): string {
  return text.normalize("NFKD").replace(/[^\x20-\x7E]/g, "?");
}

// Builds an A4 landscape certificate with a QR code that opens the public verification page.
export async function buildCertificatePdf(data: CertificateData, verifyUrl: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Certificate ${data.certificate_no}`);
  pdf.setCreator("CCMGS");
  const page = pdf.addPage([842, 595]);
  const { width, height } = page.getSize();
  const serif = await pdf.embedFont(StandardFonts.TimesRoman);
  const serifBold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const sans = await pdf.embedFont(StandardFonts.Helvetica);
  const primary = rgb(0.14, 0.27, 0.5);

  page.drawRectangle({ x: 24, y: 24, width: width - 48, height: height - 48, borderColor: primary, borderWidth: 3 });
  page.drawRectangle({ x: 34, y: 34, width: width - 68, height: height - 68, borderColor: primary, borderWidth: 0.8 });

  const center = (text: string, y: number, size: number, font = serif, color = rgb(0.1, 0.1, 0.12)) => {
    const safe = latin(text);
    const w = font.widthOfTextAtSize(safe, size);
    page.drawText(safe, { x: (width - w) / 2, y, size, font, color });
  };

  center(data.club_name, height - 110, 20, sans, primary);
  center("CERTIFICATE OF PARTICIPATION", height - 160, 30, serifBold, primary);
  center("This certifies that", height - 215, 16);
  center(data.recipient_name, height - 265, 34, serifBold);
  center("participated in", height - 305, 16);
  center(data.event_title, height - 345, 22, serifBold);
  center(`held on ${data.event_date}`, height - 375, 14);

  const qrPng = await QRCode.toBuffer(verifyUrl, { errorCorrectionLevel: "M", margin: 1, width: 240 });
  const qr = await pdf.embedPng(qrPng);
  page.drawImage(qr, { x: width - 170, y: 60, width: 110, height: 110 });
  page.drawText(latin(`Certificate No: ${data.certificate_no}`), { x: 60, y: 92, size: 11, font: sans });
  page.drawText(latin(`Issued: ${data.issued_at.slice(0, 10)}`), { x: 60, y: 76, size: 11, font: sans });
  page.drawText(latin(`Verify: ${verifyUrl}`), { x: 60, y: 60, size: 9, font: sans, color: rgb(0.3, 0.3, 0.35) });
  if (data.status !== "valid") {
    page.drawText(data.status.toUpperCase(), { x: width / 2 - 120, y: height / 2 - 40, size: 72, font: serifBold, color: rgb(0.75, 0.1, 0.1), opacity: 0.35 });
  }
  return pdf.save();
}
