"use client";
// app/admin/TripSettingsModal.tsx
//
// Company trip settings (docs/trip-workflow-design.md §5, §8): the Begin-time
// offset, the two delay thresholds, what Finish Delivery requires, and the
// loading/delivery delay reason lists.
//
// RLS splits it: settings are admin-only (trip_settings_admin_*), the reason
// lists are staff (admin/lead/dispatch). Reasons are never deleted, only
// hidden, so past trips keep their label.

import { DEFAULT_SOP_DROP, DEFAULT_SOP_TERMINAL } from "@/lib/sites/siteStats";
import React, { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { DEFAULT_TRIP_SETTINGS, deliveryOffset, loadingOffset, type DelayReason, type TripSettings } from "@/lib/trips/useTripData";
import { ARM_DOWN_ISSUE, TERMINAL_ISSUES } from "@/lib/trips/terminalIssues";
import { CarrierCard } from "./CarrierCard";
import { TimeExceptions } from "./TimeExceptions";
import { DelayButtonReasons } from "./DelayButtonReasons";
import { useTimeAverages } from "./useTimeAverages";
import { CustomSelect } from "@/lib/ui/CustomSelect";
import { KINDS_WITH_CATEGORY, KIND_TITLE, SHIFT_CATEGORIES, categoryLabel, type ReasonKind } from "@/lib/reasons/reasons";

const muted = "rgba(255,255,255,0.5)";
const card: React.CSSProperties = { borderRadius: 2, border: "1px solid rgba(255,255,255,0.10)", background: "rgba(255,255,255,0.03)", padding: 14, marginBottom: 14 };
const title: React.CSSProperties = { fontSize: 13, fontWeight: 800, marginBottom: 10, color: "#fff" };
const input: React.CSSProperties = {
  width: 80, padding: "8px 10px", borderRadius: 2, border: "1px solid rgba(255,255,255,0.15)",
  background: "rgba(255,255,255,0.06)", color: "#fff", fontSize: 16, textAlign: "right",
};
const textInput: React.CSSProperties = { ...input, width: "100%", textAlign: "left" };
const btn: React.CSSProperties = {
  padding: "10px 14px", borderRadius: 2, border: "none", background: "#fff", color: "#000", fontWeight: 800, fontSize: 14, cursor: "pointer",
};
const link: React.CSSProperties = { border: "none", background: "transparent", color: "rgba(255,255,255,0.75)", fontSize: 13, fontWeight: 600, cursor: "pointer", padding: 0 };

function NumRow({ label, help, value, onChange, disabled, avg }: {
  label: string; help: string; value: number; onChange: (n: number) => void; disabled: boolean; avg?: number | null;
}) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 12 }}>
      <div>
        <div style={{ fontSize: 15, fontWeight: 700, color: "#fff" }}>{label}</div>
        <div style={{ fontSize: 12, color: muted }}>{help}</div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
        {avg != null && <span title="Average over the last 90 days" style={{ fontSize: 11, color: muted, whiteSpace: "nowrap" }}>avg {avg}</span>}
        <input type="number" inputMode="numeric" value={value} disabled={disabled}
          onChange={(e) => onChange(Math.max(0, Math.round(Number(e.target.value) || 0)))} style={{ ...input, opacity: disabled ? 0.5 : 1 }} />
        <span style={{ fontSize: 13, color: muted }}>min</span>
      </div>
    </div>
  );
}

function CheckRow({ label, help, value, onChange, disabled }: {
  label: string; help: string; value: boolean; onChange: (v: boolean) => void; disabled: boolean;
}) {
  return (
    <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 12, cursor: disabled ? "default" : "pointer" }}>
      <div>
        <div style={{ fontSize: 15, fontWeight: 700, color: "#fff" }}>{label}</div>
        <div style={{ fontSize: 12, color: muted }}>{help}</div>
      </div>
      <input type="checkbox" checked={value} disabled={disabled} onChange={(e) => onChange(e.target.checked)} style={{ width: 22, height: 22, minWidth: 22, flexShrink: 0 }} />
    </label>
  );
}

