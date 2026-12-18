"use client";
// app/planner/components/equipment/EquipmentBoard.tsx
//
// THE equipment list. Every "pick equipment" screen in the app draws this: connected combos
// on top (a truck and its trailer on one row, one wide tap target), a gap, then the loose
// trucks on the left and loose trailers on the right, all in natural numeric order.
//
// Every card is the same size and shows only the unit number and its status. The truck reads
// "In Use · SP" (the driver's initials) unless it has a fleet status. A trailer carries its compartments
// down its right edge: comp 1 on top, each as tall as it is big; filled in the product's color when
// loaded, outlined in the last product's color when empty (residue), a gray outline when new or washed.

import React from "react";
import type { TrackRows, TrackUnit } from "@/lib/equipment/trackList";
import type { StripSeg } from "@/lib/equipment/trailerStrip";
import { BirdTab } from "../TrailerViews";
import { PlanLine, type PlanLineComp } from "../PlanLine";
import { truckLine } from "@/lib/equipment/boardStatus";
import { fleetStatusColor, fleetStatusLabel } from "../../modals/EquipmentStatusModal";

const MUTED = "rgba(255,255,255,0.35)";

const header: React.CSSProperties = {
  fontSize: 12, fontWeight: 800, color: MUTED, letterSpacing: 0.8, textTransform: "uppercase", marginBottom: 8, textAlign: "center",
};
const TILE_H = 64;
const tileMine: React.CSSProperties = { background: "rgba(255,255,255,0.12)", border: "1px solid rgba(255,255,255,0.45)", color: "#fff" };
const tileBase: React.CSSProperties = {
  borderRadius: 2, border: "1px solid rgba(255,255,255,0.12)", background: "rgba(255,255,255,0.05)",
  minHeight: TILE_H, padding: "6px 10px", display: "flex", alignItems: "center", gap: 8, overflow: "hidden", textAlign: "center", userSelect: "none", color: "rgba(255,255,255,0.85)", minWidth: 0, boxSizing: "border-box",
};
const plus: React.CSSProperties = {
  borderRadius: 2, border: "1px dashed rgba(255,255,255,0.18)", background: "transparent", height: TILE_H, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 10px",
  textAlign: "center", cursor: "pointer", fontWeight: 900, fontSize: 20, color: "rgba(255,255,255,0.35)",
};

export type LongPress = (u: TrackUnit) => { handlers: Record<string, unknown>; didFire: () => boolean };

type Props = {
  rows: TrackRows;
  /** user_id holding each combo, for the truck's "In Use · SP" line. */
  claimedByCombo: Record<string, string | null>;
  initials: Record<string, string>;
  /** What each holder is doing right now (En route, Loading, …), by user id. */
  activity?: Record<string, string>;
  /** Where a loaded trailer is headed, by trailer id. */
  destByTrailer?: Record<string, string>;
  /** Where an empty trailer last was ("BN · Tampa"), by trailer id. */
  lastPlaceByTrailer?: Record<string, string>;
  /** Compartment strip per trailer id (see useEquipmentBoardStatus). */
  strips?: Record<string, StripSeg[]>;
  /** New look (Select Equipment): each trailer as plan-style codes (D2/--/D2), and who last had each unit (initials).
   *  With `codes`, trucks read "SP - In Use", trailers get status plus codes, and a combo's trailer tile is just the
   *  number and codes. */
  codes?: Record<string, PlanLineComp[]>;
  lastBy?: Record<string, string>;
  /** Units the tracker shows a driver in with no confirmed pairing: the corner dot turns amber. */
  unconfirmed?: Set<string>;
  /** "truck|trailer" pairs the tracker shows hooked together (so that trailer's dot is dropped). */
  linked?: Set<string>;
  /** The viewer's own pair (highlighted). */
  mine?: { truckId: string | null; trailerId: string | null };
  /** A loose unit waiting to be coupled (outlined). */
  pendingId?: string | null;
  onCombo?: (row: TrackRows["combos"][number]) => void;
  onTruck?: (u: TrackUnit) => void;
  onTrailer?: (u: TrackUnit) => void;
  /** Hide the loose columns (pick-a-combo screens). */
  combosOnly?: boolean;
  /** Show just one loose column, full width (a focused pick of a truck, or of a trailer). */
  only?: "truck" | "trailer";
  canAdd?: boolean;
  onAddTruck?: () => void;
  onAddTrailer?: () => void;
  longPress?: LongPress;
  loading?: boolean;
  emptyNote?: string;
};

function Tile({ children, strip, style, dot, ...rest }: { children: React.ReactNode; strip?: StripSeg[]; style?: React.CSSProperties; dot?: string | null } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} style={{ position: "relative", ...tileBase, ...(strip && strip.length > 0 ? { paddingRight: 0, gap: 0 } : {}), ...style }}>
      {dot && <span aria-hidden style={{ position: "absolute", top: 6, left: 6, width: 6, height: 6, borderRadius: "50%", background: dot }} />}
      <div style={{ flex: 1, minWidth: 0, ...(strip && strip.length > 0 ? { paddingLeft: 10 } : {}) }}>{children}</div>
      {strip && strip.length > 0 && <BirdTab segs={strip} />}
    </div>
  );
}

