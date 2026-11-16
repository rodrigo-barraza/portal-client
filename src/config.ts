// ============================================================
// Web Portal — Runtime Configuration
// ============================================================
// Typed accessor layer over process.env. The Vault service is
// the single source of truth — next.config.ts hydrates
// process.env from the Vault (falling back to URLs derived from
// vault-service/projects.json in dev) before any module runs,
// and fails a production build that could not resolve them.
//
// This file contains NO defaults, NO hosts and NO secrets.
// ============================================================

/** projectId this client reports to sessions-service under. */
export const PROJECT_NAME = "portal";

/**
 * Where the pages reach portal-service: this server's own /api/portal/*,
 * which checks the admin on every request and adds portal-service's API
 * secret (src/lib/portalUpstream.ts). The browser never calls the service.
 */
export const PORTAL_API = "/api/portal";

// ── Accounts service (role lookup at sign-in) ──────────────────
// Server-side only (NextAuth callbacks), read from the runtime
// environment. The URL may be public; the secret is not.
export const ACCOUNTS_SERVICE_URL = process.env.ACCOUNTS_SERVICE_URL;

// Server-only shared secret for accounts-service internal endpoints.
// NO NEXT_PUBLIC_ fallback — must never be inlined into a client bundle.
export const ACCOUNTS_SERVICE_API_SECRET =
  process.env.ACCOUNTS_SERVICE_API_SECRET || "";
