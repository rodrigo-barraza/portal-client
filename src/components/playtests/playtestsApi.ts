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

  /** A session and its records from the first, or after a page's `next`. */
  session: (
    sessionId: string,
    after: string | undefined,
    signal: AbortSignal,
  ) =>
    read<PlaytestSessionDetail>(
      `sessions/${encodeURIComponent(sessionId)}`,
      { after },
      signal,
    ),

  /**
   * Every farm, a page at a time: farms by type count them all. The walk
   * goes by farm id after the last id a page showed (`order=farm`), which
   * no activity reorders, so no farm is skipped or read twice; a farm stored
   * meanwhile lands after the cursor or waits for the next load.
   */
  async allFarms(signal: AbortSignal): Promise<PlaytestFarmRow[]> {
    const farms = new Map<string, PlaytestFarmRow>();
    let after: string | undefined;
    for (;;) {
      const page = await read<PlaytestFarmsPage>(
        "farms",
        { order: "farm", after, limit: FARMS_PAGE },
        signal,
      );
      for (const farm of page.farms) farms.set(farm.farmId, farm);
      const last = page.farms.at(-1)?.farmId;
      // A short page is the last, and so is any once every farm is read.
      if (page.farms.length < FARMS_PAGE || !last || farms.size >= page.total)
        return [...farms.values()];
      // A full page that did not move the cursor is a service from before
      // the walk by id, which sends its first page again: the farms beyond
      // it cannot be read, and a page that counted only these would say
      // they are all there is. So it says what is wrong instead.
      if (last === after)
        throw new Error(
          `Only ${farms.size} of ${page.total} farms could be read: sessions-service ` +
            "is older than the walk by farm id (`order=farm`). Deploy it to read them all.",
        );
      after = last;
    }
  },

  feedback: (before: number | undefined, signal: AbortSignal) =>
    read<PlaytestFeedbackPage>("feedback", { before, limit: 20 }, signal),
};

export default PlaytestsApi;