export default function TripSettingsModal({ open, onClose, companyId, isAdmin }: {
  open: boolean; onClose: () => void; companyId: string; isAdmin: boolean;
}) {
  const [settings, setSettings] = useState<TripSettings>(DEFAULT_TRIP_SETTINGS);
  const [reasons, setReasons] = useState<DelayReason[]>([]);
  const [newLabel, setNewLabel] = useState<Record<string, string>>({});
  const [newCategory, setNewCategory] = useState<Record<string, string>>({});
  const averages = useTimeAverages(companyId, open);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = async () => {
    const [s, r] = await Promise.all([
      supabase.from("trip_settings").select("*").eq("company_id", companyId).maybeSingle(),
      supabase.from("delay_reasons").select("reason_id,kind,label,sort_order,is_active,category").eq("company_id", companyId).order("sort_order").order("label"),
    ]);
    setSettings({ ...DEFAULT_TRIP_SETTINGS, ...((s.data as Partial<TripSettings>) ?? {}) });
    setReasons((r.data ?? []) as DelayReason[]);
  };

  useEffect(() => {
    if (!open || !companyId) return;
    setMsg(null);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, companyId]);

  const saveSettings = async () => {
    setBusy(true);
    setMsg(null);
    const { error } = await supabase.from("trip_settings").upsert({
      company_id: companyId,
      begin_offset_minutes: Math.min(240, loadingOffset(settings)),
      loading_begin_offset_minutes: Math.min(240, loadingOffset(settings)),
      delivery_begin_offset_minutes: Math.min(240, deliveryOffset(settings)),
      loading_delay_threshold_minutes: Math.min(1440, settings.loading_delay_threshold_minutes),
      delivery_delay_threshold_minutes: Math.min(1440, settings.delivery_delay_threshold_minutes),
      require_consignee_signature: settings.require_consignee_signature,
      require_tank_readings: settings.require_tank_readings,
      require_bol_scan: settings.require_bol_scan === true,
      max_shift_hours: Math.min(24, Math.max(1, settings.max_shift_hours ?? 12)),
      auto_stamp_arrival: settings.auto_stamp_arrival !== false,
      require_shipper_customer: settings.require_shipper_customer !== false,
      tank_feed_tolerance_gal: Math.min(2000, Math.max(0, settings.tank_feed_tolerance_gal ?? 50)),
      repair_approver_email: (settings.repair_approver_email ?? "").trim() || null,
      sop_terminal_begin: (settings.sop_terminal_begin ?? "").trim() || null,
      sop_drop_begin: (settings.sop_drop_begin ?? "").trim() || null,
    }, { onConflict: "company_id" }).select("company_id");
    setBusy(false);
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: "Saved." });
  };

  const addReason = async (kind: ReasonKind) => {
    const label = (newLabel[kind] ?? "").trim();
    if (!label) return;
    const sort = reasons.filter((r) => r.kind === kind).reduce((m, r) => Math.max(m, r.sort_order), 0) + 1;
    const { error } = await supabase.from("delay_reasons").insert({ company_id: companyId, kind, label, sort_order: sort, category: KINDS_WITH_CATEGORY.has(kind) ? (newCategory[kind] || "other") : null });
    if (error) return setMsg({ ok: false, text: error.message });
    setNewLabel((n) => ({ ...n, [kind]: "" }));
    await load();
  };

  const setActive = async (r: DelayReason, active: boolean) => {
    const { error } = await supabase.from("delay_reasons").update({ is_active: active }).eq("reason_id", r.reason_id);
    if (error) return setMsg({ ok: false, text: error.message });
    await load();
  };

  const saveLabel = async (r: DelayReason, text: string) => {
    const label = text.trim();
    setEditing(null);
    if (!label || label === r.label) return;
    const { error } = await supabase.from("delay_reasons").update({ label }).eq("reason_id", r.reason_id);
    if (error) return setMsg({ ok: false, text: error.message });
    await load();
  };
  const move = async (kind: ReasonKind, r: DelayReason, dir: -1 | 1) => {
    const list = reasons.filter((x) => x.kind === kind);
    const i = list.findIndex((x) => x.reason_id === r.reason_id), j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    const next = [...list]; [next[i], next[j]] = [next[j], next[i]];
    // Number the whole list so equal sort_order values can't leave two rows swapping places.
    const results = await Promise.all(next.map((x, k) => (x.sort_order === k + 1 ? null : supabase.from("delay_reasons").update({ sort_order: k + 1 }).eq("reason_id", x.reason_id))));
    const bad = results.find((x) => x && x.error);
    if (bad && bad.error) return setMsg({ ok: false, text: bad.error.message });
    await load();
  };
  const remove = async (r: DelayReason) => {
    const { error } = await supabase.from("delay_reasons").delete().eq("reason_id", r.reason_id);
    if (!error) { setMsg({ ok: true, text: `"${r.label}" deleted.` }); return load(); }
    // A trip already points at it: hide it instead, so those trips keep their reason.
    if (/foreign key|violates|23503/i.test(error.message)) {
      await supabase.from("delay_reasons").update({ is_active: false }).eq("reason_id", r.reason_id);
      setMsg({ ok: true, text: `"${r.label}" was used on past trips, so it was hidden instead of deleted.` });
      return load();
    }
    setMsg({ ok: false, text: error.message });
  };

  const reasonList = (kind: ReasonKind) => {
    const list = reasons.filter((r) => r.kind === kind);
    return (
      <div style={card}>
        <div style={title}>{KIND_TITLE[kind]}</div>
        {list.length === 0 && <div style={{ fontSize: 13, color: muted, marginBottom: 8 }}>None yet. Drivers can still type a note.</div>}
        {list.length > 0 && <div style={{ fontSize: 12, color: muted, marginBottom: 6 }}>Tap a reason to rename it. A rename also changes the wording on past trips.</div>}
        {list.map((r, i) => (
          <div key={r.reason_id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0", opacity: r.is_active ? 1 : 0.45 }}>
            {editing?.id === r.reason_id ? (
              <input autoFocus value={editing.text} onChange={(e) => setEditing({ id: r.reason_id, text: e.target.value })}
                onBlur={() => void saveLabel(r, editing.text)} onKeyDown={(e) => { if (e.key === "Enter") void saveLabel(r, editing.text); if (e.key === "Escape") setEditing(null); }}
                style={{ ...textInput, flex: 1, minWidth: 0 }} />
            ) : (
              <button type="button" onClick={() => setEditing({ id: r.reason_id, text: r.label })} style={{ ...link, flex: 1, minWidth: 0, textAlign: "left", fontSize: 15, color: "#fff", fontWeight: 400 }}>
                {r.label}{r.category ? <span style={{ fontSize: 12, color: muted, marginLeft: 8 }}>{categoryLabel(r.category)}</span> : null}
              </button>
            )}
            <button type="button" disabled={i === 0} onClick={() => void move(kind, r, -1)} aria-label="Move up" style={{ ...link, opacity: i === 0 ? 0.3 : 1 }}>↑</button>
            <button type="button" disabled={i === list.length - 1} onClick={() => void move(kind, r, 1)} aria-label="Move down" style={{ ...link, opacity: i === list.length - 1 ? 0.3 : 1 }}>↓</button>
            <button type="button" onClick={() => void setActive(r, !r.is_active)} style={{ ...link, width: 40 }}>{r.is_active ? "Hide" : "Show"}</button>
            <button type="button" onClick={() => void remove(r)} aria-label={`Delete ${r.label}`} style={{ ...link, color: "#f87171", width: 46 }}>Delete</button>
          </div>
        ))}
        <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
          <input value={newLabel[kind] ?? ""} onChange={(e) => setNewLabel((n) => ({ ...n, [kind]: e.target.value }))}
            placeholder={kind === "loading" ? "e.g. Waiting at rack" : kind === "delivery" ? "e.g. Customer not ready" : "e.g. Waiting on a repair"} style={textInput} />
          {KINDS_WITH_CATEGORY.has(kind) && (
            <CustomSelect value={newCategory[kind] || "other"} onChange={(v) => setNewCategory((n) => ({ ...n, [kind]: v }))}
              options={SHIFT_CATEGORIES.map((c) => ({ value: c.code, label: c.label }))} buttonStyle={{ ...textInput, width: 150 }} />
          )}
          <button type="button" onClick={() => void addReason(kind)} style={btn}>Add</button>
        </div>
      </div>
    );
  };

  return (
    <FullscreenModal open={open} title="Trip Settings" onClose={onClose}>
      <div style={card}>
        <div style={title}>Times</div>
        {!isAdmin && <div style={{ fontSize: 12, color: muted, marginBottom: 10 }}>Only an admin can change these.</div>}
        <NumRow label="Loading time" help="Total time at the rack, from Arrive to Finish Loading. Longer than this asks the driver for a reason. A delay they already logged counts against it first."
          value={settings.loading_delay_threshold_minutes} disabled={!isAdmin} avg={averages?.loading(null) ?? null} onChange={(n) => setSettings((s) => ({ ...s, loading_delay_threshold_minutes: n }))} />
        <TimeExceptions companyId={companyId} applies="loading" isAdmin={isAdmin} baseMinutes={settings.loading_delay_threshold_minutes} averages={averages} />
        <NumRow label="Delivery time" help="Total time at the store, from Arrive to Finish Delivery. Longer than this asks the driver for a reason. A delay they already logged counts against it first."
          value={settings.delivery_delay_threshold_minutes} disabled={!isAdmin} avg={averages?.delivery(null) ?? null} onChange={(n) => setSettings((s) => ({ ...s, delivery_delay_threshold_minutes: n }))} />
        <TimeExceptions companyId={companyId} applies="delivery" isAdmin={isAdmin} baseMinutes={settings.delivery_delay_threshold_minutes} averages={averages} />
        <NumRow label="Begin Loading setback" help="If the driver forgot to tap Begin Loading, Began is prefilled this long before they finish."
          value={loadingOffset(settings)} disabled={!isAdmin} onChange={(n) => setSettings((s) => ({ ...s, loading_begin_offset_minutes: n }))} />
        <NumRow label="Begin Delivering setback" help="If the driver forgot to tap Begin, Began is prefilled this long before they tap Finish Delivery."
          value={deliveryOffset(settings)} disabled={!isAdmin} onChange={(n) => setSettings((s) => ({ ...s, delivery_begin_offset_minutes: n }))} />
      </div>
      <div style={card}>
        <div style={title}>Tank readings</div>
        <NumRow label="Live feed tolerance (gal)" help="When a store's tank monitor feeds into ProTankr, a driver's reading more than this far from the feed is flagged. Stored now; used once a feed is connected."
          value={settings.tank_feed_tolerance_gal ?? 50} disabled={!isAdmin} onChange={(n) => setSettings((s) => ({ ...s, tank_feed_tolerance_gal: n }))} />
      </div>
      <div style={card}>
        <div style={title}>Dispatch timeline</div>
        <NumRow label="Max shift (hours)" help="Dispatch flags a planned day that runs longer than this."
          value={settings.max_shift_hours ?? 12} disabled={!isAdmin} onChange={(n) => setSettings((s) => ({ ...s, max_shift_hours: n }))} />
        <div style={{ fontSize: 12, color: muted, marginTop: 4 }}>
          Gauging is set per terminal: the time its lanes close and the time they open back up. Set it from the terminal&apos;s own screen (Terminals, then the Lanes closed row). A terminal with no times set gets no warning.
        </div>
      </div>
      <div style={card}>
        <div style={title}>Begin button reminders</div>
        <div style={{ fontSize: 12, color: muted, marginBottom: 8 }}>A fixed line above the Begin button in the terminal window and the drop site window, telling the driver exactly when to tap it. Leave blank to use the default.</div>
        <div style={{ fontSize: 15, color: "#fff" }}>Terminal</div>
        <input disabled={!isAdmin} value={settings.sop_terminal_begin ?? ""} placeholder={DEFAULT_SOP_TERMINAL}
          onChange={(e) => setSettings((s) => ({ ...s, sop_terminal_begin: e.target.value }))} style={{ ...input, width: "100%", textAlign: "left", boxSizing: "border-box", marginBottom: 10 }} />
        <div style={{ fontSize: 15, color: "#fff" }}>Drop site</div>
        <input disabled={!isAdmin} value={settings.sop_drop_begin ?? ""} placeholder={DEFAULT_SOP_DROP}
          onChange={(e) => setSettings((s) => ({ ...s, sop_drop_begin: e.target.value }))} style={{ ...input, width: "100%", textAlign: "left", boxSizing: "border-box" }} />
      </div>
      <div style={card}>
        <div style={title}>Repair requests</div>
        <div style={{ fontSize: 15, color: "#fff" }}>Approver email</div>
        <div style={{ fontSize: 12, color: muted, marginBottom: 8 }}>When a driver reports a unit down, this person gets one email with approve and deny links. It comes from servicerequest@protankr.com. Leave blank to decide repairs in Work orders instead.</div>
        <input type="email" disabled={!isAdmin} value={settings.repair_approver_email ?? ""} placeholder="maintenance@yourcompany.com"
          onChange={(e) => setSettings((s) => ({ ...s, repair_approver_email: e.target.value }))} style={{ ...input, width: "100%", textAlign: "left", boxSizing: "border-box" }} />
      </div>
      <div style={card}>
        <div style={title}>Truck position</div>
        <CheckRow label="Stamp departure from the truck" help="Needs the Geotab link. Departure defaults to when the truck really left. Arrival is never stamped automatically: the driver is asked, so a fuel stop or a delay can be logged first. Drivers can always correct a time."
          value={settings.auto_stamp_arrival !== false} disabled={!isAdmin} onChange={(v) => setSettings((s) => ({ ...s, auto_stamp_arrival: v }))} />
      </div>
      <div style={card}>
        <div style={title}>Begin Trip requires</div>
        <CheckRow label="Shipper and customer" help="Every load has both. Account rules email a customer when its loads are complete."
          value={settings.require_shipper_customer !== false} disabled={!isAdmin} onChange={(v) => setSettings((s) => ({ ...s, require_shipper_customer: v }))} />
      </div>
      <div style={card}>
        <div style={title}>Finish Delivery requires</div>
        <CheckRow label="Consignee signature" help="Printed name and signature from the customer."
          value={settings.require_consignee_signature} disabled={!isAdmin} onChange={(v) => setSettings((s) => ({ ...s, require_consignee_signature: v }))} />
        <CheckRow label="Tank readings" help="Before and after readings for every tank of each product delivered."
          value={settings.require_tank_readings} disabled={!isAdmin} onChange={(v) => setSettings((s) => ({ ...s, require_tank_readings: v }))} />
        <CheckRow label="BOL scans to close the trip" help="Every BOL number on the trip needs its scan before the last delivery can be finished. Drivers scan at the end of the trip, once the paper is marked up. Off by default."
          value={settings.require_bol_scan === true} disabled={!isAdmin} onChange={(v) => setSettings((s) => ({ ...s, require_bol_scan: v }))} />
        {isAdmin && <button aria-busy={!!(busy)} type="button" onClick={saveSettings} disabled={busy} style={{ ...btn, width: "100%", opacity: busy ? 0.6 : 1 }}>{busy ? "Saving…" : "Save settings"}</button>}
      </div>
      {msg && <div style={{ color: msg.ok ? "#4ade80" : "#f87171", fontSize: 14, marginBottom: 12 }}>{msg.text}</div>}
      <CarrierCard companyId={companyId} isAdmin={isAdmin} />
      <div style={card}>
        <div style={title}>Terminal issues (built in)</div>
        <div style={{ fontSize: 13, color: muted }}>
          {[...TERMINAL_ISSUES, ARM_DOWN_ISSUE].map((t) => t.label).join(", ")}. Drivers pick these when a rack is slow or they can&apos;t load. Arm Down asks which lane, and warns only drivers loading that product at that rack.
          They show on the PTD with the times, and warn other drivers headed to that terminal. Out of Allocation only
          warns your own drivers.
        </div>
      </div>
      <DelayButtonReasons companyId={companyId} isAdmin={isAdmin} />
      {reasonList("loading")}
      {reasonList("delivery")}
      {reasonList("shift_explanation")}
      {reasonList("callout")}
      {reasonList("nonproductive")}
      {reasonList("paper_log")}
    </FullscreenModal>
  );
}
