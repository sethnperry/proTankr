"use client";
// app/superadmin/QuikQSettingsCard.tsx
//
// The QuikQ launch target (platform_settings key "quikq_launch"): the Android package the fuel screen tries to open, and
// how long after the tap a return counts. Empty package turns the launch off (the screen shows "Open QuikQ, then come back").

import React, { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { DEFAULT_ANDROID_PACKAGE, DEFAULT_RETURN_WINDOW_MIN, DEFAULT_SCHEME, QUIKQ_SETTING_KEY, parseQuikQSettings } from "@/lib/fuel/quikq";

export function QuikQSettingsCard({ card, cardTitle, cardSub }: { card: React.CSSProperties; cardTitle: React.CSSProperties; cardSub: React.CSSProperties }) {
  const [pkg, setPkg] = useState(DEFAULT_ANDROID_PACKAGE);
  const [scheme, setScheme] = useState(DEFAULT_SCHEME);
  const [win, setWin] = useState(String(DEFAULT_RETURN_WINDOW_MIN));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    void supabase.from("platform_settings").select("value").eq("key", QUIKQ_SETTING_KEY).maybeSingle().then((r) => {
      if (!r.data) return;
      const s = parseQuikQSettings(r.data.value);
      setPkg(s.androidPackage);
      setScheme(s.scheme);
      setWin(String(s.returnWindowMin));
    });
  }, []);

  async function save() {
    setMsg(null);
    const value = { android_package: pkg.trim(), scheme: scheme.trim().toLowerCase(), return_window_min: Math.min(720, Math.max(1, parseInt(win, 10) || DEFAULT_RETURN_WINDOW_MIN)) };
    const { error } = await supabase.from("platform_settings").upsert({ key: QUIKQ_SETTING_KEY, value, updated_at: new Date().toISOString() });
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: "Saved." });
  }

  const field: React.CSSProperties = { padding: "8px 10px", fontSize: 16, color: "#fff", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 2 };
  return (
    <div style={card}>
      <div style={cardTitle}>QuikQ launch</div>
      <div style={cardSub}>The fuel screen tries to open QuikQ by this Android package, then shows the return sheet when the driver comes back. Leave the package empty to turn the launch off.</div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 8 }}>
        <div style={{ fontSize: 13 }}>Android package</div>
        <input value={pkg} onChange={(e) => setPkg(e.target.value)} autoCapitalize="none" autoCorrect="off" style={{ ...field, width: 200 }} />
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 8 }}>
        <div style={{ fontSize: 13 }}>Link scheme (opens the app when installed, the Play Store when not)</div>
        <input value={scheme} onChange={(e) => setScheme(e.target.value)} autoCapitalize="none" autoCorrect="off" style={{ ...field, width: 110 }} />
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 12 }}>
        <div style={{ fontSize: 13 }}>Return window (minutes)</div>
        <input inputMode="numeric" value={win} onChange={(e) => setWin(e.target.value.replace(/[^0-9]/g, ""))} style={{ ...field, width: 80, textAlign: "right" }} />
      </div>
      <button type="button" onClick={() => void save()} style={{ padding: "10px 16px", border: "none", borderRadius: 2, cursor: "pointer", fontSize: 13, fontWeight: 800, background: "#fff", color: "#000" }}>Save</button>
      {msg && <div style={{ fontSize: 12, color: msg.ok ? "#4ade80" : "#f87171", marginTop: 8 }}>{msg.text}</div>}
    </div>
  );
}
