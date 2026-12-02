// lib/pilot/code.ts
// Pilot codes: short, upper case, no look-alike characters (0/O, 1/I), so one read off a text message works.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function normalizeCode(raw: string | null | undefined): string {
  return String(raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
}

export function newPilotCode(rand: () => number = Math.random, length = 8): string {
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[Math.floor(rand() * ALPHABET.length)];
  return out;
}

/** A code can be used when it is active and not revoked. */
export function codeUsable(c: { active: boolean; revoked_at: string | null } | null | undefined): boolean {
  return !!c && c.active && !c.revoked_at;
}
