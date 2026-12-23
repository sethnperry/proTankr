"use client";
// app/planner/modals/loading/LoadingStartView.tsx
//
// The first screen of loading, opened by Begin Loading: just what the driver needs at the rack. Each compartment's gallons
// large with the compartment small, the total gallons larger still, then Sourcing and Finish Loading. The window's back arrow
// is the same one as Plan Review (keep or undo the begin time).

import { ErrorBanner } from "./ErrorBanner";
import type { LoadingModel } from "./useLoadingModel";

const MUTED = "rgba(255,255,255,0.5)";

export function LoadingStartView({ m }: { m: LoadingModel }) {
  const { plannedLines, totalPlannedGallons, productHexCodeById, productNameById, sourcingButton, busy, loadedDisabled, loadedLabel, startLogSequence, logLoadButtonRef, styles } = m;
  const lines = [...plannedLines].sort((a, b) => a.comp - b.comp);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <ErrorBanner m={m} />
      {lines.length === 0 ? (
        <div style={{ color: MUTED, fontSize: 15 }}>No filled compartments in the plan.</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {lines.map((x) => {
            const dot = (productHexCodeById?.[x.productId] && String(productHexCodeById[x.productId]).trim()) || MUTED;
            return (
              <div key={`${x.comp}-${x.productId}`} style={{ display: "flex", alignItems: "baseline", justifyContent: "center", gap: 10 }}>
                <span aria-hidden style={{ width: 10, height: 10, borderRadius: "50%", background: dot, alignSelf: "center", flexShrink: 0 }} />
                <span style={{ fontSize: 18, fontWeight: 800, color: MUTED }}>C{x.comp}</span>
                <span style={{ fontSize: 18, color: MUTED }}>-</span>
                <span className="dash-num" style={{ fontSize: 56, fontWeight: 800, lineHeight: 1.05, color: "#fff", fontVariantNumeric: "tabular-nums" }}>{Math.round(x.gallons)}</span>
                <span style={{ fontSize: 12, color: MUTED, minWidth: 0, maxWidth: 110, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {productNameById.get(x.productId) ?? ""}
                </span>
              </div>
            );
          })}
        </div>
      )}

      <div style={{ marginTop: 28, textAlign: "center" }}>
        <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.16em", textTransform: "uppercase", color: MUTED }}>Total gallons</div>
        <div className="dash-num" style={{ fontSize: 88, fontWeight: 800, lineHeight: 1.05, color: "#fff", fontVariantNumeric: "tabular-nums" }}>{Math.round(totalPlannedGallons)}</div>
      </div>

      <div style={{ position: "sticky", bottom: 0, marginTop: 24, paddingTop: 10, background: "#0b0b0b", display: "flex", flexDirection: "column", gap: 8 }}>
        {sourcingButton}
        <button
          ref={logLoadButtonRef}
          type="button"
          onClick={startLogSequence}
          disabled={busy}
          aria-busy={busy}
          style={{ ...(styles as any).doneBtn, opacity: busy ? 0.55 : 1, width: "100%" }}
        >
          {loadedDisabled ? (loadedLabel ?? "Saving…") : "Finish Loading"}
        </button>
      </div>
    </div>
  );
}
