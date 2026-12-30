"use client";
// app/planner/components/trip/TerminalStatusSheet.tsx
//
// Update a terminal's status from the Driver Dashboard: mark a product out
// or back available at the rack, report or clear a long line / terminal
// issue, clear an allocation report you filed. Every write goes through the
// same paths the rest of the app uses (submitOutageReport,
// clearOutageReportsForProduct, clearOutageReport), so the header ticker and
// the Terminal card agree.

import React, { useState } from "react";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { supabase } from "@/lib/supabase/client";
import {
  clearOutageReport,
  clearOutageReportsForProduct,
  submitOutageReport,
  type ComposedOutageReport,
} from "../../hooks/useTerminalOutageReports";
import type { TerminalProductStatus } from "../../hooks/useDashboardCards";
import ValueEntryOverlay from "../ValueEntryOverlay";
import { useProductsCatalog } from "@/lib/queries/useProductsCatalog";
import { useTerminalsCatalog } from "@/lib/queries/useTerminalsCatalog";
import { saveProductReading } from "../../utils/productReading";
import { useDefEntryMode } from "../../hooks/useDefEntryMode";
import { isDefName } from "@/lib/def/gravity";
import { DefModeNote } from "../../modals/loading/DefModeNote";
import { useGravityField } from "../../modals/loading/useGravityField";

const muted = "rgba(255,255,255,0.5)";
const red = "#f87171";

function ago(ms: number): string {
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
}

const rowBox: React.CSSProperties = {
  display: "flex", alignItems: "center", gap: 10, padding: "12px 12px",
  borderRadius: 2, border: "1px solid rgba(255,255,255,0.10)", background: "rgba(255,255,255,0.03)",
};

function pill(active: boolean, danger = false): React.CSSProperties {
  return {
    padding: "7px 12px", borderRadius: 2, fontSize: 13, fontWeight: 700, cursor: "pointer", flexShrink: 0,
    border: `1px solid ${active ? (danger ? red : "#fff") : "rgba(255,255,255,0.2)"}`,
    background: active ? (danger ? "rgba(248,113,113,0.15)" : "rgba(255,255,255,0.12)") : "transparent",
    color: active ? (danger ? red : "#fff") : "rgba(255,255,255,0.75)",
  };
}

