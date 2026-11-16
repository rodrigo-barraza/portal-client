"use client";

import { useState } from "react";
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
import type { PlaytestFarmRow, PlaytestRecord } from "@/types/playtests";

/** The pages read after the first, and where the next one starts. */
interface LaterPages {
  events: PlaytestRecord[];
  /** The cursor of the records after these, or null at the session's end. */
  next: string | null;
}

/**
 * One tester's session, record by record: what they pressed, did and were
 * told, from the game's first frame to its close. sessions-service sends a
 * session's records a page at a time; "Read on" reads the next page after
 * the cursor the last one named, so a long session can be read to its end.
 * (Keyed by the session in the page, so another session starts afresh.)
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
    PlaytestsApi.session(sessionId, undefined, signal),
  );
  const [later, setLater] = useState<LaterPages | null>(null);
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState<Error | null>(null);

  const session = detail.data?.session;
  const events = [...(detail.data?.events ?? []), ...(later?.events ?? [])];
  const first = events[0]?.t;
  const facts = session?.facts ?? null;
  const next = later
    ? later.next
    : detail.data?.truncated
      ? (detail.data.next ?? null)
      : null;
  // A page cut short that names no cursor: a service from before the paging,
  // whose records past its page cannot be read from here. Said, never hidden.
  const cutWithoutCursor = !later && detail.data?.truncated === true && !next;

  const readOn = async () => {
    if (!next || reading) return;
    setReading(true);
    setReadError(null);
    try {
      const page = await PlaytestsApi.session(
        sessionId,
        next,
        AbortSignal.timeout(60_000),
      );
      setLater((before) => ({
        events: [...(before?.events ?? []), ...page.events],
        next: page.truncated ? (page.next ?? null) : null,
      }));
    } catch (error) {
      // The page stays as it was; "Read on" tries the same cursor again.
      setReadError(error instanceof Error ? error : new Error(String(error)));
    } finally {
      setReading(false);
    }
  };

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
            {cutWithoutCursor && (
              <p className={styles["panel-note"]} role="alert">
                {events.length} of {session.events} records shown: this
                sessions-service sends no cursor to read on from. Deploy it to
                read the rest.
              </p>
            )}
            {next && (
              <div className={styles["timeline-more"]}>
                <span className={styles["panel-note"]}>
                  {events.length} of {session.events} records shown.
                </span>
                {readError && (
                  <span className={styles["panel-note"]} role="alert">
                    {readableErrorMessage(readError) ??
                      "The next records did not load."}
                  </span>
                )}
                <ButtonComponent
                  variant="outlined"
                  size="small"
                  loading={reading}
                  onClick={readOn}
                >
                  {readError ? "Try again" : "Read on"}
                </ButtonComponent>
              </div>
            )}
          </Panel>
        )
      )}
    </div>
  );
}
