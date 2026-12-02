"use client";
// app/planner/components/trip/RunTripSheet.tsx
//
// What the big button opens once the shift is running and a truck is held: how do you want to run? Dispatched loads
// (listed, earliest first), a new load typed now, a load added to the day for later, or an empty move.

import React from "react";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";

const MUTE = "rgba(255,255,255,0.55)", HAIR = "rgba(255,255,255,0.16)";
export type RunDispatched = { tripId: string; title: string; sub: string; when: string | null };

const row: React.CSSProperties = { display: "block", width: "100%", textAlign: "left", padding: "14px 14px", marginBottom: 8, background: "#121213", border: `1px solid ${HAIR}`, color: "#fff", cursor: "pointer", borderRadius: 2 };

export function RunTripSheet({ open, onClose, dispatched, onDispatched, onNewLoad, onAddToDay, onEmptyMove }: {
  open: boolean; onClose: () => void; dispatched: RunDispatched[];
  onDispatched: (tripId: string) => void; onNewLoad: () => void; onAddToDay: () => void; onEmptyMove: () => void;
}) {
  const act = (f: () => void) => () => { onClose(); f(); };
  return (
    <FullscreenModal open={open} title="Run a trip" onClose={onClose} footer={null}>
      <div style={{ padding: "0 16px 16px" }}>
        {dispatched.length > 0 && (<>
          <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: "#93c5fd", margin: "6px 0 8px" }}>Dispatched to you</div>
          {dispatched.map((d, i) => (
            <button key={d.tripId} type="button" style={{ ...row, borderColor: i === 0 ? "#93c5fd" : HAIR }} onClick={act(() => onDispatched(d.tripId))}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontSize: 16, fontWeight: 800 }}>{d.title}</span>
                {d.when && <span style={{ fontSize: 12, color: MUTE }}>{d.when}</span>}
              </div>
              <div style={{ fontSize: 13, color: MUTE, marginTop: 3 }}>{d.sub}</div>
              <div style={{ fontSize: 12, fontWeight: 800, color: "#93c5fd", marginTop: 6 }}>{i === 0 ? "RUN THIS LOAD (NEXT UP)" : "RUN THIS LOAD"}</div>
            </button>
          ))}
          <div style={{ height: 10 }} />
        </>)}
        <button type="button" style={row} onClick={act(onNewLoad)}>
          <div style={{ fontSize: 16, fontWeight: 800 }}>New load</div>
          <div style={{ fontSize: 13, color: MUTE, marginTop: 3 }}>Type an order and start it now.</div>
        </button>
        <button type="button" style={row} onClick={act(onAddToDay)}>
          <div style={{ fontSize: 16, fontWeight: 800 }}>Add to my day</div>
          <div style={{ fontSize: 13, color: MUTE, marginTop: 3 }}>Line up a load for later. It waits in Trips.</div>
        </button>
        <button type="button" style={row} onClick={act(onEmptyMove)}>
          <div style={{ fontSize: 16, fontWeight: 800 }}>Empty move</div>
          <div style={{ fontSize: 13, color: MUTE, marginTop: 3 }}>Bobtail or a trailer with nothing in it.</div>
        </button>
      </div>
    </FullscreenModal>
  );
}
