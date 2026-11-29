import "dotenv/config";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("Missing DATABASE_URL in .env");
  }

  const sqlClient = postgres(databaseUrl, { prepare: false, max: 1 });
  try {
    const rlsSql = readFileSync(resolve(process.cwd(), "src/db/rls.sql"), "utf8");
    await sqlClient.unsafe(rlsSql);

    // Double-check pg_class and pg_policies after running rls.sql so we fail loudly if a
    // public table missed RLS or accidentally has a permissive policy attached.
    const status = await sqlClient`
      SELECT c.relname AS table_name,
             c.relrowsecurity AS rls_enabled,
             COUNT(p.policyname)::int AS policy_count
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      LEFT JOIN pg_policies p ON p.schemaname = n.nspname AND p.tablename = c.relname
      WHERE n.nspname = 'public'
        AND c.relkind = 'r'
        AND c.relname IN (
          'users',
          'groups',
          'group_members',
          'group_invites',
          'expenses',
          'expense_splits',
          'settlements'
        )
      GROUP BY c.relname, c.relrowsecurity
      ORDER BY c.relname;
    `;

    console.table(status);

    if (status.length !== 7 || status.some((row) => !row.rls_enabled || row.policy_count !== 0)) {
      throw new Error("Default-Deny RLS verification failed: expected 7 tables with rls_enabled=true and policy_count=0.");
    }
  } finally {
    await sqlClient.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

