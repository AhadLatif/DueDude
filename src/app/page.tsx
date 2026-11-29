import { redirect } from "next/navigation";
import { getOptionalAuthRead } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getOptionalAuthRead();

  if (user) {
    redirect("/dashboard");
  }

  redirect("/login");
}
