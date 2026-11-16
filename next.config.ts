// ============================================================
// Web Portal — Next.js Configuration
// ============================================================
// Bootstraps secrets from Vault at build/dev time and injects
// them into process.env. Service URLs the vault did not return
// are derived from vault-service/projects.json when that file is
// on this machine (dev). The browser reaches no service by its
// URL: portal-service through /api/portal/*, sessions-service
// through /api/sessions/*, both read on the server at request time.
// ============================================================

import { createVaultClient } from "@rodrigo-barraza/utilities-library/node";
import type { NextConfig } from "next";
import { readRegistryServiceUrls } from "./scripts/registry-service-urls.mjs";

/** Services whose URLs the portal's server needs (the portal and sessions
 *  proxy routes, and the accounts role lookup). */
const SERVICE_PROJECT_IDS = [
  "portal-service",
  "sessions-service",
  "accounts-service",
];

const secrets: Record<string, string | undefined> = Object.fromEntries(
  Object.entries(createVaultClient().fetchSync()).map(([key, value]) => [
    key,
    typeof value === "string" ? value : undefined,
  ]),
);

for (const [key, value] of Object.entries(
  readRegistryServiceUrls(process.cwd(), SERVICE_PROJECT_IDS),
)) {
  secrets[key] ||= value;
}

// Inject into process.env so server code (and the sessions proxy, which
// reads its URLs by name at request time) sees them in dev. A variable
// already exported wins — `PORTAL_SERVICE_URL=http://localhost:<port>`
// points a dev client at a local portal-service.
for (const [key, value] of Object.entries(secrets)) {
  if (value !== undefined && !process.env[key]) process.env[key] = value;
}

export default function nextConfig(): NextConfig {
  return {
    output: "standalone",
    poweredByHeader: false,
    // Next 16.3 writes AGENTS.md + CLAUDE.md into the repo whenever an AI
    // agent runs `next dev`; the workspace keeps agent instructions in its
    // own CLAUDE.md, and a generated per-repo one would override them.
    agentRules: false,

    async redirects() {
      return [
        // Page renamed 2026-07: our consumption of third-party APIs.
        {
          source: "/cloud-usage",
          destination: "/external-apis",
          permanent: true,
        },
      ];
    },
    transpilePackages: [
      "@rodrigo-barraza/components-library",
      "@rodrigo-barraza/utilities-library",
    ],
  };
}
