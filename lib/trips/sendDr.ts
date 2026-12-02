"use client";
// lib/trips/sendDr.ts
//
// Asks the server to email the customer copy of one finished delivery's Delivery Receipt. Never throws.

import { supabase } from "@/lib/supabase/client";

export async function sendDeliveryReceipt(tripId: string, deliveryId: string, to: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const token = (await supabase.auth.getSession()).data.session?.access_token;
    if (!token) return { ok: false, error: "Not signed in." };
    const r = await fetch("/api/trips/dr", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ tripId, deliveryId, to }) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? { ok: true } : { ok: false, error: j?.error ?? `Couldn't send (${r.status}).` };
  } catch { return { ok: false, error: "No signal. Try again when you have service." }; }
}
