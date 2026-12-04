import "server-only";
import { randomUUID } from "node:crypto";
import { AccessToken, RoomServiceClient } from "livekit-server-sdk";

export function videoRoomConfig() {
  const url = process.env.ORK_VIDEO_URL;
  const key = process.env.ORK_VIDEO_API_KEY;
  const secret = process.env.ORK_VIDEO_API_SECRET;
  if (!url || !key || !secret || !URL.canParse(url) || new URL(url).protocol !== "wss:") return null;
  return { url, key, secret };
}

export async function videoRoomToken(config: NonNullable<ReturnType<typeof videoRoomConfig>>, id: string, identity: string, name: string) {
  const jwt = new AccessToken(config.key, config.secret, { identity: `${identity}:${randomUUID()}`, name, ttl: "60s" });
  jwt.addGrant({ room: `ork-${id}`, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true });
  return jwt.toJwt();
}

function videoRoomService(config: NonNullable<ReturnType<typeof videoRoomConfig>>) {
  return new RoomServiceClient(config.url.replace(/^wss:/, "https:"), config.key, config.secret);
}

export async function openVideoRoom(id: string) {
  const config = videoRoomConfig();
  if (!config) throw new Error("El servidor de videollamadas no está configurado.");
  await videoRoomService(config).createRoom({ name: `ork-${id}`, emptyTimeout: 86_400, departureTimeout: 86_400 });
}

export async function closeVideoRoom(id: string): Promise<boolean> {
  const config = videoRoomConfig();
  if (!config) return false;
  const service = videoRoomService(config);
  try {
    await service.deleteRoom(`ork-${id}`);
    return true;
  } catch (error) {
    if (typeof error === "object" && error !== null && "status" in error && error.status === 404) return true;
    console.error("No se pudo cerrar la sala de video de O R-K.", id);
    return false;
  }
}
