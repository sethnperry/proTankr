// lib/expiry/fixRecords.ts
//
// Correcting an expiring record from the Expirations chip: read the record, and save a new date plus an optional
// document. Each kind writes where the rest of the app already reads it, so every screen agrees afterward:
//   credential  driver_licenses / driver_medical_cards / driver_twic_cards (the card's front photo is image_path)
//   badge       driver_port_ids (image_path)
//   permit      equipment_permits (documents go to equipment_attachments, the Binder's own store); a truck's typed-in
//               "other permit" is truck_other_permits (a date only).

import { supabase } from "@/lib/supabase/client";
import { uploadWalletPhoto } from "@/app/planner/components/wallet/walletPhoto";

export type CredentialKey = "license" | "hazmat" | "medical" | "twic";
export type FixTarget =
  | { kind: "credential"; which: CredentialKey }
  | { kind: "badge"; id: string }
  | { kind: "permit"; unit: "truck" | "trailer"; unitId: string; name: string };

export type FixCtx = { userId: string; companyId: string | null };
export type FixLoaded = {
  /** What it is, for the title. */
  title: string;
  date: string | null;
  hasDoc: boolean;
  /** Whether a document can be attached (a truck's typed-in other permit has no document store). */
  canUpload: boolean;
  /** PDFs allowed (permits) or photos only (the wallet cards). */
  acceptPdf: boolean;
  ref: Record<string, unknown>;
};

const CRED: Record<CredentialKey, { table: string; dateCol: string; title: string }> = {
  license: { table: "driver_licenses", dateCol: "expiration_date", title: "Driver license" },
  hazmat: { table: "driver_licenses", dateCol: "hazmat_expiration_date", title: "Hazmat endorsement" },
  medical: { table: "driver_medical_cards", dateCol: "expiration_date", title: "Medical card" },
  twic: { table: "driver_twic_cards", dateCol: "expiration_date", title: "TWIC card" },
};

export async function loadFix(t: FixTarget, ctx: FixCtx): Promise<FixLoaded | null> {
  if (t.kind === "credential") {
    const c = CRED[t.which];
    const { data } = await supabase.from(c.table).select(`id, ${c.dateCol}, image_path`).eq("user_id", ctx.userId).maybeSingle();
    if (!data) return null;
    const row = data as unknown as Record<string, string | null>;
    return { title: c.title, date: row[c.dateCol] ?? null, hasDoc: !!row.image_path, canUpload: true, acceptPdf: false, ref: { table: c.table, id: row.id, dateCol: c.dateCol } };
  }
  if (t.kind === "badge") {
    const { data } = await supabase.from("driver_port_ids").select("id, port_name, category, expiration_date, image_path").eq("id", t.id).maybeSingle();
    if (!data) return null;
    const r = data as unknown as { id: string; port_name: string; category: string | null; expiration_date: string | null; image_path: string | null };
    return { title: r.category ? `${r.port_name} (${r.category})` : r.port_name, date: r.expiration_date, hasDoc: !!r.image_path, canUpload: true, acceptPdf: false, ref: { table: "driver_port_ids", id: r.id, dateCol: "expiration_date" } };
  }
  // permit
  const col = t.unit === "truck" ? "truck_id" : "trailer_id";
  const { data } = await supabase.from("equipment_permits").select("equipment_permit_id, permit_type_id, expiration_date, permit_types(name)").eq(col, t.unitId);
  const rows = (data ?? []) as unknown as { equipment_permit_id: string; permit_type_id: string; expiration_date: string | null; permit_types: { name: string } | null }[];
  const hit = rows.find((r) => (r.permit_types?.name ?? "Permit") === t.name);
  if (hit) {
    const { data: docs } = await supabase.from("equipment_attachments").select("id").eq("equipment_id", t.unitId).eq("permit_type_id", hit.permit_type_id).limit(1);
    return { title: t.name, date: hit.expiration_date, hasDoc: (docs ?? []).length > 0, canUpload: !!ctx.companyId, acceptPdf: true, ref: { permit: true, permitId: hit.equipment_permit_id, typeId: hit.permit_type_id, unit: t.unit, unitId: t.unitId } };
  }
  if (t.unit === "truck") {
    const { data: o } = await supabase.from("truck_other_permits").select("permit_id, expiration_date").eq("truck_id", t.unitId).eq("label", t.name).maybeSingle();
    if (o) return { title: t.name, date: (o as { expiration_date: string | null }).expiration_date, hasDoc: false, canUpload: false, acceptPdf: false, ref: { other: true, id: (o as { permit_id: string }).permit_id } };
  }
  return null;
}

/** Saves the date and, when given, the document. Returns an error sentence, or null. */
export async function saveFix(t: FixTarget, loaded: FixLoaded, ctx: FixCtx, input: { date: string | null; file: File | null }): Promise<string | null> {
  try {
    const ref = loaded.ref as Record<string, any>;
    if (t.kind === "credential" || t.kind === "badge") {
      const patch: Record<string, unknown> = { [ref.dateCol]: input.date };
      if (input.file) {
        if (!ctx.companyId) return "Can't attach a photo right now.";
        patch.image_path = await uploadWalletPhoto(input.file, ctx.companyId, ctx.userId);
      }
      const { error } = await supabase.from(ref.table).update(patch).eq("id", ref.id);
      return error ? error.message : null;
    }
    if (ref.other) {
      const { error } = await supabase.from("truck_other_permits").update({ expiration_date: input.date }).eq("permit_id", ref.id);
      return error ? error.message : null;
    }
    const { error } = await supabase.from("equipment_permits").update({ expiration_date: input.date }).eq("equipment_permit_id", ref.permitId);
    if (error) return error.message;
    if (input.file && ctx.companyId) return await replacePermitDoc(t as Extract<FixTarget, { kind: "permit" }>, ref.typeId, ctx.companyId, input.file);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : "Couldn't save.";
  }
}

// Same store and shape the Binder uses (PermitRow.uploadFile): the new file is saved first, then the old pages go.
async function replacePermitDoc(t: Extract<FixTarget, { kind: "permit" }>, typeId: string, companyId: string, file: File): Promise<string | null> {
  const ext = file.name.split(".").pop() ?? "bin";
  const id = crypto.randomUUID();
  const path = `${companyId}/${t.unit}/${t.unitId}/permit_${typeId}/${id}.${ext}`;
  const up = await supabase.storage.from("equipment-docs").upload(path, file, { contentType: file.type, upsert: false });
  if (up.error) return up.error.message;
  const { data: old } = await supabase.from("equipment_attachments").select("id, file_path").eq("equipment_id", t.unitId).eq("permit_type_id", typeId);
  const { data: { user } } = await supabase.auth.getUser();
  const ins = await supabase.from("equipment_attachments").insert({
    id, company_id: companyId, equipment_type: t.unit, equipment_id: t.unitId, category: typeId, category_label: t.name,
    permit_type_id: typeId, file_path: path, original_name: file.name, mime_type: file.type || "application/octet-stream", page_order: 0, uploaded_by: user?.id ?? null,
  });
  if (ins.error) { await supabase.storage.from("equipment-docs").remove([path]); return ins.error.message; }
  for (const o of (old ?? []) as { id: string; file_path: string }[]) {
    await supabase.storage.from("equipment-docs").remove([o.file_path]);
    await supabase.from("equipment_attachments").delete().eq("id", o.id);
  }
  return null;
}
