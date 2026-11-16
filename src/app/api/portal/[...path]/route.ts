/**
 * /api/portal/* — portal-service, for the admin alone. Forwards the page's
 * request (its method, path and query, no body: portal-service reads none)
 * with the API secret, which never leaves this server, and streams the answer
 * back: JSON, a server-sent event stream (logs, buckets) or a file (an
 * object's download, a site's preview). src/lib/portalUpstream.ts says why.
 */

import { AUTH_HEADERS } from "@rodrigo-barraza/utilities-library/taxonomy";
import {
  FORWARDED_REQUEST_HEADERS,
  FORWARDED_RESPONSE_HEADERS,
  isPortalPath,
  mayUsePortal,
  upstreamUrl,
} from "@/lib/portalUpstream";

export const dynamic = "force-dynamic";

/** How long portal-service has to start answering; a stream then runs as long as the page keeps it. */
const HEADERS_TIMEOUT_MS = 30_000;

const refusal = (status: number, error: string) =>
  Response.json(
    { error },
    { status, headers: { "cache-control": "private, no-store" } },
  );

async function forward(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  if (!(await mayUsePortal())) return refusal(403, "Admins only");

  const segments = (await params).path;
  if (!isPortalPath(segments)) return refusal(404, "No such portal route");

  const base =
    process.env.PORTAL_SERVICE_URL ?? process.env.PORTAL_SERVICE_PUBLIC_URL;
  const secret = process.env.PORTAL_SERVICE_API_SECRET;
  if (!base || !secret)
    return refusal(503, "portal-service is not configured here");

  const sent = new Headers({ [AUTH_HEADERS.apiSecret]: secret });
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) sent.set(name, value);
  }

  // The page leaving (a closed stream, a navigation) ends the upstream call.
  const upstreamCall = new AbortController();
  const leave = () => upstreamCall.abort();
  request.signal.addEventListener("abort", leave, { once: true });
  const timer = setTimeout(leave, HEADERS_TIMEOUT_MS);
  let upstream: Response;
  try {
    upstream = await fetch(
      upstreamUrl(base, segments, new URL(request.url).search),
      {
        method: request.method,
        headers: sent,
        cache: "no-store",
        signal: upstreamCall.signal,
      },
    );
  } catch {
    request.signal.removeEventListener("abort", leave);
    return refusal(502, "portal-service did not answer");
  } finally {
    clearTimeout(timer);
  }

  const back = new Headers({
    "cache-control": "private, no-store",
    // A stored file (an object's download, a site's preview) opens on this
    // origin, where the admin's session lives: nothing in it may run here.
    // A fetch, a stream or an <img> never reads these.
    "content-security-policy": "sandbox",
    "x-content-type-options": "nosniff",
  });
  // fetch has decoded an encoded body, so the encoded length is not the
  // length of what is sent on.
  const decoded = upstream.headers.has("content-encoding");
  for (const name of FORWARDED_RESPONSE_HEADERS) {
    if (decoded && name === "content-length") continue;
    const value = upstream.headers.get(name);
    if (value) back.set(name, value);
  }
  if (back.get("content-type")?.startsWith("text/event-stream"))
    back.set("x-accel-buffering", "no");
  return new Response(upstream.body, {
    status: upstream.status,
    headers: back,
  });
}

export {
  forward as GET,
  forward as POST,
  forward as PUT,
  forward as PATCH,
  forward as DELETE,
};
