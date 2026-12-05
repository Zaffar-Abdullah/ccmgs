import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { buildCertificatePdf } from "@/modules/certificates/pdf";

const base = {
  certificate_no: "CCMGS-2026-000001",
  verification_code: "0123456789abcdef0123456789abcdef",
  status: "valid",
  recipient_name: "Test Student",
  event_title: "Robotics Workshop",
  club_name: "Robotics Club",
  event_date: "2026-12-10",
  issued_at: "2026-12-11T10:00:00Z",
};

describe("certificate PDF", () => {
  it("produces a one-page PDF with metadata", async () => {
    const bytes = await buildCertificatePdf(base, "http://localhost:3000/verify/0123456789abcdef0123456789abcdef");
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getTitle()).toBe("Certificate CCMGS-2026-000001");
  });

  it("does not crash on names in non-Latin script", async () => {
    const bytes = await buildCertificatePdf({ ...base, recipient_name: "জাফর আবদুল্লাহ" }, "http://localhost:3000/verify/x");
    expect(bytes.length).toBeGreaterThan(1000);
  });
});
