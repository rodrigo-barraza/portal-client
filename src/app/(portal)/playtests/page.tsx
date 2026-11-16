import type { Metadata } from "next";
import PlaytestsComponent from "@/components/PlaytestsComponent";

export const metadata: Metadata = {
  title: "Playtests — Portal",
  description:
    "What Paper Tiles' tester builds recorded: farms by type, sessions, the road into a farm, refusals, feedback and each session's timeline.",
};

export default function PlaytestsPage() {
  return <PlaytestsComponent />;
}
