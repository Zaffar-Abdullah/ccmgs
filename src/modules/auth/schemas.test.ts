import { describe, expect, it } from "vitest";
import { passwordSchema, safeNext, signUpSchema } from "@/modules/auth/schemas";

describe("safeNext", () => {
  it("allows internal paths", () => {
    expect(safeNext("/clubs/abc")).toBe("/clubs/abc");
  });

  it("blocks open redirects to other sites", () => {
    expect(safeNext("https://evil.example")).toBe("/home");
    expect(safeNext("//evil.example")).toBe("/home");
    expect(safeNext(undefined)).toBe("/home");
  });
});

describe("password rules", () => {
  it("rejects short or letter-only passwords", () => {
    expect(passwordSchema.safeParse("short1").success).toBe(false);
    expect(passwordSchema.safeParse("onlyletterslong").success).toBe(false);
  });

  it("accepts a long password with letters and numbers", () => {
    expect(passwordSchema.safeParse("campusclub2026").success).toBe(true);
  });

  it("requires matching confirmation and normalizes the email", () => {
    const bad = signUpSchema.safeParse({ email: "A@Uni.Test", password: "campusclub2026", confirm: "x" });
    expect(bad.success).toBe(false);
    const good = signUpSchema.safeParse({ email: " A@Uni.Test ", password: "campusclub2026", confirm: "campusclub2026" });
    expect(good.success && good.data.email).toBe("a@uni.test");
  });
});
