"use client";
// app/superadmin/TasksModal.tsx
//
// Tasks: open ones, soonest first, with overdue in red. Add one (optionally linked to an account), tick it off when done.

import React, { useState } from "react";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { useDashLook } from "@/app/planner/home/dashLook";
import type { useCrm } from "@/lib/platform/usePlatform";

export function TasksModal({ open, onClose, crm }: { open: boolean; onClose: () => void; crm: ReturnType<typeof useCrm> }) {
  const L = useDashLook();
  const [title, setTitle] = useState(""), [due, setDue] = useState(""), [err, setErr] = useState<string | null>(null);
  const names = new Map(crm.accounts.map((a) => [a.account_id, a.name] as [string, string]));
  const now = Date.now();
  const add = async () => {
    if (!title.trim()) return;
    const e = await crm.addTask(title, due ? new Date(due + "T09:00:00").toISOString() : null);
    if (e) setErr(e); else { setTitle(""); setDue(""); setErr(null); }
  };
  return (
    <FullscreenModal open={open} title="Tasks" onClose={onClose} footer={null}>
      <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void add()} placeholder="Add a task"
          style={{ flex: 1, minWidth: 0, padding: "10px 12px", fontSize: 15, color: "#fff", background: "rgba(255,255,255,0.05)", border: `1px solid ${L.hairline}`, borderRadius: 2 }} />
        <input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due" style={{ width: 140, padding: "10px 8px", fontSize: 14, color: "#fff", background: "rgba(255,255,255,0.05)", border: `1px solid ${L.hairline}`, borderRadius: 2 }} />
        <button type="button" onClick={() => void add()} style={{ padding: "10px 16px", border: "none", background: "#fff", color: "#000", fontWeight: 800, cursor: "pointer", borderRadius: 2 }}>Add</button>
      </div>
      {err && <div style={{ color: "#f87171", fontSize: 13, marginBottom: 8 }}>{err}</div>}
      {crm.tasks.length === 0 && <div style={{ fontSize: 14, color: L.muted }}>Nothing to do.</div>}
      {crm.tasks.map((t) => {
        const late = !!t.due_at && Date.parse(t.due_at) < now;
        return (
          <button key={t.task_id} type="button" className="dash-press" onClick={() => void crm.doneTask(t.task_id)} aria-label={`Done: ${t.title}`}
            style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "11px 14px", marginBottom: 6, border: `1px solid ${late ? "rgba(248,113,113,0.6)" : L.hairline}`, background: "rgba(255,255,255,0.04)", color: "#fff", textAlign: "left", cursor: "pointer", borderRadius: 2 }}>
            <span aria-hidden style={{ width: 16, height: 16, border: `1px solid ${L.muted}`, flexShrink: 0 }} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", fontSize: 14, fontWeight: 700 }}>{t.title}</span>
              {t.account_id && <span style={{ display: "block", fontSize: 12, color: L.muted }}>{names.get(t.account_id) ?? "Account"}</span>}
            </span>
            <span style={{ fontSize: 12, color: late ? "#f87171" : L.muted }}>{t.due_at ? new Date(t.due_at).toLocaleDateString("en-US", { month: "numeric", day: "numeric" }) : "No date"}</span>
          </button>
        );
      })}
    </FullscreenModal>
  );
}