// The only dot: red on a unit the tracker puts a driver in that nobody has confirmed.
const dotFor = (u: TrackUnit, unconfirmed?: Set<string>) => (unconfirmed?.has(u.id) ? "#ef4444" : null);
const loadedText = (segs?: StripSeg[]) => !!segs?.some((g) => g.kind === "loaded");

function Name({ children }: { children: React.ReactNode }) {
  return <div style={{ fontSize: 17, fontWeight: 900, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{children}</div>;
}

function StatusLine({ u }: { u: TrackUnit }) {
  // The dot carries the status; the detail (Maintenance, Parked…) is in the unit's own screen.
  void u;
  return null;
}

function statusText(u: TrackUnit, holderInitials: string, mine: boolean, lastBy?: Record<string, string>): { text: string; color: string } | null {
  const abnormal = !!u.statusCode && u.statusCode !== "in_use";
  const label = abnormal ? fleetStatusLabel(u.statusCode ?? "") : holderInitials || mine || u.statusCode === "in_use" ? "In Use" : "";
  const ini = mine ? "Me" : holderInitials || lastBy?.[u.id] || "";
  const text = label ? (ini ? `${ini} - ${label}` : label) : ini;
  return text ? { text, color: abnormal ? fleetStatusColor(u.statusCode ?? "") : "rgba(255,255,255,0.7)" } : null;
}

export function EquipmentBoard(p: Props) {
  const { rows } = p;
  const fresh = !!p.codes;
  const small = (text: string, color: string) => <div style={{ fontSize: 12, fontWeight: 800, marginTop: 3, color, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{text}</div>;
  const codeLine = (id: string) => (p.codes?.[id]?.length ? <div style={{ marginTop: 3, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}><PlanLine letter="" detail={false} comps={p.codes![id]} /></div> : null);
  const isMine = (truckId: string, trailerId: string) => !!p.mine && p.mine.truckId === truckId && p.mine.trailerId === trailerId;

  return (
    <div>
      {rows.combos.length > 0 && (
        <>
          <div style={{ ...header, textAlign: "left" }}>Combos · {rows.combos.length}</div>
          <div style={{ display: "grid", gap: 8 }}>
            {rows.combos.map((c) => {
              const holder = p.claimedByCombo[c.comboId] ?? null;
              const tl = truckLine({
                statusLabel: null,
                statusCode: null, claimedBy: holder, initials: holder ? p.initials[holder] ?? "" : "",
              });
              const segs = p.strips?.[c.trailer.id];
              const mine = isMine(c.truck.id, c.trailer.id);
              const tile = { ...tileBase, ...(mine ? tileMine : {}) };
              return (
                <div key={c.comboId} role="button" tabIndex={0}
                  onClick={() => p.onCombo?.(c)}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); p.onCombo?.(c); } }}
                  style={{ display: "grid", gridTemplateColumns: "1fr 26px 1fr", alignItems: "stretch", cursor: "pointer" }}>
                  <Tile dot={dotFor(c.truck, p.unconfirmed)} style={tile as React.CSSProperties}>
                    <Name>{c.truck.name}</Name>
                    {fresh && (() => { const s = statusText(c.truck, holder ? p.initials[holder] ?? "" : "", mine, p.lastBy); return s ? small(s.text, s.color) : null; })()}
                    {!fresh && (tl.tone !== "none" || mine) && (
                      <div style={{ fontSize: 12, fontWeight: 800, marginTop: 3, color: tl.tone === "status" ? fleetStatusColor(c.truck.statusCode ?? "") : "rgba(255,255,255,0.6)" }}>
                        {/* The driver's own equipment reads "Mine"; everyone else's keeps In Use plus initials. */}
                        {tl.tone === "use" || (tl.tone === "none" && mine) ? (() => { const ini = mine ? "Me" : holder ? p.initials[holder] ?? "" : ""; const act = holder ? p.activity?.[holder] : null; return act ? `${ini}${ini ? " · " : ""}${act}` : ini ? `In Use · ${ini}` : "In Use"; })() : tl.text}
                      </div>
                    )}
                  </Tile>
                  <div aria-hidden style={{ alignSelf: "center", height: 2, background: "rgba(255,255,255,0.45)" }} />
                  <Tile dot={p.unconfirmed?.has(c.trailer.id) && !p.linked?.has(`${c.truck.id}|${c.trailer.id}`) ? "#ef4444" : null} style={tile as React.CSSProperties} strip={fresh ? undefined : segs}>
                    <Name>{c.trailer.name}</Name>
                    {fresh ? codeLine(c.trailer.id) : loadedText(segs) ? (
                      p.destByTrailer?.[c.trailer.id] ? <div style={{ fontSize: 12, fontWeight: 800, marginTop: 3, color: "rgba(255,255,255,0.7)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.destByTrailer[c.trailer.id]}</div> : p.lastPlaceByTrailer?.[c.trailer.id] ? <div style={{ fontSize: 14, fontWeight: 800, marginTop: 3, color: "rgba(255,255,255,0.75)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.lastPlaceByTrailer[c.trailer.id]}</div> : null
                    ) : p.lastPlaceByTrailer?.[c.trailer.id] ? <div style={{ fontSize: 14, fontWeight: 800, marginTop: 3, color: "rgba(255,255,255,0.75)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.lastPlaceByTrailer[c.trailer.id]}</div> : <StatusLine u={c.trailer} />}
                  </Tile>
                </div>
              );
            })}
          </div>
          {!p.combosOnly && <div style={{ height: 22 }} />}
        </>
      )}

      {!p.combosOnly && (
        <div style={{ display: "grid", gridTemplateColumns: p.only ? "1fr" : "1fr 1fr", gap: 20 }}>
          {p.only !== "trailer" && <div>
            <div style={header}>Trucks</div>
            <div style={{ display: "grid", gap: 8 }}>
              {rows.trucks.map((u) => {
                const lp = p.longPress?.(u);
                const mine = p.mine?.truckId === u.id;
                const pending = p.pendingId === u.id;
                return (
                  <Tile key={u.id} dot={dotFor(u, p.unconfirmed)} style={{ ...(mine ? tileMine : {}), ...(pending ? { border: "2px solid #fff", background: "rgba(255,255,255,0.14)" } : {}), cursor: "pointer" }}
                    onClick={() => { if (!lp || !lp.didFire()) p.onTruck?.(u); }} {...(lp?.handlers as object)}>
                    <Name>{u.name}</Name>
                    {fresh ? (() => { const s = statusText(u, "", mine, p.lastBy); return s ? small(s.text, s.color) : null; })() : <StatusLine u={u} />}
                  </Tile>
                );
              })}
              {p.canAdd && <div style={plus} onClick={p.onAddTruck}>+</div>}
            </div>
          </div>}
          {p.only !== "truck" && <div>
            <div style={header}>Trailers</div>
            <div style={{ display: "grid", gap: 8 }}>
              {rows.trailers.map((u) => {
                const lp = p.longPress?.(u);
                const mine = p.mine?.trailerId === u.id;
                const pending = p.pendingId === u.id;
                const segs = p.strips?.[u.id];
                return (
                  <Tile key={u.id} dot={dotFor(u, p.unconfirmed)} strip={fresh ? undefined : segs} style={{ ...(mine ? tileMine : {}), ...(pending ? { border: "2px solid #fff", background: "rgba(255,255,255,0.14)" } : {}), cursor: "pointer" }}
                    onClick={() => { if (!lp || !lp.didFire()) p.onTrailer?.(u); }} {...(lp?.handlers as object)}>
                    <Name>{u.name}</Name>
                    {fresh ? (() => {
                      // Initials, status and the compartments' products on ONE line.
                      const s = statusText(u, "", mine, p.lastBy);
                      const c = p.codes?.[u.id];
                      if (!s && !c?.length) return null;
                      return (
                        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "center", gap: 8, marginTop: 3, minWidth: 0 }}>
                          {s && <span style={{ fontSize: 12, fontWeight: 800, color: s.color, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>{s.text}</span>}
                          {c && c.length > 0 && <span style={{ flexShrink: 0, whiteSpace: "nowrap" }}><PlanLine letter="" detail={false} comps={c} /></span>}
                        </div>
                      );
                    })() : loadedText(segs) ? (p.destByTrailer?.[u.id] ? <div style={{ fontSize: 12, fontWeight: 800, marginTop: 3, color: "rgba(255,255,255,0.7)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.destByTrailer[u.id]}</div> : null)
                      : p.lastPlaceByTrailer?.[u.id] ? <div style={{ fontSize: 14, fontWeight: 800, marginTop: 3, color: "rgba(255,255,255,0.75)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.lastPlaceByTrailer[u.id]}</div> : <StatusLine u={u} />}
                  </Tile>
                );
              })}
              {p.canAdd && <div style={plus} onClick={p.onAddTrailer}>+</div>}
            </div>
          </div>}
        </div>
      )}

      {!p.loading && rows.combos.length + (p.combosOnly ? 0 : (p.only === "trailer" ? 0 : rows.trucks.length) + (p.only === "truck" ? 0 : rows.trailers.length)) === 0 && (
        <div style={{ fontSize: 14, color: MUTED, textAlign: "center", padding: "16px 0" }}>{p.emptyNote ?? "No equipment found."}</div>
      )}
    </div>
  );
}
