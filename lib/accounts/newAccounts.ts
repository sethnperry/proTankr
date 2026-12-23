// lib/accounts/newAccounts.ts
// How a new account reads to the owner: what kind it is, whether it is a real login yet, and the push wording.
// No imports, so it can be tested on its own.

export type NewAccount = {
  user_id: string; created_at: string; email: string | null; confirmed: boolean; last_sign_in_at: string | null;
  name: string | null; companies: string | null; kind: string;
};

/** One short line saying what this account is: "Driver at Gemini" / "No company yet · never signed in". */
export function accountState(a: Pick<NewAccount, "confirmed" | "last_sign_in_at" | "companies">): string {
  const parts: string[] = [];
  parts.push(a.companies ? a.companies : "No company yet");
  if (!a.last_sign_in_at) parts.push(a.confirmed ? "never signed in" : "never confirmed, never signed in");
  return parts.join(" · ");
}

export function newAccountPushText(a: NewAccount): { title: string; body: string } {
  const who = a.name?.trim() || a.email || "Someone";
  const how = a.kind === "invited" ? "Invited" : a.kind === "pilot" ? "Pilot driver" : "Signed up";
  return { title: `New account · ${how}`, body: `${who}${a.name && a.email ? ` (${a.email})` : ""}. ${accountState(a)}.` };
}
