-- Mars Shift: Skema Database Penjadwalan Barista & Kitchen
-- Zona waktu operasional: Asia/Jakarta

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. ENUM TYPES
DO $$ BEGIN
  CREATE TYPE division_type AS ENUM ('bar', 'kitchen');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE app_role_type AS ENUM ('captain_bar', 'head_chef', 'staf');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE schedule_status_type AS ENUM ('draft', 'published');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE lock_source_type AS ENUM ('none', 'manual', 'approved_leave');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE leave_status_type AS ENUM ('menunggu', 'disetujui', 'ditolak');
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- 2. STAFF MEMBERS & ALIASES
CREATE TABLE IF NOT EXISTS public.staff_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  division division_type NOT NULL,
  position TEXT NOT NULL,
  app_role app_role_type NOT NULL DEFAULT 'staf',
  is_leader BOOLEAN NOT NULL DEFAULT false,
  badge_color TEXT NOT NULL DEFAULT '#B4492D',
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('Asia/Jakarta', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('Asia/Jakarta', now())
);

CREATE TABLE IF NOT EXISTS public.staff_aliases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id UUID NOT NULL REFERENCES public.staff_members(id) ON DELETE CASCADE,
  alias_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('Asia/Jakarta', now())
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_aliases_lower ON public.staff_aliases (lower(alias_name));

