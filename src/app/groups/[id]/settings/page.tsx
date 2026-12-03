import { notFound, redirect } from "next/navigation";
import { uuidSchema } from "@/lib/validation";

interface GroupSettingsRedirectPageProps {
  params: Promise<{
    id: string;
  }>;
}

/**
 * Canonicalizes `/groups/[id]/settings` into the unified client-switched group workspace
 * (`/groups/[id]?tab=settings`) so switching between Balances, History, Members, and Settings
 * never triggers full cross-route page reloads.
 */
export default async function GroupSettingsRedirectPage({
  params,
}: GroupSettingsRedirectPageProps) {
  const { id } = await params;

  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    notFound();
  }

  redirect(`/groups/${parsedId.data}?tab=settings`);
}
