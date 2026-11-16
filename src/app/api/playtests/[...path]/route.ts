/**
 * /api/playtests/* — Paper Tiles' playtest records, for the admin alone.
 * Reads sessions-service's GET /stats/game/<path> with the stats secret,
 * which never leaves this server (src/lib/playtestsUpstream.ts says why).
 */

import { AUTH_HEADERS } from "@rodrigo-barraza/utilities-library/taxonomy";
import {
  isPlaytestPath,
  mayReadPlaytests,
  upstreamUrl,
} from "@/lib/playtestsUpstream";

export const dynamic = "force-dynamic";

/** How long sessions-service has to answer. */
const UPSTREAM_TIMEOUT_MS = 20_000;

const refusal = (status: number, error: string) =>
  Response.json(
    { success: false, error },
    { status, headers: { "cache-control": "private, no-store" } },
  );

export async function GET(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  if (!(await mayReadPlaytests())) return refusal(403, "Admins only");

  const path = (await params).path.join("/");
  if (!isPlaytestPath(path)) return refusal(404, "No such playtest record");

  const base =
    process.env.SESSIONS_SERVICE_URL ?? process.env.SESSIONS_SERVICE_PUBLIC_URL;
  const secret = process.env.SESSIONS_STATS_API_SECRET;
  if (!base || !secret)
    return refusal(503, "The playtest records' service is not configured");

  let upstream: Response;
  try {
    upstream = await fetch(
      upstreamUrl(base, path, new URL(request.url).searchParams),
      {
        headers: { [AUTH_HEADERS.apiSecret]: secret },
        cache: "no-store",
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      },
    );
  } catch {
    return refusal(502, "The playtest records' service did not answer");
  }
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      "content-type":
        upstream.headers.get("content-type") ?? "application/json",
      "cache-control": "private, no-store",
    },
  });
}