-- 3. SHIFT CODES & DIVISION RULES
CREATE TABLE IF NOT EXISTS public.shift_codes (
  code TEXT PRIMARY KEY,
  display_label TEXT NOT NULL,
  is_off BOOLEAN NOT NULL DEFAULT false,
  is_split BOOLEAN NOT NULL DEFAULT false,
  is_mid_extra BOOLEAN NOT NULL DEFAULT false,
  counts_as_morning BOOLEAN NOT NULL DEFAULT false,
  counts_as_evening BOOLEAN NOT NULL DEFAULT false,
  is_closing BOOLEAN NOT NULL DEFAULT false,
  sessions JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_hours NUMERIC(4,2) NOT NULL DEFAULT 0,
  color_hex TEXT NOT NULL DEFAULT '#7BA7A0',
  aliases TEXT[] NOT NULL DEFAULT '{}',
  sort_order INT NOT NULL DEFAULT 0,
  updated_by UUID REFERENCES public.staff_members(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('Asia/Jakarta', now())
);

CREATE TABLE IF NOT EXISTS public.division_rules (
  division division_type PRIMARY KEY,
  leave_deadline_days_before INT NOT NULL DEFAULT 3,
  max_weekly_hour_diff NUMERIC(4,2) NOT NULL DEFAULT 2.0,
  closing_time TEXT NOT NULL DEFAULT '23:00',
  min_rules JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by UUID REFERENCES public.staff_members(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('Asia/Jakarta', now())
);

-- 4. WEEKLY SCHEDULES & ASSIGNMENTS
CREATE TABLE IF NOT EXISTS public.weekly_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  division division_type NOT NULL,
  week_start DATE NOT NULL,
  status schedule_status_type NOT NULL DEFAULT 'draft',
  published_at TIMESTAMPTZ,
  published_by UUID REFERENCES public.staff_members(id) ON DELETE SET NULL,
  generation_mode TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('Asia/Jakarta', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('Asia/Jakarta', now()),
  UNIQUE (division, week_start)
);

CREATE TABLE IF NOT EXISTS public.shift_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  weekly_schedule_id UUID NOT NULL REFERENCES public.weekly_schedules(id) ON DELETE CASCADE,
  staff_id UUID NOT NULL REFERENCES public.staff_members(id) ON DELETE RESTRICT,
  work_date DATE NOT NULL,
  shift_code TEXT NOT NULL REFERENCES public.shift_codes(code) ON UPDATE CASCADE,
  lock_source lock_source_type NOT NULL DEFAULT 'none',
  notes TEXT,
  updated_by UUID REFERENCES public.staff_members(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('Asia/Jakarta', now()),
  UNIQUE (weekly_schedule_id, staff_id, work_date)
);

CREATE INDEX IF NOT EXISTS idx_shift_assignments_date ON public.shift_assignments(work_date);
CREATE INDEX IF NOT EXISTS idx_shift_assignments_staff ON public.shift_assignments(staff_id, work_date);

-- 5. CHANGE LOGS (UNDO & AUDIT TRAIL)
CREATE TABLE IF NOT EXISTS public.schedule_change_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  weekly_schedule_id UUID NOT NULL REFERENCES public.weekly_schedules(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL DEFAULT gen_random_uuid(),
  action_type TEXT NOT NULL,
  changes JSONB NOT NULL DEFAULT '[]'::jsonb,
  summary_text TEXT NOT NULL,
  actor_id UUID REFERENCES public.staff_members(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. WEEKLY TEMPLATES
CREATE TABLE IF NOT EXISTS public.schedule_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  division division_type NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES public.staff_members(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.schedule_template_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id UUID NOT NULL REFERENCES public.schedule_templates(id) ON DELETE CASCADE,
  staff_id UUID REFERENCES public.staff_members(id) ON DELETE SET NULL,
  slot_index INT NOT NULL,
  day_of_week INT NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  shift_code TEXT NOT NULL REFERENCES public.shift_codes(code) ON UPDATE CASCADE
);

-- 7. LEAVE REQUESTS
CREATE TABLE IF NOT EXISTS public.leave_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id UUID NOT NULL REFERENCES public.staff_members(id) ON DELETE CASCADE,
  division division_type NOT NULL,
  leave_date DATE NOT NULL,
  reason TEXT NOT NULL,
  status leave_status_type NOT NULL DEFAULT 'menunggu',
  has_conflict BOOLEAN NOT NULL DEFAULT false,
  conflict_note TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_by UUID REFERENCES public.staff_members(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_note TEXT
);
CREATE INDEX IF NOT EXISTS idx_leave_requests_date ON public.leave_requests(division, leave_date);

-- 8. IMPORT BATCHES
CREATE TABLE IF NOT EXISTS public.schedule_import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  division division_type NOT NULL,
  file_name TEXT NOT NULL,
  week_start DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'preview',
  unknown_codes_mapping JSONB NOT NULL DEFAULT '{}'::jsonb,
  issues JSONB NOT NULL DEFAULT '[]'::jsonb,
  uploaded_by UUID REFERENCES public.staff_members(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ==========================================
-- ROW LEVEL SECURITY (RLS)
-- ==========================================
CREATE OR REPLACE FUNCTION public.current_staff_record()
RETURNS public.staff_members
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT * FROM public.staff_members WHERE auth_user_id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_planner_for(target_div division_type)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.staff_members s
    WHERE s.auth_user_id = auth.uid()
      AND s.is_active = true
      AND (
        (target_div = 'bar' AND s.app_role = 'captain_bar')
        OR (target_div = 'kitchen' AND s.app_role = 'head_chef')
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_any_planner()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.staff_members s
    WHERE s.auth_user_id = auth.uid()
      AND s.is_active = true
      AND s.app_role IN ('captain_bar', 'head_chef')
  );
$$;

ALTER TABLE public.staff_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shift_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.division_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weekly_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shift_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedule_change_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedule_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedule_template_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedule_import_batches ENABLE ROW LEVEL SECURITY;

-- staff_members: semua staf terautentikasi bisa membaca; planner kelola divisinya
CREATE POLICY "staff_read_all" ON public.staff_members FOR SELECT TO authenticated USING (true);
CREATE POLICY "staff_manage_own_div" ON public.staff_members FOR ALL TO authenticated
  USING (public.is_planner_for(division))
  WITH CHECK (public.is_planner_for(division));

CREATE POLICY "aliases_read" ON public.staff_aliases FOR SELECT TO authenticated USING (true);
CREATE POLICY "aliases_manage" ON public.staff_aliases FOR ALL TO authenticated
  USING (public.is_any_planner()) WITH CHECK (public.is_any_planner());

-- shift_codes & division_rules: dibaca semua, diubah oleh Captain Bar / Head Chef
CREATE POLICY "shift_codes_read" ON public.shift_codes FOR SELECT TO authenticated USING (true);
CREATE POLICY "shift_codes_manage" ON public.shift_codes FOR ALL TO authenticated
  USING (public.is_any_planner()) WITH CHECK (public.is_any_planner());

CREATE POLICY "rules_read" ON public.division_rules FOR SELECT TO authenticated USING (true);
CREATE POLICY "rules_manage" ON public.division_rules FOR ALL TO authenticated
  USING (public.is_planner_for(division)) WITH CHECK (public.is_planner_for(division));

-- weekly_schedules: Staf HANYA melihat jadwal 'published'. Planner melihat & mengubah divisinya.
CREATE POLICY "schedules_read" ON public.weekly_schedules FOR SELECT TO authenticated
  USING (status = 'published' OR public.is_planner_for(division));
CREATE POLICY "schedules_write" ON public.weekly_schedules FOR ALL TO authenticated
  USING (public.is_planner_for(division)) WITH CHECK (public.is_planner_for(division));

-- shift_assignments: Staf HANYA melihat isi jadwal yang header-nya 'published'.
CREATE POLICY "assignments_read" ON public.shift_assignments FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.weekly_schedules ws
      WHERE ws.id = weekly_schedule_id
        AND (ws.status = 'published' OR public.is_planner_for(ws.division))
    )
  );
CREATE POLICY "assignments_write" ON public.shift_assignments FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.weekly_schedules ws
      WHERE ws.id = weekly_schedule_id AND public.is_planner_for(ws.division)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.weekly_schedules ws
      WHERE ws.id = weekly_schedule_id AND public.is_planner_for(ws.division)
    )
  );

-- schedule_change_logs: hanya planner divisi terkait
CREATE POLICY "logs_read_write" ON public.schedule_change_logs FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.weekly_schedules ws
      WHERE ws.id = weekly_schedule_id AND public.is_planner_for(ws.division)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.weekly_schedules ws
      WHERE ws.id = weekly_schedule_id AND public.is_planner_for(ws.division)
    )
  );

