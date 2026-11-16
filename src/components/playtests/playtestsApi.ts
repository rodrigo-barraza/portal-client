/**
 * The browser's side of /api/playtests/* (src/lib/playtestsUpstream.ts):
 * same-origin, with the session's cookie, so the admin gate reads it. Every
 * answer is sessions-service's `{ success: true, data }`.
 */

import type {
  PlaytestFarmRow,
  PlaytestFarmsPage,
  PlaytestFeedbackPage,
  PlaytestSessionDetail,
  PlaytestSessionsPage,
  PlaytestSummary,
} from "@/types/playtests";

const BASE = "/api/playtests";

/** The most farms one page of /farms carries (sessions-service's cap). */
const FARMS_PAGE = 200;

async function read<T>(
  path: string,
  query: Record<string, string | number | undefined>,
  signal: AbortSignal,
): Promise<T> {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query))
    if (value !== undefined && value !== "") search.set(key, String(value));
  const response = await fetch(
    `${BASE}/${path}${search.size > 0 ? `?${search}` : ""}`,
    { credentials: "same-origin", cache: "no-store", signal },
  );
  const body = (await response.json().catch(() => null)) as {
    success?: boolean;
    data?: T;
    error?: string;
  } | null;
  if (!response.ok || !body?.success || body.data === undefined)
    throw new Error(
      body?.error ?? `The playtest records answered ${response.status}`,
    );
  return body.data;
}

/** The URL of a report's screenshot, through the gated route. */
export const shotUrl = (reportId: string) =>
  `${BASE}/feedback/${encodeURIComponent(reportId)}/shot`;

const PlaytestsApi = {
  summary: (period: string, tz: string, signal: AbortSignal) =>
    read<PlaytestSummary>("summary", { period, tz }, signal),

  sessions: (
    period: string,
    tz: string,
    offset: number,
    limit: number,
    signal: AbortSignal,
  ) =>
    read<PlaytestSessionsPage>(
      "sessions",
      { period, tz, offset, limit },
      signal,
    ),

  session: (sessionId: string, signal: AbortSignal) =>
    read<PlaytestSessionDetail>(
      `sessions/${encodeURIComponent(sessionId)}`,
      {},
      signal,
    ),

  /** Every farm, a page at a time: farms by type count them all. */
  async allFarms(signal: AbortSignal): Promise<PlaytestFarmRow[]> {
    const farms: PlaytestFarmRow[] = [];
    for (let offset = 0; ; offset += FARMS_PAGE) {
      const page = await read<PlaytestFarmsPage>(
        "farms",
        { offset, limit: FARMS_PAGE },
        signal,
      );
      farms.push(...page.farms);
      if (page.farms.length === 0 || farms.length >= page.total) return farms;
    }
  },

  feedback: (before: number | undefined, signal: AbortSignal) =>
    read<PlaytestFeedbackPage>("feedback", { before, limit: 20 }, signal),
};

export default PlaytestsApi;
