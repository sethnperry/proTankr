// lib/moves/moveEdits.ts
//
// A driver changing a planned move on the road: a different trailer, a different place, a note. Dispatch's plan is kept
// (original_plan, set once) and each change is logged with who, when, what and why. Pure.

import type { EmptyMoveRow } from "../trips/types.ts";

export type MoveEditable = Pick<EmptyMoveRow, "truck_id" | "trailer_id" | "from_place_id" | "from_text" | "to_place_id" | "to_text" | "planned_note">;
export type MoveChange = { field: "truck" | "trailer" | "from" | "to" | "note"; from: string | null; to: string | null };
export type MoveEditEntry = { at: string; by: string; reason: string | null; note: string | null; changes: MoveChange[]; cancelled?: boolean };
export type MoveNames = { truck: (id: string | null) => string | null; trailer: (id: string | null) => string | null; place: (id: string | null, text: string | null) => string | null };

export const MOVE_REASONS: { id: string; label: string }[] = [
  { id: "traffic", label: "Traffic" },
  { id: "closed", label: "Gate or site closed" },
  { id: "equipment", label: "Equipment problem" },
  { id: "dispatch", label: "Dispatch told me" },
  { id: "other", label: "Other" },
];
export const moveReasonLabel = (id: string | null) => MOVE_REASONS.find((r) => r.id === id)?.label ?? id ?? "";

const clean = (s: string | null | undefined) => (s ?? "").trim() || null;

export function diffMove(before: MoveEditable, after: MoveEditable, n: MoveNames): MoveChange[] {
  const out: MoveChange[] = [];
  if ((before.truck_id ?? null) !== (after.truck_id ?? null)) out.push({ field: "truck", from: n.truck(before.truck_id), to: n.truck(after.truck_id) });
  if ((before.trailer_id ?? null) !== (after.trailer_id ?? null)) out.push({ field: "trailer", from: n.trailer(before.trailer_id), to: n.trailer(after.trailer_id) });
  if ((before.from_place_id ?? null) !== (after.from_place_id ?? null) || clean(before.from_text) !== clean(after.from_text)) out.push({ field: "from", from: n.place(before.from_place_id, before.from_text), to: n.place(after.from_place_id, after.from_text) });
  if ((before.to_place_id ?? null) !== (after.to_place_id ?? null) || clean(before.to_text) !== clean(after.to_text)) out.push({ field: "to", from: n.place(before.to_place_id, before.to_text), to: n.place(after.to_place_id, after.to_text) });
  if (clean(before.planned_note) !== clean(after.planned_note)) out.push({ field: "note", from: clean(before.planned_note), to: clean(after.planned_note) });
  return out;
}

const FIELD_LABEL: Record<MoveChange["field"], string> = { truck: "Truck", trailer: "Trailer", from: "From", to: "To", note: "Note" };
/** "To: Dealership → Yard 2". */
export const changeText = (c: MoveChange) => `${FIELD_LABEL[c.field]}: ${c.from ?? "none"} → ${c.to ?? "none"}`;

/** The fields to write for a driver's edit, or null when nothing changed. Keeps the first plan, appends to the log. */
export function editPatch(row: EmptyMoveRow, after: MoveEditable, o: { by: string; atIso: string; reason: string | null; note: string | null; names: MoveNames }): Record<string, unknown> | null {
  const changes = diffMove(row, after, o.names);
  if (!changes.length) return null;
  const entry: MoveEditEntry = { at: o.atIso, by: o.by, reason: o.reason, note: clean(o.note), changes };
  return {
    move_id: row.move_id,
    truck_id: after.truck_id ?? null, trailer_id: after.trailer_id ?? null,
    from_place_id: after.from_place_id ?? null, from_text: clean(after.from_text),
    to_place_id: after.to_place_id ?? null, to_text: clean(after.to_text),
    planned_note: clean(after.planned_note),
    original_plan: row.original_plan ?? {
      truck_id: row.truck_id, trailer_id: row.trailer_id, from_place_id: row.from_place_id, from_text: row.from_text, to_place_id: row.to_place_id, to_text: row.to_text, planned_note: row.planned_note,
      truck: o.names.truck(row.truck_id), trailer: o.names.trailer(row.trailer_id), from: o.names.place(row.from_place_id, row.from_text), to: o.names.place(row.to_place_id, row.to_text),
    },
    edit_log: [...(row.edit_log ?? []), entry],
    last_edited_by: o.by, last_edited_at: o.atIso,
  };
}

/** Cancelling a planned move keeps it on the record: it ends at once with no distance, and the log says who and why. */
export function cancelMovePatch(row: EmptyMoveRow, o: { by: string; atIso: string; reason: string | null; note: string | null }): Record<string, unknown> {
  const entry: MoveEditEntry = { at: o.atIso, by: o.by, reason: o.reason, note: clean(o.note), changes: [], cancelled: true };
  return { move_id: row.move_id, dispatched: false, ended_at: o.atIso, end_miles: null, billable: false, notes: "Cancelled", edit_log: [...(row.edit_log ?? []), entry], last_edited_by: o.by, last_edited_at: o.atIso };
}

/** Lines for dispatch: "Changed by the driver at 6:42 PM · Gate or site closed" then each change. */
export function editSummary(log: MoveEditEntry[] | null | undefined, timeFmt: (iso: string) => string): string[] {
  const out: string[] = [];
  for (const e of log ?? []) {
    out.push(`${e.cancelled ? "Cancelled by the driver" : "Changed by the driver"} at ${timeFmt(e.at)}${e.reason ? ` · ${moveReasonLabel(e.reason)}` : ""}${e.note ? ` · "${e.note}"` : ""}`);
    for (const c of e.changes ?? []) out.push(`   ${changeText(c)}`);
  }
  return out;
}