-- templates: hanya planner divisi
CREATE POLICY "templates_manage" ON public.schedule_templates FOR ALL TO authenticated
  USING (public.is_planner_for(division)) WITH CHECK (public.is_planner_for(division));
CREATE POLICY "template_items_manage" ON public.schedule_template_items FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.schedule_templates t
      WHERE t.id = template_id AND public.is_planner_for(t.division)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.schedule_templates t
      WHERE t.id = template_id AND public.is_planner_for(t.division)
    )
  );

-- leave_requests: staf bisa baca & ajukan miliknya; planner bisa baca & review seluruh divisinya
CREATE POLICY "leave_read" ON public.leave_requests FOR SELECT TO authenticated
  USING (
    staff_id = (SELECT id FROM public.staff_members WHERE auth_user_id = auth.uid() LIMIT 1)
    OR public.is_planner_for(division)
  );
CREATE POLICY "leave_insert_self" ON public.leave_requests FOR INSERT TO authenticated
  WITH CHECK (
    staff_id = (SELECT id FROM public.staff_members WHERE auth_user_id = auth.uid() LIMIT 1)
  );
CREATE POLICY "leave_update_planner" ON public.leave_requests FOR UPDATE TO authenticated
  USING (public.is_planner_for(division)) WITH CHECK (public.is_planner_for(division));

-- import_batches: hanya planner divisi
CREATE POLICY "imports_manage" ON public.schedule_import_batches FOR ALL TO authenticated
  USING (public.is_planner_for(division)) WITH CHECK (public.is_planner_for(division));
