import { describe, expect, it } from "vitest";
import { z } from "zod";
import { fromDbError, fromZodError } from "@/lib/result";

describe("fromDbError", () => {
  it("maps a known database code to a friendly message", () => {
    expect(fromDbError({ message: "FORBIDDEN", details: "" }).message).toBe("You do not have permission to do that.");
  });

  it("prefers the database detail text for known codes", () => {
    expect(fromDbError({ message: "VALIDATION", details: "Full name is required" }).message).toBe("Full name is required");
  });

  it("uses an override when one is given", () => {
    expect(fromDbError({ message: "EVENT_FULL" }, { EVENT_FULL: "No seats left" }).message).toBe("No seats left");
  });

  it("never leaks unknown raw database errors", () => {
    const result = fromDbError({ message: 'relation "secret_table" does not exist', code: "42P01" });
    expect(result.message).toBe("Something went wrong. Please try again.");
  });

  it("treats permission-denied as forbidden", () => {
    expect(fromDbError({ message: "permission denied for table x", code: "42501" }).message).toMatch(/permission/);
  });
});

describe("fromZodError", () => {
  it("returns field errors keyed by field name", () => {
    const parsed = z.object({ name: z.string().min(2, "Too short") }).safeParse({ name: "a" });
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(fromZodError(parsed.error).fieldErrors?.name?.[0]).toBe("Too short");
  });
});
