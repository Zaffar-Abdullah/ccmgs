import { describe, expect, it } from "vitest";
import { dhakaLocalToIso, isoToDhakaLocal } from "@/lib/format";

describe("Dhaka time conversion", () => {
  it("converts a datetime-local value in Dhaka time to UTC", () => {
    expect(dhakaLocalToIso("2026-12-10T09:30")).toBe("2026-12-10T03:30:00.000Z");
  });

  it("handles a time just after midnight in Dhaka (previous day in UTC)", () => {
    expect(dhakaLocalToIso("2026-12-10T00:15")).toBe("2026-12-09T18:15:00.000Z");
  });

  it("round-trips back to the form value", () => {
    expect(isoToDhakaLocal("2026-12-10T03:30:00.000Z")).toBe("2026-12-10T09:30");
  });

  it("rejects malformed input", () => {
    expect(dhakaLocalToIso("10/12/2026")).toBeNull();
  });
});
