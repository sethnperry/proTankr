"use client";
// app/planner/components/TerminalSwitchDuringLoadSheet.tsx
//
// New 2026-09-05, part of the Plan Review redesign: tapping the terminal
// name in LoadingModal's safety-confirmation row opens the shared
// location/terminal picker (MyTerminalsModal/LocationModal, unchanged --
// see page.tsx's handleTapTerminalInLoadingModal) without leaving Plan
// Review. If that picker actually changes the terminal, this sheet opens
// once it settles (picker closed, any rack pick resolved) and asks what
// to do about it -- reusing the exact same GRAPHITE-gradient sheet +
// CARD_BG/CARD_BORDER/CARD_SHADOW row treatment CancelLoadSheet already
// established, per explicit direction that every window in this flow
// needs the app's own themed look, not a generic grey.
//
// Redesigned 2026-09-15, per explicit direction: "the only reason to stay
// at a terminal is to load the truck. If we can't get loaded, we tap the
// terminal name to switch to a different terminal. We are leaving the
// terminal. The only question is whether or not the card gets updated. No
// button in here should say stay." This reverses the previous version's
// whole framing (a "Switch to {new}" vs. "Stay at {prev}" choice, where
// picking the "update card" option silently reverted the terminal pick
// back to the old one) -- a real driver read that as answering an
// affirmative "yes, my card updated" question and reported "it wouldn't
// let me switch," which is exactly what it did. There is no "stay"
// outcome anymore: the driver is ALWAYS leaving for {newTerminalName} (the
// picker already applied that live) -- the only real decision is whether
// {prevTerminalName}'s access card gets renewed on the way out.
//
// Two choices, both leaving for {newTerminalName}:
// - "Yes, Update My Card at {previous}" -- the driver did get carded in
//   there before this switch, so renew that terminal's access date, then
//   leave (page.tsx's onUpdateCardAtPrevious -- same function name, but no
//   longer reverts location; it now shares the exact same "apply the
//   switch" step onSwitchWithoutUpdating already does, via
//   applyTerminalSwitch, plus one extra write first).
// - "No, Don't Update" -- leave without touching {previous}'s card at all
//   (page.tsx's onSwitchWithoutUpdating).
// - "Report Terminal Issue" -- reuses the exact same Out of Product/Out of
//   Allocation product-picker submission CancelLoadSheet's own report flow
//   already built (onSubmitOutageReport, unchanged), but does NOT end the
//   load or ask a cardRenewal follow-up the way that flow does -- per
//   explicit direction ("after reporting, return to the same window to
//   pick update card or no update or another issue"), a successful submit
//   here just returns to this sheet's own main menu.
//
// Deliberately no backdrop-dismiss (same precedent as RackSelectSheet,
// also mounted as part of this same flow) -- there's no neutral "do
// nothing" outcome once the terminal has already been changed live by the
// picker; the driver has to pick one of the three real options.

import { enabledIssues } from "@/lib/trips/issueOptions";
import React, { useEffect, useMemo, useState } from "react";
import { GRAPHITE, GRAPHITE_DARKER, themeFill, themeTextOnFill , SURFACE } from "../theme";
import { CARD_BG, CARD_BORDER, CARD_SHADOW } from "../cards/cardTheme";
import { isTerminalWide, type OutageReportType } from "../hooks/useTerminalOutageReports";
import { OTHER_NO_LOAD_REASONS, TERMINAL_ISSUES } from "@/lib/trips/terminalIssues";

type PlanRowLike = {
  comp_number: number;
  planned_gallons?: number | null;
  productId?: string | null;
};

type Props = {
  open: boolean;
  prevTerminalName: string;
  newTerminalName: string;
  onUpdateCardAtPrevious: () => void;
  onSwitchWithoutUpdating: () => void;
  darkMode: boolean;
  accentColor: string | null;

  // For the "Report Terminal Issue" product picker -- same shape as
  // CancelLoadSheet's own, reused verbatim rather than re-derived.
  planRows: PlanRowLike[];
  productNameById: Map<string, string>;
  onSubmitOutageReport: (reportType: OutageReportType, productIds: string[]) => Promise<{ error: string | null }>;

  // On a trip, leaving a rack mid-load closes it as "couldn't load", so the
  // reason is asked first and can't be skipped. Terminal issues go through
  // onSubmitOutageReport; the rest come back here.
  requireReason?: boolean;
  onReasonPicked?: (code: string, note: string | null) => void;
  // "Couldn't load": only ask why, then hand back (the terminal picker opens next).
  reasonOnly?: boolean;
  onReasonDone?: () => void;
  onReasonCancel?: () => void;
  // "Couldn't load" only: Cancel load (asks first) sits red at the bottom of the reasons.
  onCancelLoad?: () => void;
};

