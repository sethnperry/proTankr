"use client";
// app/planner/components/squawk/useSquawkTool.tsx
//
// Squawk for dashboards that have no trip: the Dispatch and Company dashboards. Gives the tool tile (with the unread
// count) and the sheet to render. Channels that need a trip (to rack, to drop) stay closed here; the rest work the same
// as on the Driver Dashboard. ProTankr admins get the support inbox from the Seth channel.

import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { useDashIdentity } from "@/lib/ui/driver/useDashIdentity";
import { useTerminalsCatalog } from "@/lib/queries/useTerminalsCatalog";
import { playChirp, useMyArea, useSquawkAlerts } from "@/lib/squawk/useSquawk";
import { topUnread, totalUnread, type SquawkCtx } from "@/lib/squawk/squawk";
import type { ToolItem } from "@/app/planner/home/DashboardChrome";
import SuperSquawkModal from "@/app/superadmin/SuperSquawkModal";
import { SquawkSheet } from "./SquawkSheet";
import { useOpenSquawkListener } from "./SquawkBanner";

export function useSquawkTool(): { item: ToolItem; node: React.ReactNode } {
  const id = useDashIdentity();
  const userId = id.userId || null;
  const myArea = useMyArea(userId);
  const unread = useSquawkAlerts(userId, playChirp);
  const { data: terminals } = useTerminalsCatalog();
  const [open, setOpen] = useState(false);
  const [inbox, setInbox] = useState(false);
  const [type, setType] = useState<any>(null);
  const [held, setHeld] = useState<{ truck: string | null; trailer: string | null }>({ truck: null, trailer: null });
  const [city, setCity] = useState<{ city: string; state: string } | null>(null);
  const cityKey = userId ? `proTankr:u:${userId}:squawkCity` : null;
  useEffect(() => {
    try { const raw = cityKey ? localStorage.getItem(cityKey) : null; if (raw) setCity(JSON.parse(raw)); } catch { /* storage blocked */ }
  }, [cityKey]);
  useEffect(() => {
    if (!userId) return;
    void supabase.from("user_settings").select("current_truck_id, current_trailer_id").eq("user_id", userId).maybeSingle()
      .then((r) => { const d = r.data as any; setHeld({ truck: d?.current_truck_id ?? null, trailer: d?.current_trailer_id ?? null }); });
  }, [userId]);
  const ctx: SquawkCtx = useMemo(() => ({
    userId, isSuperAdmin: id.isSuperAdmin, companyId: id.companyId || null, city: city?.city ?? null, state: city?.state ?? null,
    region: myArea.region, localArea: myArea.localArea, truckId: held.truck, trailerId: held.trailer, toRackTerminalId: null, toDropSiteKey: null,
  }), [userId, id.isSuperAdmin, id.companyId, city, myArea.region, myArea.localArea, held]);
  const cities = useMemo(() => [...new Set(terminals.filter((t) => t.city && (t as any).state).map((t) => `${t.city}|${(t as any).state}`))].sort().map((v) => ({ value: v, label: v.replace("|", ", ") })), [terminals]);
  const top = topUnread(unread), n = totalUnread(unread);
  useOpenSquawkListener((t) => { if (t === "support" && id.isSuperAdmin) { setInbox(true); return; } setType(t); setOpen(true); });
  const item: ToolItem = {
    icon: "radio", label: "Squawk", sub: n ? `${n} new` : null, subColor: n ? "#60a5fa" : undefined,
    onClick: () => { if (top?.type === "support" && id.isSuperAdmin) { setInbox(true); return; } setType(top?.type ?? null); setOpen(true); },
  };
  const node = (
    <>
      <SquawkSheet open={open} onClose={() => setOpen(false)} userId={userId} ctx={ctx} initialType={type} cityOptions={cities}
        onCity={(v) => { const [c, s] = v.split("|"); const x = { city: c, state: s }; setCity(x); try { if (cityKey) localStorage.setItem(cityKey, JSON.stringify(x)); } catch { /* storage blocked */ } }}
        onSupportInbox={() => setInbox(true)} />
      {id.isSuperAdmin && <SuperSquawkModal open={inbox} onClose={() => setInbox(false)} adminId={userId ?? ""} />}
    </>
  );
  return { item, node };
}
