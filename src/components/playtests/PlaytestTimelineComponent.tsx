"use client";

import {
  ButtonComponent,
  LoadingIndicatorComponent,
} from "@rodrigo-barraza/components-library";
import { ArrowLeft, ListOrdered } from "lucide-react";
import { Panel } from "../AnalyticsPrimitives";
import useAsyncData from "../analytics/useAsyncData";
import {
  formatDurationMs,
  formatTimestamp,
  readableErrorMessage,
} from "../analytics/analyticsFormat";
import PlaytestsApi from "./playtestsApi";
import { buildOf, farmName, lineOf, offsetOf } from "./playtestFormat";
import styles from "../Playtests.module.css";
import type { PlaytestFarmRow } from "@/types/playtests";

/**
 * One tester's session, record by record: what they pressed, did and were
 * told, from the game's first frame to its close.
 */
export default function PlaytestTimelineComponent({
  sessionId,
  farmsById,
  onBack,
}: {
  sessionId: string;
  farmsById: Map<string, PlaytestFarmRow>;
  onBack: () => void;
}) {
  const detail = useAsyncData(`session|${sessionId}`, (signal) =>
    PlaytestsApi.session(sessionId, signal),
  );
  const session = detail.data?.session;
  const events = detail.data?.events ?? [];
  const first = events[0]?.t;
  const facts = session?.facts ?? null;

  return (
    <div className={styles["timeline"]}>
      <div>
        <ButtonComponent
          variant="outlined"
          size="small"
          icon={ArrowLeft}
          onClick={onBack}
        >
          Back to the playtests
        </ButtonComponent>
      </div>
      {detail.loading && !detail.data ? (
        <LoadingIndicatorComponent size="small" label="Loading the session…" />
      ) : detail.error ? (
        <span className={styles["panel-note"]} role="alert">
          {readableErrorMessage(detail.error) ?? "The session did not load."}
        </span>
      ) : (
        session && (
          <Panel
            icon={ListOrdered}
            title={`${session.account?.name ?? session.account?.id ?? `install ${session.install.slice(0, 8)}`} — ${formatTimestamp(session.firstSeen)}`}
            meta={`${formatDurationMs(session.durationMs)} · ${session.events} records`}
          >
            <p className={styles["timeline-facts"]}>
              Build {buildOf(session.build)}
              {facts?.os ? ` · ${String(facts.os)}` : ""}
              {facts?.threads ? ` · ${String(facts.threads)} threads` : ""}
              {session.farms.length > 0
                ? ` · on ${session.farms
                    .map((id) => {
                      const farm = farmsById.get(id);
                      return farm ? farmName(farm) : id;
                    })
                    .join(", ")}`
                : ""}
              {session.crashedAt ? " · crashed" : ""}
            </p>
            <ol className={styles["timeline-lines"]}>
              {events.map((record) => {
                const line = lineOf(record);
                return (
                  <li
                    key={record._id}
                    className={`${styles["timeline-line"]} ${styles[`tone-${line.tone}`] ?? ""}`}
                  >
                    <span className={styles["timeline-offset"]}>
                      {first ? offsetOf(record.t, first) : ""}
                    </span>
                    <span className={styles["timeline-text"]}>{line.text}</span>
                  </li>
                );
              })}
            </ol>
            {detail.data?.truncated && (
              <p className={styles["panel-note"]}>
                More records than the service sends at once: the rest are not
                shown.
              </p>
            )}
          </Panel>
        )
      )}
    </div>
  );
}
