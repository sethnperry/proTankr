// app/sign/page.tsx: the earlier short link now goes to the petition at /pilot.
import { redirect } from "next/navigation";
export default function SignRedirect() { redirect("/pilot"); }
