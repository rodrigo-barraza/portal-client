// ============================================================
// Playtests — admin route gate
// ============================================================
// Paper Tiles' tester builds record every action with the
// tester's Steam account, so the whole /playtests subtree is
// gated to the "admin" role (or private-network hosts, matching
// the middleware's LAN bypass), as /web-analytics is. The data
// itself is gated again, per request, by /api/playtests/*.
// ============================================================

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AUTH_ENABLED, auth } from "@/auth";
import { canAccessAdminSide } from "@/utils/adminAccess";

export default async function PlaytestsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [session, headerList] = await Promise.all([auth(), headers()]);

  const allowed = canAccessAdminSide({
    roles: session?.user?.roles,
    host: headerList.get("host"),
  });

  if (!allowed) {
    // Signed out on a public host → send to sign-in and return here.
    // Signed in without the admin role (or auth disabled) → home.
    if (AUTH_ENABLED && !session?.user) {
      redirect(
        `/api/auth/signin?callbackUrl=${encodeURIComponent("/playtests")}`,
      );
    }
    redirect("/");
  }

  return <>{children}</>;
}
