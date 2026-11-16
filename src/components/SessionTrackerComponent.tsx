"use client";

import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { SessionTrackerComponent as LibrarySessionTracker } from "@rodrigo-barraza/components-library";
import { useSession } from "next-auth/react";
import { PROJECT_NAME } from "@/config";
import { usePortalSettings } from "@/lib/settings";
import { useAuthEnabled } from "@/providers/AuthProvider";

/**
 * The admin pages whose content is other people's records: visitors'
 * sessions (`/web-analytics`) and testers' playtests (`/playtests`). The
 * tracker is never mounted on them (unmounting it stops a recording that
 * was running), so no replay or heatmap of those records exists to be read
 * back through the session analytics.
 */
export const UNTRACKED_PATHS = ["/web-analytics", "/playtests"] as const;

/** Whether the tracker may record `pathname`. */
export function isTrackedPath(pathname: string | null): boolean {
  return !UNTRACKED_PATHS.some(
    (path) => pathname === path || pathname?.startsWith(`${path}/`),
  );
}

/**
 * Links the signed-in identity to the analytics session. Requires a
 * SessionProvider ancestor (present only when auth is enabled).
 */
function AuthedSessionTracker() {
  const { data: session } = useSession();
  const userId = session?.user?.email || session?.user?.name || null;
  return (
    <LibrarySessionTracker
      projectId={PROJECT_NAME}
      userId={userId}
      replay
      heatmap
    />
  );
}

const subscribeToNothing = () => () => {};

/**
 * False while hydrating, true after. Settings hydrate with their defaults
 * (the server has no localStorage), so without this the tracker mounted —
 * and recorded the page — before a stored "telemetry off" was even read.
 */
function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
}

export default function SessionTrackerComponent() {
  const { telemetryEnabled } = usePortalSettings();
  const authEnabled = useAuthEnabled();
  const hydrated = useHydrated();
  const pathname = usePathname();

  if (!hydrated || !telemetryEnabled || !isTrackedPath(pathname)) return null;
  // With auth disabled there is no SessionProvider in the tree, so
  // useSession() would throw — fall back to anonymous-only tracking.
  if (!authEnabled)
    return <LibrarySessionTracker projectId={PROJECT_NAME} replay heatmap />;
  return <AuthedSessionTracker />;
}
