"use client";

import { useMemo, useState } from "react";
import {
  LoadingIndicatorComponent,
  PageHeaderComponent,
  PaginationComponent,
  SegmentedControlComponent,
  TableComponent,
} from "@rodrigo-barraza/components-library";
import { timeAgo } from "@rodrigo-barraza/utilities-library";
import {
  Ban,
  Gamepad2,
  Grid3x3,
  Leaf,
  Map as MapIcon,
  MousePointerClick,
  Ruler,
  Skull,
  Sprout,
  Tractor,
  Users,
} from "lucide-react";
import {
  BarListPanel,
  Panel,
  StatCard,
  type BarListItem,
} from "./AnalyticsPrimitives";
import useAsyncData from "./analytics/useAsyncData";
import {
  formatDurationMs,
  formatTimestamp,
  readableErrorMessage,
} from "./analytics/analyticsFormat";
import PlaytestsApi from "./playtests/playtestsApi";
import {
  FUNNEL_STAGES,
  buildOf,
  farmKind,
  farmName,
  farmerName,
  isKeptElsewhere,
  kindsOf,
  playedMinutes,
  playsOf,
  type KindCount,
  type KindDimension,
} from "./playtests/playtestFormat";
import PlaytestTimelineComponent from "./playtests/PlaytestTimelineComponent";
import PlaytestFeedbackComponent from "./playtests/PlaytestFeedbackComponent";
import webStyles from "./WebAnalytics.module.css";
import styles from "./Playtests.module.css";
import type { PlaytestFarmRow, PlaytestSessionRow } from "@/types/playtests";

const PERIODS = [
  { value: "7d", label: "7d" },
  { value: "30d", label: "30d" },
  { value: "90d", label: "90d" },
  { value: "all", label: "All" },
];

const SESSIONS_PAGE = 25;

/**
 * The page's root: `rr-block` is rrweb's do-not-record class, so not even the
 * frame a client-side navigation paints before the tracker stops (it is not
 * mounted on /playtests, SessionTrackerComponent's UNTRACKED_PATHS) can put a
 * tester's records in a replay.
 */
const ROOT_CLASS = `rr-block ${webStyles["dashboard"]}`;

const COLORS = {
  sessions: "#6366f1",
  testers: "#0ea5e9",
  farms: "#10b981",
  crashes: "#ef4444",
  actions: "#f59e0b",
};

/** The browser's time zone, which the per-day counts are cut in. */
const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

const DIMENSIONS: {
  key: KindDimension;
  title: string;
  icon: typeof Grid3x3;
}[] = [
  { key: "tiles", title: "Farms by tiles", icon: Grid3x3 },
  { key: "size", title: "Farms by size", icon: Ruler },
  { key: "play", title: "Solo, co-op or versus", icon: Users },
  { key: "biome", title: "Farms by biome", icon: Leaf },
];

const hours = (minutes: number) =>
  minutes >= 60
    ? `${(minutes / 60).toFixed(1)} h`
    : `${Math.round(minutes)} min`;

function kindBars(counts: KindCount[]): BarListItem[] {
  return counts.map((count) => ({
    key: count.value,
    label: count.value,
    value: count.farms,
    note: `${count.started} started · ${count.plays} plays · ${hours(count.minutes)}`,
  }));
}

const accountName = (row: {
  account: { name?: string; id?: string } | null;
  install: string;
}) =>
  row.account?.name ?? row.account?.id ?? `install ${row.install.slice(0, 8)}`;

function endOf(row: PlaytestSessionRow): string {
  if (row.crashedAt) return "crashed";
  if (typeof row.endReason === "string") return row.endReason;
  return "still open, or cut off";
}

