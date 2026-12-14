// lib/petition/pushText.ts
// The wording of the owner's petition push. No imports, so it can be tested on its own.

export function petitionPushText(name: string, shift: string | null, total: number): { title: string; body: string } {
  const first = name.trim().split(/\s+/)[0] || "Someone";
  return { title: "New petition signature", body: `${first}${shift ? ` (${shift} shift)` : ""} signed. ${total} signature${total === 1 ? "" : "s"} now.` };
}

export function pilotPendingPushText(name: string): { title: string; body: string } {
  const first = name.trim().split(/\s+/)[0] || "A driver";
  return { title: "Pilot driver waiting for approval", body: `${first} asked for the app. Approve them in the Dash to give them Gemini's equipment.` };
}