const secondaryRowStyle: React.CSSProperties = {
  width: "100%", padding: "14px 16px", borderRadius: 2,
  border: CARD_BORDER, background: CARD_BG, boxShadow: CARD_SHADOW,
  color: "rgba(255,255,255,0.90)", fontSize: 15, fontWeight: 700,
  cursor: "pointer", textAlign: "left" as const, marginBottom: 8,
};
const cancelStyle: React.CSSProperties = {
  width: "100%", padding: "14px 16px", borderRadius: 2, border: "none",
  background: "transparent", color: "rgba(255,255,255,0.45)", fontSize: 14, fontWeight: 700, cursor: "pointer",
};

export default function TerminalSwitchDuringLoadSheet({
  open, prevTerminalName, newTerminalName, onUpdateCardAtPrevious, onSwitchWithoutUpdating,
  darkMode, accentColor, planRows, productNameById, onSubmitOutageReport,
  requireReason = false, onReasonPicked, reasonOnly = false, onReasonDone, onReasonCancel, onCancelLoad,
}: Props) {
  const [confirmCancel, setConfirmCancel] = useState(false);
  const afterReason = () => { if (reasonOnly) onReasonDone?.(); else setMode("menu"); };
  const [mode, setMode] = useState<"reason" | "otherNote" | "menu" | "reportType" | "reportProducts">(requireReason ? "reason" : "menu");
  const [otherNote, setOtherNote] = useState("");
  const [reasonGiven, setReasonGiven] = useState(false);
  const [reportType, setReportType] = useState<OutageReportType | null>(null);
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(new Set());
  const [submitBusy, setSubmitBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Fresh state every time this sheet opens for a new terminal-switch
  // attempt -- same reasoning as CancelLoadSheet's identical effect.
  useEffect(() => {
    if (open) {
      setMode(requireReason ? "reason" : "menu");
      setConfirmCancel(false);
      setOtherNote("");
      setReasonGiven(false);
      setReportType(null);
      setSelectedProductIds(new Set());
      setSubmitBusy(false);
      setSubmitError(null);
    }
  }, [open, requireReason]);

  const productChoices = useMemo(() => {
    const seen = new Set<string>();
    const out: { productId: string; name: string }[] = [];
    for (const r of planRows) {
      const pid = r?.productId ? String(r.productId) : "";
      if (!pid || Number(r?.planned_gallons ?? 0) <= 0 || seen.has(pid)) continue;
      seen.add(pid);
      out.push({ productId: pid, name: productNameById.get(pid) ?? pid });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }, [planRows, productNameById]);

  if (!open) return null;

  function toggleProduct(pid: string) {
    setSelectedProductIds((prev) => {
      const next = new Set(prev);
      if (next.has(pid)) next.delete(pid); else next.add(pid);
      return next;
    });
  }

  // Same "call with explicit args, not state" reasoning as CancelLoadSheet's
  // identical helper -- selectReportType needs to submit in the same tick
  // it sets reportType/selectedProductIds.
  async function submitReportFor(type: OutageReportType, productIds: string[]) {
    if (productIds.length === 0 && !isTerminalWide(type)) return;
    setSubmitBusy(true);
    setSubmitError(null);
    const { error } = await onSubmitOutageReport(type, productIds);
    setSubmitBusy(false);
    if (error) {
      setReportType(type);
      setSelectedProductIds(new Set(productIds));
      setMode("reportProducts");
      setSubmitError(error);
      return;
    }
    // The whole point of this being a different flow from CancelLoadSheet's
    // own report path: nothing here cancels the load or asks a follow-up
    // question -- just go back to the real decision (update the previous
    // terminal's card or not / report another issue).
    setReasonGiven(true);
    afterReason();
  }

  function submitReport() {
    if (!reportType || selectedProductIds.size === 0) return;
    submitReportFor(reportType, Array.from(selectedProductIds));
  }

  function selectReportType(type: OutageReportType) {
    if (isTerminalWide(type)) {
      setReportType(type);
      submitReportFor(type, []);
      return;
    }
    if (productChoices.length === 1) {
      setReportType(type);
      const onlyId = productChoices[0].productId;
      setSelectedProductIds(new Set([onlyId]));
      submitReportFor(type, [onlyId]);
      return;
    }
    setReportType(type);
    setSelectedProductIds(new Set());
    setMode("reportProducts");
  }

  const primaryRowStyle: React.CSSProperties = {
    width: "100%", padding: "14px 16px", borderRadius: 2,
    border: CARD_BORDER, boxShadow: CARD_SHADOW,
    background: "#fff",
    color: "#000",
    fontSize: 15, fontWeight: 700, cursor: "pointer", textAlign: "left" as const, marginBottom: 8,
  };

  return (
    <div
      style={{ position: "fixed", inset: 0, zIndex: 10400, background: "rgba(0,0,0,0.72)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}
    >
      <div
        style={{
          width: "100%", maxWidth: 480,
          background: SURFACE,
          borderRadius: "2px 2px 0 0", border: "1px solid rgba(255,255,255,0.1)",
          padding: "18px 16px calc(18px + env(safe-area-inset-bottom))",
        }}
      >
        {mode === "reason" && (
          <>
            <div style={{ fontSize: 15, fontWeight: 700, color: "rgba(255,255,255,0.90)", marginBottom: 4 }}>
              Why are you leaving {prevTerminalName}?
            </div>
            <div style={{ fontSize: 13, color: "rgba(255,255,255,0.45)", marginBottom: 14 }}>
              {reasonOnly
                ? `${prevTerminalName} goes on your PTD as couldn't load. You'll pick the next terminal after this.`
                : `${prevTerminalName} goes on your PTD as couldn't load, and ${newTerminalName} becomes your pickup.`}
            </div>
            {enabledIssues(TERMINAL_ISSUES).map((t) => (
              <button aria-busy={!!(submitBusy && reportType === t.code)}
                key={t.code}
                type="button" style={{ ...secondaryRowStyle, opacity: submitBusy ? 0.55 : 1 }}
                disabled={submitBusy}
                onClick={() => selectReportType(t.code)}
              >
                {submitBusy && reportType === t.code ? "Submitting…" : t.label}
              </button>
            ))}
            {OTHER_NO_LOAD_REASONS.map((r) => (
              <button
                key={r.code}
                type="button" style={secondaryRowStyle} disabled={submitBusy}
                onClick={() => {
                  if (r.code === "other") { setMode("otherNote"); return; }
                  onReasonPicked?.(r.code, null);
                  setReasonGiven(true);
                  afterReason();
                }}
              >
                {r.label}
              </button>
            ))}
            {reasonOnly && <button type="button" style={cancelStyle} onClick={onReasonCancel}>Back</button>}
            {reasonOnly && onCancelLoad && (!confirmCancel ? (
              <button type="button" style={{ ...cancelStyle, color: "#f87171" }} disabled={submitBusy} onClick={() => setConfirmCancel(true)}>Cancel load</button>
            ) : (
              <div style={{ border: "1px solid rgba(248,113,113,0.55)", borderRadius: 2, padding: 12, background: "rgba(248,113,113,0.06)" }}>
                <div style={{ fontSize: 14, fontWeight: 800, color: "#fff", marginBottom: 4 }}>Cancel this load?</div>
                <div style={{ fontSize: 12, color: "rgba(255,255,255,0.6)", marginBottom: 10 }}>It undoes the load and today&apos;s card update, and stops any delay timer.</div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" onClick={() => setConfirmCancel(false)} style={{ flex: 1, padding: "11px 0", border: "1px solid rgba(255,255,255,0.2)", background: "transparent", color: "#fff", fontSize: 13, fontWeight: 800, cursor: "pointer", borderRadius: 2 }}>Keep it</button>
                  <button type="button" onClick={() => { setConfirmCancel(false); onCancelLoad(); }} style={{ flex: 1, padding: "11px 0", border: "none", background: "#f87171", color: "#000", fontSize: 13, fontWeight: 900, cursor: "pointer", borderRadius: 2 }}>Cancel load</button>
                </div>
              </div>
            ))}
          </>
        )}

        {mode === "otherNote" && (
          <>
            <div style={{ fontSize: 15, fontWeight: 700, color: "rgba(255,255,255,0.90)", marginBottom: 10 }}>
              What happened at {prevTerminalName}?
            </div>
            <input
              autoFocus value={otherNote} onChange={(e) => setOtherNote(e.target.value)}
              placeholder="Short note for your PTD"
              style={{
                width: "100%", boxSizing: "border-box", padding: "12px 14px", borderRadius: 2, marginBottom: 10,
                border: "1px solid rgba(255,255,255,0.18)", background: "rgba(0,0,0,0.35)", color: "#fff", fontSize: 16,
              }}
            />
            <button
              type="button" style={{ ...primaryRowStyle, opacity: otherNote.trim() ? 1 : 0.55 }}
              disabled={!otherNote.trim()}
              onClick={() => { onReasonPicked?.("other", otherNote.trim()); setReasonGiven(true); afterReason(); }}
            >
              Continue
            </button>
            <button type="button" style={cancelStyle} onClick={() => setMode("reason")}>Back</button>
          </>
        )}

        {mode === "menu" && (
          <>
            <div style={{ fontSize: 15, fontWeight: 700, color: "rgba(255,255,255,0.90)", marginBottom: 4 }}>
              Update your card at {prevTerminalName}?
            </div>
            <div style={{ fontSize: 13, color: "rgba(255,255,255,0.45)", marginBottom: 14 }}>
              You're leaving for {newTerminalName}. Did you get carded in at {prevTerminalName} first?
            </div>
            <button type="button" style={primaryRowStyle} onClick={onUpdateCardAtPrevious}>
              Yes, Update My Card at {prevTerminalName}
            </button>
            <button type="button" style={secondaryRowStyle} onClick={onSwitchWithoutUpdating}>
              No, Don't Update
            </button>
            <button type="button" style={secondaryRowStyle} onClick={() => setMode("reportType")}>
              Report Terminal Issue
            </button>
          </>
        )}

        {mode === "reportType" && (
          <>
            <div style={{ fontSize: 15, fontWeight: 700, color: "rgba(255,255,255,0.90)", marginBottom: 4 }}>
              What's the issue?
            </div>
            <div style={{ fontSize: 13, color: "rgba(255,255,255,0.45)", marginBottom: 14 }}>
              This warns other drivers headed to {prevTerminalName} and goes on your PTD.
            </div>
            {enabledIssues(TERMINAL_ISSUES).map((t) => (
              <button aria-busy={!!(submitBusy && reportType === t.code)}
                key={t.code}
                type="button" style={{ ...secondaryRowStyle, opacity: submitBusy ? 0.55 : 1 }}
                disabled={submitBusy}
                onClick={() => selectReportType(t.code)}
              >
                {submitBusy && reportType === t.code ? "Submitting…" : t.label}
              </button>
            ))}
            <button type="button" style={cancelStyle} onClick={() => setMode("menu")} disabled={submitBusy}>Back</button>
          </>
        )}

        {mode === "reportProducts" && (
          <>
            <div style={{ fontSize: 15, fontWeight: 700, color: "rgba(255,255,255,0.90)", marginBottom: 4 }}>
              Which product{productChoices.length > 1 ? "s" : ""}?
            </div>
            <div style={{ fontSize: 13, color: "rgba(255,255,255,0.45)", marginBottom: 14 }}>
              Select only what was actually {reportType === "out_of_product" ? "unavailable" : "allocation-capped"} -- not the whole load.
            </div>

            {submitError && (
              <div style={{ fontSize: 12, color: "#f87171", marginBottom: 10 }}>{submitError}</div>
            )}

            {productChoices.length === 0 ? (
              <div style={{ fontSize: 13, color: "rgba(255,255,255,0.45)", marginBottom: 14 }}>
                No planned products found on this load.
              </div>
            ) : (
              <div style={{ display: "grid", gap: 8, marginBottom: 14 }}>
                {productChoices.map((p) => {
                  const checked = selectedProductIds.has(p.productId);
                  return (
                    <button
                      type="button"
                      key={p.productId}
                      onClick={() => toggleProduct(p.productId)}
                      style={{
                        display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10,
                        width: "100%", padding: "12px 14px", borderRadius: 2, cursor: "pointer",
                        border: checked ? "1px solid rgba(255,255,255,0.35)" : CARD_BORDER,
                        background: CARD_BG, boxShadow: CARD_SHADOW,
                        color: "rgba(255,255,255,0.90)", fontSize: 14, fontWeight: 600, textAlign: "left" as const,
                      }}
                    >
                      <span>{p.name}</span>
                      <span style={{
                        width: 18, height: 18, borderRadius: 2, flexShrink: 0,
                        display: "flex", alignItems: "center", justifyContent: "center",
                        border: "1px solid rgba(255,255,255,0.35)",
                        background: checked ? "#fff" : "transparent",
                      }}>
                        {checked && <span style={{ color: "#00c2ff", fontSize: 13, fontWeight: 900, lineHeight: 1 }}>✓</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <button aria-busy={!!(submitBusy)}
              type="button"
              onClick={submitReport}
              disabled={selectedProductIds.size === 0 || submitBusy}
              style={{
                width: "100%", padding: "14px 16px", borderRadius: 2, marginBottom: 8,
                border: CARD_BORDER, boxShadow: CARD_SHADOW,
                background: "#fff",
                color: "#000",
                fontSize: 15, fontWeight: 700, cursor: "pointer",
                opacity: selectedProductIds.size === 0 || submitBusy ? 0.55 : 1,
              }}
            >
              {submitBusy ? "Submitting…" : "Submit Report"}
            </button>
            <button type="button" style={cancelStyle} onClick={() => setMode(requireReason && !reasonGiven ? "reason" : "reportType")}>Back</button>
          </>
        )}
      </div>
    </div>
  );
}
