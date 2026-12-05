import { describe, expect, it } from "vitest";
import { escapeCell, toCsv } from "@/modules/reports/csv";

describe("CSV export", () => {
  it("neutralizes spreadsheet formulas (CSV injection)", () => {
    expect(escapeCell("=HYPERLINK(\"http://x\")")).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(escapeCell("+123")).toBe("'+123");
    expect(escapeCell("-1")).toBe("'-1");
    expect(escapeCell("@SUM(A1)")).toBe("'@SUM(A1)");
  });

  it("quotes commas, quotes and new lines", () => {
    expect(escapeCell('Rahim, "the coder"')).toBe('"Rahim, ""the coder"""');
    expect(escapeCell("line1\nline2")).toBe('"line1\nline2"');
  });

  it("writes a header row and empty cells for null values", () => {
    expect(toCsv([{ name: "A", batch: null }, { name: "B", batch: "242" }])).toBe("name,batch\r\nA,\r\nB,242\r\n");
  });

  it("returns empty text for no rows", () => {
    expect(toCsv([])).toBe("");
  });
});
