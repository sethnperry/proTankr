// lib/petition/pushText.ts
// The wording of the owner's petition push. No imports, so it can be tested on its own.

export function petitionPushText(name: string, shift: string | null, total: number): { title: string; body: string } {
  const first = name.trim().split(/\s+/)[0] || "Someone";
  return { title: "New petition signature", body: `${first}${shift ? ` (${shift} shift)` : ""} signed. ${total} signature${total === 1 ? "" : "s"} now.` };
}
