import "server-only";
import { createHash } from "node:crypto";
import type { MeetingCommitment } from "./meeting-documents";

export function meetingCommitmentKey(item: MeetingCommitment) {
  return createHash("sha256").update(JSON.stringify([
    item.parte,
    item.acuerdo.trim().replace(/\s+/g, " ").toLowerCase(),
  ])).digest("hex");
}
