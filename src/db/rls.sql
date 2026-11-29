-- Lock down every public table by turning on RLS without adding any policies (default-deny).
-- Since Supabase Auth needs the project URL and publishable key in the browser, leaving RLS off
-- would let anyone query or edit tables directly through PostgREST (/rest/v1/*).
-- Drizzle connects on the server as the DB owner (which bypasses RLS), so app queries keep working
-- normally behind our server-side auth checks.

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_splits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlements ENABLE ROW LEVEL SECURITY;