function farmColumns() {
  return [
    {
      key: "farm",
      label: "Farm",
      sortable: false,
      render: (farm: PlaytestFarmRow) => (
        <span className={styles["cell-stack"]}>
          <span className={styles["cell-primary"]}>{farmName(farm)}</span>
          <span className={styles["cell-secondary"]}>
            {isKeptElsewhere(farm)
              ? "only a guest's view recorded"
              : `founded ${formatTimestamp(String(farm.row?.created_at ?? farm.firstSeen))}`}
          </span>
        </span>
      ),
    },
    {
      key: "kind",
      label: "Kind",
      sortable: false,
      render: (farm: PlaytestFarmRow) => {
        const kind = farmKind(farm.row);
        return (
          <span className={styles["cell-stack"]}>
            <span className={styles["cell-primary"]}>
              {kind.tiles ?? "?"} · {kind.size ?? "?"}
            </span>
            <span className={styles["cell-secondary"]}>
              {kind.play ?? "unknown"} · biome {kind.biome ?? "?"}
            </span>
          </span>
        );
      },
    },
    {
      key: "founder",
      label: "Farmer and pet",
      sortable: false,
      render: (farm: PlaytestFarmRow) =>
        isKeptElsewhere(farm) ? (
          <span className={styles["cell-secondary"]}>—</span>
        ) : (
          <span className={styles["cell-stack"]}>
            <span className={styles["cell-primary"]}>
              {farmerName(farm.row) || "?"}
            </span>
            <span className={styles["cell-secondary"]}>
              {String(farm.row?.rancher ?? "?")} · pet{" "}
              {String(farm.row?.pet ?? "?")}
              {farm.row?.pet_name ? ` ${String(farm.row.pet_name)}` : ""}
            </span>
          </span>
        ),
    },
    {
      key: "testers",
      label: "Testers",
      sortable: false,
      render: (farm: PlaytestFarmRow) => farm.installs.length,
    },
    {
      key: "plays",
      label: "Plays",
      sortable: false,
      render: (farm: PlaytestFarmRow) => playsOf(farm),
    },
    {
      key: "played",
      label: "Played",
      sortable: false,
      render: (farm: PlaytestFarmRow) => (
        <span className={styles["cell-stack"]}>
          <span className={styles["cell-primary"]}>
            {hours(playedMinutes(farm))}
          </span>
          <span className={styles["cell-secondary"]}>
            {farm.stats?.day !== undefined
              ? `day ${String(farm.stats.day)} ${String(farm.stats.season ?? "")}`
              : ""}
          </span>
        </span>
      ),
    },
    {
      key: "lastSeen",
      label: "Last played",
      sortable: false,
      render: (farm: PlaytestFarmRow) =>
        farm.lastPlayed ? timeAgo(farm.lastPlayed) : "never entered",
    },
  ];
}

function sessionColumns(
  farmsById: Map<string, PlaytestFarmRow>,
  open: (sessionId: string) => void,
) {
  return [
    {
      key: "started",
      label: "Started",
      sortable: false,
      render: (row: PlaytestSessionRow) => (
        <button
          type="button"
          className={styles["open-button"]}
          aria-label={`Open the session started ${formatTimestamp(row.firstSeen)}`}
          onClick={(event) => {
            event.stopPropagation();
            open(row.sessionId);
          }}
        >
          {formatTimestamp(row.firstSeen)}
        </button>
      ),
    },
    {
      key: "tester",
      label: "Tester",
      sortable: false,
      render: (row: PlaytestSessionRow) => accountName(row),
    },
    {
      key: "length",
      label: "Length",
      sortable: false,
      render: (row: PlaytestSessionRow) => formatDurationMs(row.durationMs),
    },
    {
      key: "farms",
      label: "Farms",
      sortable: false,
      render: (row: PlaytestSessionRow) =>
        row.farms.length === 0
          ? "—"
          : row.farms
              .map((id) => {
                const farm = farmsById.get(id);
                return farm ? farmName(farm) : id;
              })
              .join(", "),
    },
    {
      key: "records",
      label: "Records",
      sortable: false,
      render: (row: PlaytestSessionRow) => row.events,
    },
    {
      key: "end",
      label: "Ended",
      sortable: false,
      render: (row: PlaytestSessionRow) => (
        <span className={row.crashedAt ? styles["crashed"] : undefined}>
          {endOf(row)}
        </span>
      ),
    },
    {
      key: "build",
      label: "Build",
      sortable: false,
      render: (row: PlaytestSessionRow) => buildOf(row.build),
    },
  ];
}

