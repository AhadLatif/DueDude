import { DemoGroupWorkspaceClient } from "@/components/demo/DemoGroupWorkspaceClient";
import type { GroupTabKey } from "@/components/groups/GroupWorkspaceClient";
import { getAppBaseUrl } from "@/lib/supabase/env";

interface DemoGroupPageProps {
  params: Promise<{
    id: string;
  }>;
  searchParams: Promise<{
    tab?: string;
  }>;
}

function resolveTab(rawTab: string | undefined): GroupTabKey {
  if (rawTab === "history") return "history";
  if (rawTab === "members") return "members";
  if (rawTab === "settings") return "settings";
  return "balances";
}

export default async function DemoGroupPage({
  params,
  searchParams,
}: DemoGroupPageProps) {
  const { id } = await params;
  const { tab } = await searchParams;

  return (
    <DemoGroupWorkspaceClient
      groupId={id}
      initialTab={resolveTab(tab)}
      appBaseUrl={getAppBaseUrl()}
    />
  );
}

