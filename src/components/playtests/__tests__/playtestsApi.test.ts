import { afterEach, describe, expect, it, vi } from "vitest";
import PlaytestsApi from "../playtestsApi";

/** 450 farms, as sessions-service holds them: by id. */
const IDS = Array.from(
  { length: 450 },
  (_, index) => `ranch-${String(1_790_000_000 + index * 7)}`,
).sort();

const farmOf = (farmId: string) => ({ farmId, sessions: [], installs: [] });

describe("PlaytestsApi.allFarms", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("walks every farm by id after the last one a page showed: each once, none left out", async () => {
    const asked: URLSearchParams[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string) => {
        const query = new URL(input, "https://portal.rod.dev").searchParams;
        asked.push(query);
        const after = query.get("after");
        const limit = Number(query.get("limit"));
        const rest = IDS.filter((id) => after === null || id > after);
        return Response.json({
          success: true,
          data: {
            farms: rest.slice(0, limit).map(farmOf),
            total: IDS.length,
            limit,
            offset: 0,
          },
        });
      }),
    );
    const farms = await PlaytestsApi.allFarms(new AbortController().signal);
    expect(farms.map((farm) => farm.farmId)).toEqual(IDS);
    expect(asked.map((query) => query.get("order"))).toEqual([
      "farm",
      "farm",
      "farm",
    ]);
    expect(asked[0].get("after")).toBeNull();
    expect(asked[1].get("after")).toBe(IDS[199]);
    expect(asked[2].get("after")).toBe(IDS[399]);
  });

  it("says so, rather than counting a part as the whole, when the service does not move the cursor", async () => {
    // A service from before the walk by id sends its first page again.
    const fetch = vi.fn(async () =>
      Response.json({
        success: true,
        data: {
          farms: IDS.slice(0, 200).map(farmOf),
          total: IDS.length,
          limit: 200,
          offset: 0,
        },
      }),
    );
    vi.stubGlobal("fetch", fetch);
    await expect(
      PlaytestsApi.allFarms(new AbortController().signal),
    ).rejects.toThrow("Only 200 of 450 farms could be read");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("reads every farm from an older service that holds exactly a page of them", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          success: true,
          data: {
            farms: IDS.slice(0, 200).map(farmOf),
            total: 200,
            limit: 200,
            offset: 0,
          },
        }),
      ),
    );
    expect(
      await PlaytestsApi.allFarms(new AbortController().signal),
    ).toHaveLength(200);
  });

  it("reads every farm from an older service that holds no more than a page", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          success: true,
          data: {
            farms: IDS.slice(0, 3).map(farmOf),
            total: 3,
            limit: 200,
            offset: 0,
          },
        }),
      ),
    );
    expect(
      await PlaytestsApi.allFarms(new AbortController().signal),
    ).toHaveLength(3);
  });
});
