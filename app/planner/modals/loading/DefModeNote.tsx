"use client";
// app/planner/modals/loading/DefModeNote.tsx
//
// The small fine print under a DEF entry: which way this terminal's BOL shows it, and the switch to the other.

export function DefModeNote({ mode, onSet }: { mode: "sg" | "api"; onSet: (m: "sg" | "api") => void }) {
  const toApi = mode === "sg";
  return (
    <button
      type="button"
      onClick={() => onSet(toApi ? "api" : "sg")}
      style={{ display: "block", margin: "10px auto 0", background: "none", border: "none", padding: 0, cursor: "pointer", color: "rgba(255,255,255,0.4)", fontSize: 11, textDecoration: "underline" }}
    >
      {toApi ? "This BOL shows API instead" : "This BOL shows specific gravity instead"}
    </button>
  );
}
