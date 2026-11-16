// ============================================================
// Portal — Auth.js (next-auth v5) Configuration
// ============================================================
// Google SSO with an email allowlist: only emails listed in
// AUTH_ALLOWED_EMAILS can sign in. On the public domain every page
// asks for the sign-in (see the `authorized` callback): the portal's
// data comes only through /api/portal/*, for the admin alone.
//
// Auth is CONDITIONALLY ENABLED — if AUTH_GOOGLE_ID and
// AUTH_GOOGLE_SECRET are both set, OAuth is active. Otherwise there
// is no sign-in: a public host's pages answer 503 (src/proxy.ts),
// /api/portal/* refuses everyone there, and a private host keeps
// its network trust.
//
// Admin-gated pages (e.g. Web Analytics) additionally require the
// "admin" role, resolved from accounts-service at sign-in and
// stamped into the session (see src/utils/adminAccess.ts).
//
// Required env vars (resolved from Vault) when enabled:
//   AUTH_SECRET                — random 32+ char string for JWT signing
//   AUTH_GOOGLE_ID             — Google OAuth2 Client ID
//   AUTH_GOOGLE_SECRET         — Google OAuth2 Client Secret
//   AUTH_ALLOWED_EMAILS        — comma-separated list of allowed emails
//                                (an empty list admits nobody)
//   ACCOUNTS_SERVICE_URL       — accounts-service base URL (role lookup)
//   ACCOUNTS_SERVICE_API_SECRET — shared secret for the role lookup
// ============================================================

import NextAuth, { type DefaultSession, type NextAuthConfig } from "next-auth";
import "next-auth/jwt";
import Google from "next-auth/providers/google";
import { fetchAccountRoles } from "./services/accountRoles";
import { isAllowedEmail } from "./utils/adminAccess";

declare module "next-auth" {
  interface Session {
    user: {
      /** Persisted roles from accounts-service (e.g. "admin"), stamped at sign-in. */
      roles?: string[];
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    roles?: string[];
  }
}

export const AUTH_ENABLED = !!(
  process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET
);

/**
 * Parse the comma-separated allowlist once at module load.
 */
const ALLOWED_EMAILS = (process.env.AUTH_ALLOWED_EMAILS || "")
  .split(",")
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

/** Auth.js callbacks, exported so a test drives the real ones. */
export const callbacks: NextAuthConfig["callbacks"] = {
  /**
   * Only the allowlisted emails sign in; an empty list admits nobody
   * (isAllowedEmail). With auth disabled there is no sign-in to gate.
   */
  signIn({ user }) {
    if (!AUTH_ENABLED) return true;
    return isAllowedEmail(user.email, ALLOWED_EMAILS);
  },

  /**
   * Resolve persisted roles from accounts-service and carry them on the
   * JWT. Role changes take effect on the next sign-in, not mid-session.
   */
  async jwt({ token, user }) {
    if (user) {
      token.roles = await fetchAccountRoles(user.email);
    } else if (token.roles === undefined && token.email) {
      // Sessions issued before roles existed — backfill once.
      token.roles = await fetchAccountRoles(token.email);
    }
    return token;
  },

  /** Expose the resolved roles on the session for UI and route gates. */
  async session({ session, token }) {
    if (session.user) {
      session.user.roles = token.roles ?? [];
    }
    return session;
  },

  /**
   * Proxy (src/proxy.ts) authorization check for public hosts (a
   * private host never reaches it). Every page asks for the sign-in:
   * the portal's data comes only through /api/portal/*, for the admin
   * (owner, 2026-11-16, asked whether api.portal.rod.dev should require
   * the admin sign-in: "Yes"), so a page shown signed out would show
   * nothing. An API route answers for itself, with a JSON refusal and
   * never the sign-in page.
   */
  authorized({ auth: session, request }) {
    if (request.nextUrl.pathname.startsWith("/api/")) return true;
    return !!session?.user;
  },
};

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: AUTH_ENABLED ? [Google] : [],
  trustHost: true,
  callbacks,
});
