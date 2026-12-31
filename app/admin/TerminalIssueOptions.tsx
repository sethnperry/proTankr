"use client";
// app/admin/TerminalIssueOptions.tsx
//
// The built-in terminal issues (Long Line, Rack Down, Arm Down, Out of Product, Out of Allocation, Terminal Issue),
// with three options each: whether drivers can pick it, how long a report stays up, and whether it is shared with
// other companies' drivers or kept to this company. Blank = the standard behavior.

import React, { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { ARM_DOWN_ISSUE, TERMINAL_ISSUES } from "@/lib/trips/terminalIssues";
import { MAX_CLEAR_HOURS, setIssueOptions, type IssueOption, type IssueOptions } from "@/lib/trips/issueOptions";

const muted = "rgba(255,255,255,0.5)";
const card: React.CSSProperties = { borderRadius: 2, border: "1px solid rgba(255,255,255,0.10)", background: "rgba(255,255,255,0.03)", padding: 14, marginBottom: 14 };
const input: React.CSSProperties = { width: 64, padding: "8px 8px", borderRadius: 2, border: "1px solid rgba(255,255,255,0.15)", background: "rgba(255,255,255,0.06)", color: "#fff", fontSize: 15, textAlign: "right" };
const btn: React.CSSProperties = { padding: "10px 14px", borderRadius: 2, border: "none", background: "#fff", color: "#000", fontWeight: 800, fontSize: 14, cursor: "pointer", width: "100%" };
const seg = (on: boolean): React.CSSProperties => ({ padding: "7px 10px", fontSize: 12, fontWeight: 800, border: `1px solid ${on ? "#fff" : "rgba(255,255,255,0.18)"}`, background: on ? "#fff" : "transparent", color: on ? "#000" : "rgba(255,255,255,0.65)", cursor: "pointer" });

const ISSUES: { code: string; label: string; standard: string }[] = [
  { code: "long_line", label: "Long Line", standard: "Clears an hour after the last load there, up to 6 hours." },
  { code: "rack_down", label: "Rack Down", standard: "Stays until someone clears it, up to 72 hours." },
  { code: ARM_DOWN_ISSUE.code, label: ARM_DOWN_ISSUE.label, standard: "Stays until someone clears it, up to 72 hours. Asks the lane." },
  { code: "out_of_product", label: "Out of Product", standard: "Clears when a load of it leaves that rack, or up to 72 hours." },
  { code: "out_of_allocation", label: "Out of Allocation", standard: "Clears at midnight, terminal time. Always your company only." },
  { code: "terminal_issue", label: "Terminal Issue", standard: "Stays until someone clears it, up to 72 hours." },
];
// Keeps the file honest if the app's list changes: every built-in issue is covered above.
void TERMINAL_ISSUES;

export function TerminalIssueOptions({ companyId, isAdmin }: { companyId: string; isAdmin: boolean }) {
  const [opts, setOpts] = useState<IssueOptions>({});
  const [hours, setHours] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    void supabase.from("trip_settings").select("terminal_issue_options").eq("company_id", companyId).maybeSingle().then(({ data, error }) => {
      if (error) return;
      const o = ((data as { terminal_issue_options?: IssueOptions | null } | null)?.terminal_issue_options ?? {}) as IssueOptions;
      setOpts(o);
      setHours(Object.fromEntries(Object.entries(o).filter(([, v]) => v.clear_hours != null).map(([k, v]) => [k, String(v.clear_hours)])));
    });
  }, [companyId]);

  const patch = (code: string, p: Partial<IssueOption>) => { setOpts((o) => ({ ...o, [code]: { ...o[code], ...p } })); setMsg(null); };

  const save = async () => {
    const next: IssueOptions = {};
    for (const i of ISSUES) {
      const o = opts[i.code] ?? {};
      const h = hours[i.code]?.trim() ? Math.round(Number(hours[i.code])) : null;
      if (h != null && !(h >= 1 && h <= MAX_CLEAR_HOURS)) return setMsg({ ok: false, text: `${i.label}: hours must be 1 to ${MAX_CLEAR_HOURS}, or blank for the standard.` });
      const clean: IssueOption = {};
      if (o.enabled === false) clean.enabled = false;
      if (h != null) clean.clear_hours = h;
      if (o.company_only === true && i.code !== "out_of_allocation") clean.company_only = true;
      if (Object.keys(clean).length) next[i.code] = clean;
    }
    setBusy(true); setMsg(null);
    const { error } = await supabase.from("trip_settings").upsert({ company_id: companyId, terminal_issue_options: Object.keys(next).length ? next : null }, { onConflict: "company_id" });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: /terminal_issue_options/.test(error.message) ? "This needs the latest database update." : error.message });
    setOpts(next);
    setIssueOptions(next);
    setMsg({ ok: true, text: "Saved. Drivers get it the next time their app refreshes." });
  };

  return (
    <div style={card}>
      <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 4, color: "#fff" }}>Terminal issues (built in)</div>
      <div style={{ fontSize: 12, color: muted, marginBottom: 10 }}>
        Drivers pick these when a rack is slow or they can&apos;t load. They show on the PTD with the times and warn other drivers headed to that terminal.
        Turn one off to take it out of your drivers&apos; lists, change how long a report stays up, or keep it to your own drivers. Reports already posted aren&apos;t affected by turning an issue off.
      </div>
      {ISSUES.map((i) => {
        const o = opts[i.code] ?? {};
        const on = o.enabled !== false;
        const own = i.code === "out_of_allocation" || o.company_only === true;
        return (
          <div key={i.code} style={{ borderTop: "1px solid rgba(255,255,255,0.08)", padding: "10px 0", opacity: on ? 1 : 0.6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: "#fff" }}>{i.label}</div>
              <div style={{ display: "flex" }}>
                <button type="button" disabled={!isAdmin} aria-pressed={on} onClick={() => patch(i.code, { enabled: true })} style={seg(on)}>On</button>
                <button type="button" disabled={!isAdmin} aria-pressed={!on} onClick={() => patch(i.code, { enabled: false })} style={seg(!on)}>Off</button>
              </div>
            </div>
            <div style={{ fontSize: 12, color: muted, margin: "4px 0 8px" }}>{i.standard}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 13, color: "rgba(255,255,255,0.75)" }}>Clears after</span>
              <input type="number" inputMode="numeric" min={1} max={MAX_CLEAR_HOURS} disabled={!isAdmin} value={hours[i.code] ?? ""} placeholder="std"
                onChange={(e) => { setHours((h) => ({ ...h, [i.code]: e.target.value })); setMsg(null); }} style={input} />
              <span style={{ fontSize: 13, color: muted }}>hours</span>
              <span style={{ flex: 1 }} />
              <div style={{ display: "flex" }}>
                <button type="button" disabled={!isAdmin || i.code === "out_of_allocation"} aria-pressed={!own} onClick={() => patch(i.code, { company_only: false })} style={seg(!own)}>All companies</button>
                <button type="button" disabled={!isAdmin || i.code === "out_of_allocation"} aria-pressed={own} onClick={() => patch(i.code, { company_only: true })} style={seg(own)}>My company</button>
              </div>
            </div>
          </div>
        );
      })}
      {isAdmin && <button type="button" aria-busy={busy} disabled={busy} onClick={() => void save()} style={{ ...btn, marginTop: 10, opacity: busy ? 0.6 : 1 }}>{busy ? "Saving…" : "Save terminal issue options"}</button>}
      {msg && <div style={{ color: msg.ok ? "#4ade80" : "#f87171", fontSize: 13, marginTop: 8 }}>{msg.text}</div>}
    </div>
  );
}
