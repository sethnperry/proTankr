"use client";
// app/superadmin/AccountSheet.tsx
//
// One account: its stage, seats and expected monthly figure, who sourced it, when to follow up, its contacts (each with a
// tracked deck link), a log of calls, emails and notes, and its tasks. Edits save as you go and leave an audit line.

import React, { useEffect, useState } from "react";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { useDashLook } from "@/app/planner/home/dashLook";
import { ACTIVITY_TYPES, STAGES, STAGE_LABEL, type Stage } from "@/lib/platform/crm";
import { useAccountDetail, type useCrm } from "@/lib/platform/usePlatform";

const DECKS = [["ProTankr_Overview.pdf", "Overview"], ["ProTankr_Driver_Walkthrough.pdf", "Driver walkthrough"]] as const;
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });

export function AccountSheet({ accountId, crm, onClose }: { accountId: string | null; crm: ReturnType<typeof useCrm>; onClose: () => void }) {
  const L = useDashLook();
  const a = crm.accounts.find((x) => x.account_id === accountId) ?? null;
  const { contacts, activities } = useAccountDetail(accountId);
  const [seats, setSeats] = useState(""), [mrr, setMrr] = useState(""), [notes, setNotes] = useState(""), [via, setVia] = useState(""), [next, setNext] = useState("");
  const [actType, setActType] = useState<string>("note"), [actText, setActText] = useState("");
  const [cName, setCName] = useState(""), [cEmail, setCEmail] = useState(""), [task, setTask] = useState(""), [taskDue, setTaskDue] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!a) return;
    setSeats(a.seats ? String(a.seats) : ""); setMrr(a.mrr_cents ? String(Math.round(a.mrr_cents / 100)) : ""); setNotes(a.notes ?? ""); setVia(a.sourced_by ?? ""); setNext(a.next_action_at?.slice(0, 10) ?? "");
    setMsg(null);
  }, [a?.account_id]); // eslint-disable-line react-hooks/exhaustive-deps
  const input: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: "9px 11px", fontSize: 15, color: "#fff", background: "rgba(255,255,255,0.05)", border: `1px solid ${L.hairline}`, borderRadius: 2 };
  const label: React.CSSProperties = { fontSize: 11, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: L.muted, margin: "14px 0 6px" };
  const chip = (on: boolean): React.CSSProperties => ({ border: `1px solid ${on ? "#fff" : L.hairline}`, background: on ? "#fff" : "transparent", color: on ? "#000" : "#fff", padding: "8px 11px", fontSize: 12, fontWeight: 800, cursor: "pointer", borderRadius: 2 });
  const save = async (patch: object) => { const e = await crm.saveAccount(a!.account_id, patch as any); setMsg(e); };
  const link = (c: string, f: string) => `${location.origin}/api/walk?f=${f}&c=${c}`;
  const myTasks = crm.tasks.filter((t) => t.account_id === accountId);
  return (
    <FullscreenModal open={!!a} title={a?.name ?? ""} onClose={onClose} footer={null}>
      {a && (
        <div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {STAGES.map((s) => <button key={s} type="button" onClick={() => void crm.changeStage(a, s as Stage)} style={chip(a.stage === s)}>{STAGE_LABEL[s]}</button>)}
          </div>
          <div style={label}>Deal</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <input inputMode="numeric" value={seats} onChange={(e) => setSeats(e.target.value.replace(/\D/g, ""))} onBlur={() => void save({ seats: Number(seats) || 0 })} placeholder="Seats" style={input} />
            <input inputMode="numeric" value={mrr} onChange={(e) => setMrr(e.target.value.replace(/\D/g, ""))} onBlur={() => void save({ mrr_cents: (Number(mrr) || 0) * 100 })} placeholder="$ / month (blank = from seats)" style={input} />
            <input value={via} onChange={(e) => setVia(e.target.value)} onBlur={() => void save({ sourced_by: via.trim() || null })} placeholder="Sourced by" style={input} />
            <input type="date" value={next} onChange={(e) => { setNext(e.target.value); void save({ next_action_at: e.target.value ? new Date(e.target.value + "T09:00:00").toISOString() : null }); }} style={input} aria-label="Next action" />
          </div>
          <textarea value={notes} rows={3} onChange={(e) => setNotes(e.target.value)} onBlur={() => void save({ notes })} placeholder="Notes" style={{ ...input, marginTop: 8, resize: "none", fontFamily: "inherit" }} />
          {msg && <div style={{ color: "#f87171", fontSize: 12, marginTop: 4 }}>{msg}</div>}

          <div style={label}>Contacts</div>
          {contacts.map((c) => (
            <div key={c.contact_id} style={{ ...L.secondary, padding: "9px 12px", marginBottom: 6 }}>
              <div style={{ fontWeight: 800, fontSize: 14 }}>{c.name}{c.role ? ` · ${c.role}` : ""}</div>
              <div style={{ fontSize: 12, color: L.muted }}>{[c.email, c.phone].filter(Boolean).join(" · ") || "No details"}</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                {DECKS.map(([f, name]) => <button key={f} type="button" onClick={() => void navigator.clipboard?.writeText(link(c.contact_id, f)).then(() => setMsg(`Copied the ${name} link for ${c.name}`))} style={chip(false)}>Copy {name} link</button>)}
              </div>
            </div>
          ))}
          <div style={{ display: "flex", gap: 6 }}>
            <input value={cName} onChange={(e) => setCName(e.target.value)} placeholder="Name" style={input} />
            <input value={cEmail} onChange={(e) => setCEmail(e.target.value)} placeholder="Email" inputMode="email" style={input} />
            <button type="button" onClick={async () => { if (!cName.trim()) return; const e = await crm.addContact({ account_id: a.account_id, name: cName.trim(), email: cEmail.trim() || null, role: null, phone: null }); if (!e) { setCName(""); setCEmail(""); } else setMsg(e); }} style={{ ...chip(true), flexShrink: 0 }}>Add</button>
          </div>

          <div style={label}>Tasks</div>
          {myTasks.map((t) => (
            <button key={t.task_id} type="button" onClick={() => void crm.doneTask(t.task_id)} style={{ ...L.secondary, display: "flex", gap: 10, width: "100%", padding: "9px 12px", marginBottom: 6, color: "#fff", textAlign: "left", cursor: "pointer" }}>
              <span aria-hidden style={{ width: 14, height: 14, border: `1px solid ${L.muted}`, flexShrink: 0, marginTop: 2 }} />
              <span style={{ flex: 1, fontSize: 14 }}>{t.title}</span><span style={{ fontSize: 12, color: L.muted }}>{t.due_at ? new Date(t.due_at).toLocaleDateString("en-US", { month: "numeric", day: "numeric" }) : ""}</span>
            </button>
          ))}
          <div style={{ display: "flex", gap: 6 }}>
            <input value={task} onChange={(e) => setTask(e.target.value)} placeholder="Follow up…" style={input} />
            <input type="date" value={taskDue} onChange={(e) => setTaskDue(e.target.value)} style={{ ...input, width: 140, flexShrink: 0 }} aria-label="Due" />
            <button type="button" onClick={async () => { if (!task.trim()) return; const e = await crm.addTask(task, taskDue ? new Date(taskDue + "T09:00:00").toISOString() : null, a.account_id); if (!e) { setTask(""); setTaskDue(""); } else setMsg(e); }} style={{ ...chip(true), flexShrink: 0 }}>Add</button>
          </div>

          <div style={label}>Log</div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>{ACTIVITY_TYPES.map((t) => <button key={t} type="button" onClick={() => setActType(t)} style={chip(actType === t)}>{t.replace("_", " ")}</button>)}</div>
          <div style={{ display: "flex", gap: 6 }}>
            <input value={actText} onChange={(e) => setActText(e.target.value)} placeholder="What happened?" style={input} />
            <button type="button" onClick={async () => { if (!actText.trim()) return; const e = await crm.addActivity(a.account_id, actType, actText.trim()); if (!e) setActText(""); else setMsg(e); }} style={{ ...chip(true), flexShrink: 0 }}>Log</button>
          </div>
          {activities.map((x) => (
            <div key={x.activity_id} style={{ fontSize: 13, padding: "7px 0", borderBottom: `1px solid ${L.hairline}` }}>
              <span style={{ color: L.muted }}>{when(x.at)} · {x.type.replace("_", " ")} · </span>{x.summary}
            </div>
          ))}
        </div>
      )}
    </FullscreenModal>
  );
}
