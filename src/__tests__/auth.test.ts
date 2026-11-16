import { afterEach, describe, expect, it, vi } from "vitest";

// The real sign-in callback of src/auth.ts, with the sign-in configured: the
// module reads its environment once, so each case loads it afresh. NextAuth
// itself (which needs Next's server runtime) and the Google provider are
// stubs; the callbacks are the module's own.
async function signInWith(allowed: string) {
  vi.resetModules();
  vi.doMock("next-auth", () => ({
    default: () => ({
      handlers: {},
      auth: vi.fn(),
      signIn: vi.fn(),
      signOut: vi.fn(),
    }),
  }));
  vi.doMock("next-auth/jwt", () => ({}));
  vi.doMock("next-auth/providers/google", () => ({ default: {} }));
  vi.stubEnv("AUTH_GOOGLE_ID", "client-id");
  vi.stubEnv("AUTH_GOOGLE_SECRET", "client-secret");
  vi.stubEnv("AUTH_ALLOWED_EMAILS", allowed);
  const { callbacks } = await import("@/auth");
  return (email: string | null) =>
    callbacks!.signIn!({ user: { email } } as never);
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the sign-in callback", () => {
  it("admits nobody when AUTH_ALLOWED_EMAILS is empty", async () => {
    const signIn = await signInWith("");
    expect(await signIn("outsider@example.net")).toBe(false);
    expect(await signIn("owner@example.com")).toBe(false);
  });

  it("admits only the listed emails", async () => {
    const signIn = await signInWith("owner@example.com, second@example.com");
    expect(await signIn("Owner@Example.com")).toBe(true);
    expect(await signIn("second@example.com")).toBe(true);
    expect(await signIn("outsider@example.net")).toBe(false);
    expect(await signIn(null)).toBe(false);
  });
});
