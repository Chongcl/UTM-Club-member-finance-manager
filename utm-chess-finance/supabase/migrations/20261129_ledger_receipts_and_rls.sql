-- ClubSync Financial Sheet Receipts & RLS Policy Migration
-- Idempotent & safe to re-run in Supabase Dashboard -> SQL Editor.

-- 1. Ensure required columns exist on public.ledger_entries
ALTER TABLE IF EXISTS public.ledger_entries
  ADD COLUMN IF NOT EXISTS category text DEFAULT '',
  ADD COLUMN IF NOT EXISTS entry_date date DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS person_in_charge text DEFAULT '',
  ADD COLUMN IF NOT EXISTS notes text DEFAULT '',
  ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS event_name text DEFAULT 'General Club Fund',
  ADD COLUMN IF NOT EXISTS account_type text DEFAULT 'Bank',
  ADD COLUMN IF NOT EXISTS attachment_url text DEFAULT '',
  ADD COLUMN IF NOT EXISTS attachment_name text DEFAULT '',
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS deleted_by text NULL;

UPDATE public.ledger_entries
SET account_type = 'Bank'
WHERE account_type IS NULL;

-- 2. Ensure admin helper exists for RLS policies
CREATE OR REPLACE FUNCTION public.current_user_is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = auth.uid() AND role IN ('treasurer', 'owner')
  );
$$;

-- 3. Enable RLS and replace policies on public.ledger_entries
ALTER TABLE IF EXISTS public.ledger_entries ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  v_pol record;
BEGIN
  FOR v_pol IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'ledger_entries'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.ledger_entries', v_pol.policyname);
  END LOOP;
END;
$$;

CREATE POLICY "ledger_entries_select_admins"
  ON public.ledger_entries
  FOR SELECT
  TO authenticated
  USING (public.current_user_is_admin());

CREATE POLICY "ledger_entries_insert_finance_admins"
  ON public.ledger_entries
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.users u
      WHERE u.id = auth.uid()
        AND (
          u.role = 'owner'
          OR (
            u.role = 'treasurer'
            AND (
              COALESCE((u.admin_permissions->>'can_manage_finance')::boolean, false)
              OR COALESCE((u.admin_permissions->>'can_manage_claims_fees')::boolean, false)
            )
          )
        )
    )
  );

CREATE POLICY "ledger_entries_update_finance_admins"
  ON public.ledger_entries
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.users u
      WHERE u.id = auth.uid()
        AND (
          u.role = 'owner'
          OR (
            u.role = 'treasurer'
            AND (
              COALESCE((u.admin_permissions->>'can_manage_finance')::boolean, false)
              OR COALESCE((u.admin_permissions->>'can_manage_claims_fees')::boolean, false)
            )
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.users u
      WHERE u.id = auth.uid()
        AND (
          u.role = 'owner'
          OR (
            u.role = 'treasurer'
            AND (
              COALESCE((u.admin_permissions->>'can_manage_finance')::boolean, false)
              OR COALESCE((u.admin_permissions->>'can_manage_claims_fees')::boolean, false)
            )
          )
        )
    )
  );

CREATE POLICY "ledger_entries_delete_finance_admins"
  ON public.ledger_entries
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.users u
      WHERE u.id = auth.uid()
        AND (
          u.role = 'owner'
          OR (
            u.role = 'treasurer'
            AND (
              COALESCE((u.admin_permissions->>'can_manage_finance')::boolean, false)
              OR COALESCE((u.admin_permissions->>'can_manage_claims_fees')::boolean, false)
            )
          )
        )
    )
  );

-- 4. Refresh PostgREST schema cache so new columns apply immediately
NOTIFY pgrst, 'reload schema';