/**
 * PlaytestsComponent — the /playtests page: what Paper Tiles' tester builds
 * recorded. Admin only, at the page (`playtests/layout.tsx`) and at every
 * read (`/api/playtests/*`).
 */
export default function PlaytestsComponent() {
  const [period, setPeriod] = useState("30d");
  const [sessionsOffset, setSessionsOffset] = useState(0);
  const [openSession, setOpenSession] = useState<string | null>(null);

  const summary = useAsyncData(`summary|${period}`, (signal) =>
    PlaytestsApi.summary(period, TIME_ZONE, signal),
  );
  const farms = useAsyncData("farms", (signal) =>
    PlaytestsApi.allFarms(signal),
  );
  const sessions = useAsyncData(
    `sessions|${period}|${sessionsOffset}`,
    (signal) =>
      PlaytestsApi.sessions(
        period,
        TIME_ZONE,
        sessionsOffset,
        SESSIONS_PAGE,
        signal,
      ),
    { keepPreviousData: true },
  );

  const allFarms = farms.data;
  const kinds = useMemo(
    () => (allFarms ? kindsOf(allFarms) : null),
    [allFarms],
  );
  const farmsById = useMemo(
    () => new Map((allFarms ?? []).map((farm) => [farm.farmId, farm])),
    [allFarms],
  );

  const changePeriod = (next: string) => {
    setPeriod(next);
    setSessionsOffset(0);
  };

  const header = (
    <PageHeaderComponent
      sticky={false}
      title="Playtests"
      subtitle="What Paper Tiles' tester builds recorded — the full game records nothing"
    >
      <div className={webStyles["header-controls"]}>
        <SegmentedControlComponent
          segments={PERIODS}
          value={period}
          onChange={changePeriod}
          compact
        />
      </div>
    </PageHeaderComponent>
  );

  if (openSession) {
    return (
      <div className={`playtests-component ${ROOT_CLASS}`}>
        {header}
        <PlaytestTimelineComponent
          key={openSession}
          sessionId={openSession}
          farmsById={farmsById}
          onBack={() => setOpenSession(null)}
        />
      </div>
    );
  }

  const error = summary.error ?? farms.error;
  const stats = summary.data;
  const funnelTop =
    stats?.funnel.find((step) => step.stage === FUNNEL_STAGES[0])?.sessions ??
    0;

  return (
    <div className={`playtests-component ${ROOT_CLASS}`}>
      {header}

      {error && (
        <div
          className={`${webStyles["empty-state"]} ${webStyles["empty-state-compact"]}`}
          role="alert"
        >
          <Gamepad2
            size={28}
            strokeWidth={1.5}
            className={webStyles["empty-icon"]}
          />
          <span className={webStyles["empty-title"]}>
            The playtest records did not load
          </span>
          <span className={webStyles["empty-detail"]}>
            {readableErrorMessage(error) ?? "sessions-service did not answer."}
          </span>
        </div>
      )}

      {summary.loading && !stats ? (
        <LoadingIndicatorComponent
          size="small"
          label="Loading the playtests…"
          className="is-loading-centered-state"
        />
      ) : (
        stats && (
          <div className={webStyles["summary-grid"]}>
            <StatCard
              icon={Gamepad2}
              label="Sessions"
              value={stats.sessions}
              sub={period === "all" ? "all time" : `last ${period}`}
              color={COLORS.sessions}
              delay={0}
            />
            <StatCard
              icon={Users}
              label="Testers"
              value={stats.accounts}
              sub={`${stats.installs} computers`}
              color={COLORS.testers}
              delay={50}
            />
            <StatCard
              icon={Tractor}
              label="Farms"
              value={allFarms?.length ?? "…"}
              sub="all time"
              color={COLORS.farms}
              delay={100}
            />
            <StatCard
              icon={Skull}
              label="Crashes"
              value={stats.crashed}
              sub="sessions that crashed"
              color={COLORS.crashes}
              delay={150}
            />
            <StatCard
              icon={MousePointerClick}
              label="Actions"
              value={stats.actions}
              sub={`${stats.events} records`}
              color={COLORS.actions}
              delay={200}
            />
          </div>
        )
      )}

      {kinds && (
        <div className={webStyles["content-grid"]}>
          {DIMENSIONS.map(({ key, title, icon }) => (
            <BarListPanel
              key={key}
              icon={icon}
              title={title}
              meta="farms · started · plays · played"
              bars={kindBars(kinds[key])}
              limit={12}
            />
          ))}
        </div>
      )}

      <Panel
        icon={MapIcon}
        title="Farms"
        meta={allFarms ? `${allFarms.length}` : undefined}
      >
        {farms.loading && !allFarms ? (
          <LoadingIndicatorComponent size="small" label="Loading the farms…" />
        ) : (
          <TableComponent<PlaytestFarmRow>
            columns={farmColumns()}
            data={allFarms ?? []}
            getRowKey={(farm: PlaytestFarmRow) => farm.farmId}
            emptyText="No farm recorded yet."
            mini
            storageKey="playtests-farms"
          />
        )}
      </Panel>

      <Panel
        icon={Gamepad2}
        title="Sessions"
        meta={sessions.data ? `${sessions.data.total}` : undefined}
      >
        {sessions.loading && !sessions.data ? (
          <LoadingIndicatorComponent
            size="small"
            label="Loading the sessions…"
          />
        ) : sessions.error ? (
          <span className={styles["panel-note"]} role="alert">
            {readableErrorMessage(sessions.error) ??
              "The sessions did not load."}
          </span>
        ) : (
          <div aria-busy={sessions.loading || undefined}>
            <TableComponent<PlaytestSessionRow>
              columns={sessionColumns(farmsById, setOpenSession)}
              data={sessions.data?.sessions ?? []}
              getRowKey={(row: PlaytestSessionRow) => row.sessionId}
              onRowClick={(row: PlaytestSessionRow) =>
                setOpenSession(row.sessionId)
              }
              emptyText="No session in this period."
              mini
              storageKey="playtests-sessions"
            />
            {(sessions.data?.total ?? 0) > SESSIONS_PAGE && (
              <PaginationComponent
                page={Math.floor(sessionsOffset / SESSIONS_PAGE) + 1}
                totalPages={Math.ceil(
                  (sessions.data?.total ?? 0) / SESSIONS_PAGE,
                )}
                totalItems={sessions.data?.total ?? 0}
                limit={SESSIONS_PAGE}
                onPageChange={(page) =>
                  setSessionsOffset((page - 1) * SESSIONS_PAGE)
                }
              />
            )}
          </div>
        )}
      </Panel>

      {stats && (
        <div className={webStyles["content-grid"]}>
          <BarListPanel
            icon={Sprout}
            title="From the title into a farm"
            meta="sessions that reached each step"
            bars={FUNNEL_STAGES.map((stage) => {
              const reached =
                stats.funnel.find((step) => step.stage === stage)?.sessions ??
                0;
              return {
                key: stage,
                label: stage,
                value: reached,
                note:
                  funnelTop > 0
                    ? `${Math.round((100 * reached) / funnelTop)}%`
                    : undefined,
              };
            })}
            limit={FUNNEL_STAGES.length}
          />
          <BarListPanel
            icon={Ban}
            title="What the game said no to"
            meta="times · sessions"
            bars={stats.refusals.map((refusal, index) => ({
              key: `${index}`,
              label: String(refusal.words ?? "(no words)"),
              value: refusal.times,
              note: `${refusal.sessions} sessions`,
            }))}
            limit={15}
          />
        </div>
      )}

      <PlaytestFeedbackComponent
        farmsById={farmsById}
        onOpenSession={setOpenSession}
      />
    </div>
  );
}