export function TerminalStatusSheet({
  open, onClose, terminalId, terminalName, rackId, rackName, products, reports,
  companyId, userId, truckLabel, onChanged,
}: {
  open: boolean;
  onClose: () => void;
  terminalId: string | null;
  terminalName: string | null;
  rackId: string | null;
  rackName: string | null;
  products: TerminalProductStatus[];
  reports: ComposedOutageReport[];
  companyId: string | null;
  userId: string | null;
  truckLabel: string;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ready = !!terminalId && !!companyId && !!userId;

  // A reading (API and temp) for a product the driver did not load: saved on the rack for every driver.
  const { data: catalog } = useProductsCatalog();
  const { data: terminalCatalog } = useTerminalsCatalog();
  const [reading, setReading] = useState<TerminalProductStatus | null>(null);
  const [rApi, setRApi] = useState("");
  const [rTemp, setRTemp] = useState("");
  const [rErr, setRErr] = useState<string | null>(null);
  const [rOut, setROut] = useState(false);
  const warnedReading = React.useRef<string | null>(null);
  // DEF and stronger urea solutions: the BOL prints specific gravity, so this box takes that (the terminal's last choice).
  const defEntry = useDefEntryMode(terminalId, userId);
  const isDef = !!reading && isDefName(reading.name);
  const sgMode = isDef && defEntry.mode === "sg";
  const apiField = useGravityField(rApi, setRApi, reading?.productId ?? "", sgMode);
  const openReading = (p: TerminalProductStatus) => {
    setReading(p); setRErr(null); setROut(p.isOut);
    setRApi(p.lastApi != null ? String(p.lastApi) : "");
    setRTemp(p.lastTempF != null ? String(Math.round(p.lastTempF * 10) / 10) : "");
  };
  const submitReading = async () => {
    if (!reading || !terminalId) return;
    const api = rApi.trim() ? Number(rApi) : null;
    const tempF = rTemp.trim() ? Number(rTemp) : null;
    if ((api != null && !Number.isFinite(api)) || (tempF != null && !Number.isFinite(tempF))) { setRErr("Enter numbers only."); return; }
    const changedReading = (api != null || tempF != null) && (api !== reading.lastApi || tempF !== (reading.lastTempF != null ? Math.round(reading.lastTempF * 10) / 10 : null));
    const changedStatus = rOut !== reading.isOut;
    if (!changedReading && !changedStatus) { setReading(null); return; }
    if (changedReading) {
      if (!rackId) { setRErr("This terminal has no rack set up yet."); return; }
      const t = (terminalCatalog ?? []).find((x: any) => String(x.terminal_id) === String(terminalId)) as any;
      const r = await saveProductReading({
        rackId, terminalId, productId: reading.productId, api, tempF, userId,
        city: t?.city ?? "", state: t?.state ?? "", catalog: catalog as any, rackProductIds: products.map((x) => x.productId),
        confirmedWarning: warnedReading.current === `${reading.productId}|${api}|${tempF}`,
      });
      if (r.warning) warnedReading.current = `${reading.productId}|${api}|${tempF}`;
      if (r.error) { setRErr(r.error); return; }
    }
    const p = reading;
    setReading(null);
    if (changedStatus) await setProductOut(p, rOut);
    else onChanged();
  };

  async function run(key: string, fn: () => Promise<{ error: string | null }>) {
    setBusy(key);
    setError(null);
    try {
      const r = await fn();
      if (r.error) setError(r.error);
      onChanged();
    } catch (e: any) {
      setError(e?.message ?? "Couldn't save.");
    } finally {
      setBusy(null);
    }
  }

  const setProductOut = (p: TerminalProductStatus, out: boolean) =>
    run(`p:${p.productId}`, async () => {
      if (out) {
        return submitOutageReport({
          terminalId: terminalId!, selectedRackId: rackId, productIds: [p.productId],
          reportType: "out_of_product", companyId: companyId!, userId: userId!, truckLabel,
        });
      }
      if (rackId) {
        const { error } = await supabase
          .from("rack_product_status")
          .update({ is_out: false, updated_by: userId })
          .eq("rack_id", rackId)
          .eq("product_id", p.productId);
        if (error) return { error: error.message };
      }
      return clearOutageReportsForProduct(terminalId!, p.productId, "out_of_product");
    });

  const wide = (type: "long_line" | "terminal_issue", label: string) => {
    const active = reports.filter((r) => r.reportType === type);
    const on = active.length > 0;
    return (
      <div style={rowBox}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: on ? red : "#fff" }}>{label}</div>
          <div style={{ fontSize: 12, color: muted }}>
            {on ? `Reported ${ago(active[0].createdAtMs)} · ${active[0].personLabel}` : "None reported"}
          </div>
        </div>
        {on ? (
          <button aria-busy={!!(busy === type)}
            type="button"
            disabled={!!busy || !active.every((r) => r.canClear)}
            onClick={() => run(type, async () => {
              for (const r of active) {
                const res = await clearOutageReport(r.reportId);
                if (res.error) return res;
              }
              return { error: null };
            })}
            style={pill(false)}
          >
            {busy === type ? "…" : "Clear"}
          </button>
        ) : (
          <button aria-busy={!!(busy === type)}
            type="button"
            disabled={!!busy || !ready}
            onClick={() => run(type, () => submitOutageReport({
              terminalId: terminalId!, selectedRackId: rackId, productIds: [],
              reportType: type, companyId: companyId!, userId: userId!, truckLabel,
            }))}
            style={pill(false, true)}
          >
            {busy === type ? "…" : "Report"}
          </button>
        )}
      </div>
    );
  };

  const allocation = reports.filter((r) => r.reportType === "out_of_allocation");

  return (
    <FullscreenModal open={open} title={terminalName ? `${terminalName} status` : "Terminal status"} onClose={onClose} footer={null}>
      {error && <div style={{ color: red, fontSize: 13, marginBottom: 10 }}>{error}</div>}
      {!ready && <div style={{ color: muted, fontSize: 13, marginBottom: 10 }}>Still signing you in.</div>}

      <div style={{ fontSize: 12, fontWeight: 700, color: muted, letterSpacing: 0.4, margin: "4px 0 8px" }}>
        PRODUCTS{rackName ? ` · ${rackName.toUpperCase()}` : ""}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {products.length === 0 && <div style={{ color: muted, fontSize: 14 }}>No products on file for this rack.</div>}
        {products.map((p) => (
          <div key={p.productId} style={rowBox}>
            <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textDecoration: p.isOut ? "line-through" : undefined, color: p.isOut ? muted : "#fff" }}>
              {p.name}
            </span>
            {p.lastApi != null && (
              <span style={{ fontSize: 12, color: muted, whiteSpace: "nowrap" }}>
                {p.lastApi.toFixed(1)}{p.lastTempF != null ? ` · ${p.lastTempF.toFixed(0)}°` : ""}
              </span>
            )}
            {p.isOut && <span style={{ fontSize: 11, fontWeight: 800, color: red, letterSpacing: 0.4 }}>OUT</span>}
            <button type="button" disabled={!!busy || !ready} onClick={() => openReading(p)} style={pill(false)}>
              {busy === `p:${p.productId}` ? "…" : "STUD"}
            </button>
          </div>
        ))}
      </div>

      <div style={{ fontSize: 12, fontWeight: 700, color: muted, letterSpacing: 0.4, margin: "18px 0 8px" }}>TERMINAL</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {wide("long_line", "Long Line")}
        {wide("terminal_issue", "Terminal Issue")}
      </div>

      {allocation.length > 0 && (
        <>
          <div style={{ fontSize: 12, fontWeight: 700, color: muted, letterSpacing: 0.4, margin: "18px 0 8px" }}>YOUR COMPANY</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {allocation.map((r) => (
              <div key={r.reportId} style={rowBox}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 700, color: red }}>Out of Allocation · {r.productName}</div>
                  <div style={{ fontSize: 12, color: muted }}>{r.personLabel} · {ago(r.createdAtMs)}</div>
                </div>
                {r.canClear && (
                  <button aria-busy={!!(busy === r.reportId)} type="button" disabled={!!busy} onClick={() => run(r.reportId, () => clearOutageReport(r.reportId))} style={pill(false)}>
                    {busy === r.reportId ? "…" : "Clear"}
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      <div style={{ fontSize: 12, color: muted, marginTop: 18, lineHeight: 1.5 }}>
        Out of Product, Long Line and Terminal Issue show to every driver headed here. A product comes back
        automatically when anyone loads it here.
      </div>
      <ValueEntryOverlay
        open={!!reading}
        title={reading ? `STUD ${reading.code || reading.name}` : "STUD"}
        dotColor={reading?.hex ?? undefined}
        error={rErr}
        fields={[
          { key: "api", label: apiField.label, value: apiField.value, onChange: apiField.onChange, decimal: true, signed: apiField.signed, suffix: apiField.suffix ?? "API" },
          { key: "temp", label: "Temp °F", value: rTemp, onChange: setRTemp, decimal: true, suffix: "°F" },
        ]}
        footer={(<>
          {isDef && <div style={{ marginBottom: 8 }}><DefModeNote mode={defEntry.mode} onSet={defEntry.setMode} /></div>}
          <button type="button" onClick={() => setROut((v) => !v)}
            style={{ width: "100%", padding: "11px 12px", borderRadius: 2, fontSize: 14, fontWeight: 800, cursor: "pointer",
              border: `1px solid ${rOut ? red : "rgba(255,255,255,0.2)"}`, background: rOut ? "rgba(248,113,113,0.15)" : "transparent", color: rOut ? red : "#fff" }}>
            {rOut ? "Marked OUT at this rack · tap to mark available" : "Mark product OUT at this rack"}
          </button>
        </>)}
        hint={<span style={{ fontSize: 12, color: "rgba(255,255,255,0.6)" }}>Read it off the BOL or the rack. Shown to every driver at this rack. You don't have to load it.</span>}
        onCancel={() => setReading(null)}
        onSubmit={() => void submitReading()}
        submitLabel="Save"
      />
    </FullscreenModal>
  );
}
