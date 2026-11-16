// ============================================================
// portal-service — what /api/portal/* forwards, and where
// ============================================================
// portal-service answers only the holder of its API secret (its
// ApiSecretMiddleware; owner, 2026-11-16, asked whether
// api.portal.rod.dev should require the admin sign-in: "Yes"). The
// secret stays on this server: the portal's pages reach the service
// through /api/portal/*, which checks the admin on every request (the
// role from accounts-service in the session, or a private-network
// host, the middleware's own trust, as the /web-analytics gate) and
// adds the secret there.
// ============================================================

import { headers } from "next/headers";
import { auth } from "@/auth";
import { canAccessAdminSide } from "@/utils/adminAccess";

/** portal-service's route groups the portal's pages use. */
export const PORTAL_GROUPS = [
  "services",
  "stats",
  "logs",
  "integrations",
  "object-store",
  "google-analytics",
  "devices",
  "containers",
  "session-analytics",
  "external-apis",
  "watchdog",
] as const;

/**
 * Whether the route's path segments (decoded, as Next hands them) name a
 * route of one of those groups: none empty, none a dot segment, which a
 * URL would resolve outside the group.
 */
export function isPortalPath(segments: readonly string[]): boolean {
  return (
    segments.length > 0 &&
    (PORTAL_GROUPS as readonly string[]).includes(segments[0]) &&
    segments.every(
      (segment) => segment !== "" && segment !== "." && segment !== "..",
    )
  );
}

/**
 * The portal-service URL for those segments, each encoded again as the
 * page encoded it (an object's name keeps its slashes as separate
 * segments, a container's `%2F` stays inside its one), with the query whole.
 */
export function upstreamUrl(
  base: string,
  segments: readonly string[],
  search: string,
): URL {
  const url = new URL(
    `${base.replace(/\/+$/, "")}/${segments.map(encodeURIComponent).join("/")}`,
  );
  url.search = search;
  return url;
}

/** The request headers portal-service reads: an object's range, a stream's resumption. */
export const FORWARDED_REQUEST_HEADERS = [
  "accept",
  "range",
  "last-event-id",
  "if-none-match",
  "if-modified-since",
] as const;

/** The response headers a page needs: a download's name and range, a stream's type. */
export const FORWARDED_RESPONSE_HEADERS = [
  "content-type",
  "content-length",
  "content-range",
  "accept-ranges",
  "content-disposition",
  "etag",
  "last-modified",
] as const;

/** Whether this request may use portal-service: the admin gate. */
export async function mayUsePortal(): Promise<boolean> {
  const [session, headerList] = await Promise.all([auth(), headers()]);
  return canAccessAdminSide({
    roles: session?.user?.roles,
    host: headerList.get("host"),
  });
}
