import { redirect } from "next/navigation";
import { getCurrentMember, hasSession, homeFor } from "@/lib/auth";

/** Entry point: send everyone to the right home for their role. */
export default async function Home() {
  const member = await getCurrentMember();
  if (member) redirect(homeFor(member.role));
  redirect((await hasSession()) ? "/no-access" : "/login");
}
