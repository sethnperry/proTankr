// app/pilot/page.tsx: the old address now goes to the short petition link.
import { redirect } from "next/navigation";
export default function PilotRedirect() { redirect("/sign"); }
