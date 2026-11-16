// ============================================================
// Portal — Next.js Proxy (auth gate)
// ============================================================
// Next 16 renamed the `middleware` file convention to `proxy`
// (Node.js runtime). Uses the shared auth gate factory from
// utilities-library: private-network hosts bypass it, public
// hosts go through Auth.js, whose `authorized` callback in
// src/auth.ts decides who passes.
//
// The shared gate passes every request when the Google sign-in
// is not configured (AUTH_ENABLED false: no keys, say a start
// the vault could not answer). On a public host that would show
// the pages to anybody, so they answer 503 instead; the API
// routes refuse for themselves, and a private host keeps its
// network trust.
// ============================================================

import { createAuthMiddleware } from "@rodrigo-barraza/utilities-library/nextjs";
import { auth, AUTH_ENABLED } from "@/auth";
import { isPrivateHost } from "@/utils/adminAccess";

// Auth.js supports calling `auth(request)` directly as a proxy handler
// (it runs the `authorized` callback and refreshes the session cookie),
// but its overloaded type only declares the wrapper form — hence the cast.
const authGate = auth as unknown as (request: Request) => Promise<Response>;

const gate = createAuthMiddleware({
  auth: authGate,
  authEnabled: AUTH_ENABLED,
});

export async function proxy(request: Request): Promise<Response> {
  if (
    !AUTH_ENABLED &&
    !isPrivateHost(request.headers.get("host")) &&
    !new URL(request.url).pathname.startsWith("/api/")
  ) {
    return new Response("Sign-in is not configured on this server.", {
      status: 503,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  }
  return gate(request);
}

export const config = {
  // Static images (public/ and the app/icon.png metadata route) never need
  // a session — skip the per-request session decode for them.
  matcher: [
    "/((?!api/auth|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|ico|webp)$).*)",
  ],
};
