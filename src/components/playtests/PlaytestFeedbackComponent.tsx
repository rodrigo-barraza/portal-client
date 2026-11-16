"use client";

import { useState } from "react";
import {
  ButtonComponent,
  LoadingIndicatorComponent,
} from "@rodrigo-barraza/components-library";
import { MessageSquareWarning } from "lucide-react";
import { Panel } from "../AnalyticsPrimitives";
import useAsyncData from "../analytics/useAsyncData";
import {
  formatTimestamp,
  readableErrorMessage,
} from "../analytics/analyticsFormat";
import PlaytestsApi, { shotUrl } from "./playtestsApi";
import { farmName } from "./playtestFormat";
import styles from "../Playtests.module.css";
import type {
  PlaytestFarmRow,
  PlaytestFeedbackPage,
  PlaytestFeedbackRow,
  PlaytestFields,
} from "@/types/playtests";

const fields = (value: unknown): PlaytestFields =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as PlaytestFields)
    : {};

/** Where and when a report was written, as its facts say. */
function placeOf(
  report: PlaytestFeedbackRow,
  farmsById: Map<string, PlaytestFarmRow>,
): string {
  const facts = fields(report.facts);
  const farm = fields(facts.farm);
  const place = fields(facts.place);
  const when = fields(facts.when);
  const farmId = typeof farm.id === "string" ? farm.id : null;
  const known = farmId ? farmsById.get(farmId) : undefined;
  const parts = [
    known ? farmName(known) : (farm.name as string | undefined),
    place.space !== undefined
      ? `${String(place.space)}${place.tile !== undefined ? ` ${JSON.stringify(place.tile)}` : ""}${place.seat ? ` ${String(place.seat)}` : ""}`
      : typeof facts.stage === "string"
        ? `on ${facts.stage}`
        : undefined,
    when.day !== undefined
      ? `day ${String(when.day)} ${String(when.season ?? "")} ${String(when.clock ?? "")}`.trim()
      : undefined,
  ];
  return parts.filter(Boolean).join(" · ");
}

/** The testers' Submit Feedback reports, newest first, with their screenshots. */
export default function PlaytestFeedbackComponent({
  farmsById,
  onOpenSession,
}: {
  farmsById: Map<string, PlaytestFarmRow>;
  onOpenSession: (sessionId: string) => void;
}) {
  const first = useAsyncData("feedback|first", (signal) =>
    PlaytestsApi.feedback(undefined, signal),
  );
  // The older pages read so far, each `before` the last report above it. A
  // page joins them only once it has loaded, so a failed read keeps every
  // page and "Older reports" tries the same cursor again.
  const [older, setOlder] = useState<PlaytestFeedbackPage[]>([]);
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState<Error | null>(null);

  const pages = [first.data, ...older].filter(
    (page): page is PlaytestFeedbackPage => page !== null && page !== undefined,
  );
  const reports = pages.flatMap((page) => page.reports);
  const more = pages.at(-1)?.more ?? false;

  const readOlder = async () => {
    const last = reports.at(-1);
    if (!last || reading) return;
    setReading(true);
    setReadError(null);
    try {
      const page = await PlaytestsApi.feedback(
        Date.parse(last.t),
        AbortSignal.timeout(60_000),
      );
      setOlder((pagesBefore) => [...pagesBefore, page]);
    } catch (error) {
      setReadError(error instanceof Error ? error : new Error(String(error)));
    } finally {
      setReading(false);
    }
  };

  return (
    <Panel
      icon={MessageSquareWarning}
      title="Feedback"
      meta={
        reports.length > 0 ? `${reports.length}${more ? "+" : ""}` : undefined
      }
    >
      {first.loading && !first.data ? (
        <LoadingIndicatorComponent size="small" label="Loading the feedback…" />
      ) : first.error ? (
        <span className={styles["panel-note"]} role="alert">
          {readableErrorMessage(first.error) ?? "The feedback did not load."}
        </span>
      ) : reports.length === 0 ? (
        <span className={styles["panel-note"]}>No report sent yet.</span>
      ) : (
        <ul className={styles["feedback-list"]}>
          {reports.map((report) => (
            <li key={report.id} className={styles["feedback-item"]}>
              <div className={styles["feedback-head"]}>
                <span className={styles["cell-primary"]}>
                  {formatTimestamp(report.t)}
                </span>
                <span className={styles["cell-secondary"]}>
                  {placeOf(report, farmsById) || "—"}
                  {report.country ? ` · ${report.country}` : ""}
                </span>
                {report.session && (
                  <button
                    type="button"
                    className={styles["open-button"]}
                    onClick={() => onOpenSession(report.session as string)}
                  >
                    Open its session
                  </button>
                )}
              </div>
              <p className={styles["feedback-text"]}>
                {report.text || "(no words)"}
              </p>
              {report.shot && (
                <a
                  href={shotUrl(report.id)}
                  target="_blank"
                  rel="noreferrer"
                  className={styles["feedback-shot"]}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- a private, gated image, never optimized */}
                  <img
                    src={shotUrl(report.id)}
                    alt={`The screenshot sent with the report of ${formatTimestamp(report.t)}`}
                    width={report.shot.width}
                    height={report.shot.height}
                    loading="lazy"
                  />
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
      {readError && (
        <span className={styles["panel-note"]} role="alert">
          {readableErrorMessage(readError) ?? "The older reports did not load."}
        </span>
      )}
      {more && (
        <ButtonComponent
          variant="outlined"
          size="small"
          loading={reading}
          onClick={readOlder}
        >
          {readError ? "Try again" : "Older reports"}
        </ButtonComponent>
      )}
    </Panel>
  );
}
