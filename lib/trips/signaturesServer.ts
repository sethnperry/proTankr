// lib/trips/signaturesServer.ts
// Drivers' saved signatures, read with the service client (the table is private to each driver). Server only.

import type { SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";

export async function savedSignatures(admin: SupabaseClient, userIds: string[]): Promise<Record<string, string>> {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return {};
  const { data } = await admin.from("driver_signatures").select("user_id, signature_svg").in("user_id", ids);
  const out: Record<string, string> = {};
  for (const r of (data ?? []) as { user_id: string; signature_svg: string | null }[]) if (r.signature_svg) out[r.user_id] = r.signature_svg;
  return out;
}

/** Every driver who signed on this trip: loading drivers (events) and delivering drivers. */
export async function tripSignerIds(admin: SupabaseClient, tripId: string): Promise<string[]> {
  const [{ data: ev }, { data: dl }] = await Promise.all([
    admin.from("trip_events").select("actor_id").eq("trip_id", tripId).eq("event_type", "signature_accepted"),
    admin.from("trip_deliveries").select("delivering_driver_id, driver_signed_at").eq("trip_id", tripId),
  ]);
  return [
    ...((ev ?? []) as { actor_id: string | null }[]).map((e) => e.actor_id ?? ""),
    ...((dl ?? []) as { delivering_driver_id: string | null; driver_signed_at: string | null }[]).filter((d) => d.driver_signed_at).map((d) => d.delivering_driver_id ?? ""),
  ].filter(Boolean);
}

const SIG_W = 300, SIG_H = 100;
/** A signature path as a PNG (base64) on white, for an email, where inline SVG is not shown. */
export async function signaturePng(path: string): Promise<string> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIG_W * 2}" height="${SIG_H * 2}" viewBox="0 0 ${SIG_W} ${SIG_H}"><rect width="100%" height="100%" fill="#fff"/><path d="${path.replace(/"/g, "")}" fill="none" stroke="#111" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  return (await sharp(Buffer.from(svg)).png().toBuffer()).toString("base64");
}
