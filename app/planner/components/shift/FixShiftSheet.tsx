"use client";
// app/planner/components/shift/FixShiftSheet.tsx
//
// Forgot to tap End shift? This lists shifts with no end and lets the driver set when they really ended. It adds a
// shift_end at that time (marked as corrected); nothing already recorded is changed. The pilot's hours depend on this.

import React, { useMemo, useState } from "react";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { DateTimePopout, formatDateTime } from "@/lib/ui/DateTimePopout";
import { endProblem, unendedShifts } from "@/lib/shifts/unended";

const MUTE = "rgba(255,255,255,0.55)", HAIR = "rgba(255,255,255,0.14)";

export function FixShiftSheet({ open, onClose, events, onFix }: {
  open: boolean; onClose: () => void;
  events: { event_type: string; occurred_at: string }[];
  onFix: (startIso: string, endIso: string) => void;
}) {
  const list = useMemo(() => unendedShifts(events), [events, open]);
  const [pick, setPick] = useState<string | null>(null);
  const [endMs, setEndMs] = useState<Record<string, number>>({});
  const [err, setErr] = useState<{ key: string; msg: string } | null>(null); // the message belongs to one shift
  const cur = list.find((s) => s.startIso === pick) ?? null;
  return (
    <FullscreenModal open={open} title="Fix a shift" onClose={onClose} footer={null}>
      <div style={{ padding: "0 16px 16px" }}>
        {!list.length && <div style={{ color: MUTE, fontSize: 15 }}>Every shift has an end. Nothing to fix.</div>}
        {list.length > 0 && <div style={{ color: MUTE, fontSize: 14, marginBottom: 10 }}>These shifts never got an End tap. Set when each one really ended.</div>}
        {list.map((s) => {
          const ms = endMs[s.startIso] ?? Date.parse(s.limitIso);
          return (
            <div key={s.startIso} style={{ border: `1px solid ${HAIR}`, background: "#121213", padding: 12, marginBottom: 8 }}>
              <div style={{ fontSize: 15, fontWeight: 800 }}>Started {formatDateTime(Date.parse(s.startIso))}</div>
              <div style={{ fontSize: 13, color: MUTE, margin: "3px 0 2px" }}>Ended: {endMs[s.startIso] ? formatDateTime(ms) : "not set"}</div>
              <div style={{ fontSize: 12, color: MUTE, margin: "0 0 8px" }}>Latest it can end: {formatDateTime(Date.parse(s.limitIso))}</div>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" onClick={() => { setErr(null); setPick(s.startIso); }} style={{ flex: 1, padding: "11px 0", background: "transparent", color: "#fff", border: `1px solid ${HAIR}`, fontWeight: 800, cursor: "pointer" }}>Set end time</button>
                <button type="button" disabled={!endMs[s.startIso]} onClick={() => { const e = new Date(endMs[s.startIso]).toISOString(); const p = endProblem(s.startIso, s.limitIso, e, formatDateTime); if (p) setErr({ key: s.startIso, msg: p }); else { setErr(null); onFix(s.startIso, e); } }}
                  style={{ flex: 1, padding: "11px 0", background: "#fff", color: "#000", border: "none", fontWeight: 900, cursor: "pointer", opacity: endMs[s.startIso] ? 1 : 0.4 }}>Save</button>
              </div>
              {err?.key === s.startIso && <div style={{ color: "#f87171", fontSize: 14, marginTop: 8 }}>{err.msg}</div>}
            </div>
          );
        })}
      </div>
      {cur && <DateTimePopout open title="When did the shift end?" valueMs={endMs[cur.startIso] ?? Date.parse(cur.limitIso)} onCancel={() => setPick(null)}
        onSet={(ms) => { setEndMs((m) => ({ ...m, [cur.startIso]: ms })); setPick(null); }} />}
    </FullscreenModal>
  );
}
