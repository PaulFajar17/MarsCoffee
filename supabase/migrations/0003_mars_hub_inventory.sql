-- Mars Hub: Skema Tambahan Stok Opname, Gudang & Belanja, serta Matriks Hak Akses
-- Melanjutkan 0001_mars_shift_schema.sql tanpa mengubah struktur penjadwalan yang ada.

-- 1. PERLUAS APP ROLE DENGAN 'admin'
DO $$ BEGIN
  ALTER TYPE app_role_type ADD VALUE IF NOT EXISTS 'admin';
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- 2. ENUM TYPES BARU UNTUK INVENTORY & GUDANG
DO $$ BEGIN
  CREATE TYPE inventory_scope_type AS ENUM ('warehouse', 'bar', 'kitchen');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE stock_level_type AS ENUM ('central', 'prep', 'use');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE period_status_type AS ENUM ('open', 'closed');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE inventory_tx_type AS ENUM ('opening', 'in', 'out', 'waste', 'correction');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE approval_status_type AS ENUM ('approved', 'pending', 'rejected');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE transfer_status_type AS ENUM ('menunggu_diterima', 'diterima', 'ditolak');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE shopping_status_type AS ENUM ('perlu_dibeli', 'dipesan', 'diterima');
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- 3. HAK AKSES MODUL (DAPAT DIUBAH ADMIN)
CREATE TABLE IF NOT EXISTS public.module_permissions (
  app_role app_role_type NOT NULL,
  module_key TEXT NOT NULL CHECK (module_key IN (
    'jadwal', 'stok_bar', 'stok_kitchen', 'koreksi_approval', 'gudang_belanja', 'kelola_akses'
  )),
  is_allowed BOOLEAN NOT NULL DEFAULT false,
  updated_by UUID REFERENCES public.staff_members(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('Asia/Jakarta', now()),
  PRIMARY KEY (app_role, module_key)
);

-- 4. PERIODE STOK OPNAME
CREATE TABLE IF NOT EXISTS public.inventory_periods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  division division_type NOT NULL,
  name TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE,
  status period_status_type NOT NULL DEFAULT 'open',
  closed_by UUID REFERENCES public.staff_members(id) ON DELETE SET NULL,
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('Asia/Jakarta', now())
);
CREATE INDEX IF NOT EXISTS idx_inventory_periods_div ON public.inventory_periods(division, status);

-- 5. MASTER BARANG (GUDANG, BAR, KITCHEN)
CREATE TABLE IF NOT EXISTS public.inventory_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  scope inventory_scope_type NOT NULL,
  stock_level stock_level_type,
  category TEXT NOT NULL DEFAULT 'Umum',
  unit TEXT NOT NULL,
  unit_price NUMERIC(12,2) NOT NULL DEFAULT 0,
  container_name TEXT,
  container_tare_weight NUMERIC(10,3) NOT NULL DEFAULT 0,
  min_stock NUMERIC(12,3) NOT NULL DEFAULT 0,
  warehouse_item_id UUID REFERENCES public.inventory_items(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('Asia/Jakarta', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('Asia/Jakarta', now()),
  UNIQUE (scope, code)
);
CREATE INDEX IF NOT EXISTS idx_inventory_items_scope ON public.inventory_items(scope, stock_level);

-- 6. TRANSAKSI STOK OPNAME (APPEND-ONLY)
CREATE TABLE IF NOT EXISTS public.inventory_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  period_id UUID NOT NULL REFERENCES public.inventory_periods(id) ON DELETE RESTRICT,
  division division_type NOT NULL,
  item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE RESTRICT,
  tx_type inventory_tx_type NOT NULL,
  quantity NUMERIC(12,3) NOT NULL,
  gross_weight NUMERIC(12,3),
  tare_weight NUMERIC(12,3),
  reason TEXT,
  allow_negative_confirmed BOOLEAN NOT NULL DEFAULT false,
  source_transfer_id UUID,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT timezone('Asia/Jakarta', now()),
  recorded_by UUID REFERENCES public.staff_members(id) ON DELETE SET NULL,
  approval_status approval_status_type NOT NULL DEFAULT 'approved',
  approved_by UUID REFERENCES public.staff_members(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  rejection_reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_inv_tx_period_item ON public.inventory_transactions(period_id, item_id, recorded_at);

-- Trigger cegah penghapusan atau modifikasi nominal transaksi historis (hanya approval_status yang boleh berubah dari pending)
CREATE OR REPLACE FUNCTION public.prevent_inventory_tx_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Transaksi stok tidak boleh dihapus; catat entri koreksi baru.';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.quantity IS DISTINCT FROM NEW.quantity
       OR OLD.tx_type IS DISTINCT FROM NEW.tx_type
       OR OLD.item_id IS DISTINCT FROM NEW.item_id
       OR OLD.period_id IS DISTINCT FROM NEW.period_id THEN
      RAISE EXCEPTION 'Nominal atau jenis transaksi historis tidak boleh diubah; buat entri koreksi.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_inv_tx_immutable ON public.inventory_transactions;
CREATE TRIGGER trg_inv_tx_immutable
  BEFORE UPDATE OR DELETE ON public.inventory_transactions
  FOR EACH ROW EXECUTE FUNCTION public.prevent_inventory_tx_mutation();

-- 7. REKAM HITUNG FISIK / OPNAME CEPAT
CREATE TABLE IF NOT EXISTS public.stock_opname_counts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  period_id UUID NOT NULL REFERENCES public.inventory_periods(id) ON DELETE RESTRICT,
  division division_type NOT NULL,
  item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE RESTRICT,
  gross_weight NUMERIC(12,3),
  tare_weight NUMERIC(12,3),
  physical_qty NUMERIC(12,3) NOT NULL,
  system_qty_snapshot NUMERIC(12,3) NOT NULL,
  variance_qty NUMERIC(12,3) NOT NULL,
  counted_by UUID REFERENCES public.staff_members(id) ON DELETE SET NULL,
  counted_at TIMESTAMPTZ NOT NULL DEFAULT timezone('Asia/Jakarta', now()),
  notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_opname_counts_item ON public.stock_opname_counts(period_id, item_id, counted_at DESC);

-- 8. TRANSAKSI GUDANG & TRANSFER KE CENTRAL ('menunggu_diterima')
CREATE TABLE IF NOT EXISTS public.warehouse_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE RESTRICT,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('in', 'out', 'correction')),
  quantity NUMERIC(12,3) NOT NULL,
  destination_label TEXT,
  target_division division_type,
  target_item_id UUID REFERENCES public.inventory_items(id) ON DELETE SET NULL,
  reason TEXT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT timezone('Asia/Jakarta', now()),
  recorded_by UUID REFERENCES public.staff_members(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.warehouse_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_tx_id UUID NOT NULL REFERENCES public.warehouse_transactions(id) ON DELETE RESTRICT,
  warehouse_item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE RESTRICT,
  target_item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE RESTRICT,
  target_division division_type NOT NULL,
  quantity NUMERIC(12,3) NOT NULL,
  unit TEXT NOT NULL,
  issued_by UUID REFERENCES public.staff_members(id) ON DELETE SET NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT timezone('Asia/Jakarta', now()),
  status transfer_status_type NOT NULL DEFAULT 'menunggu_diterima',
  received_by UUID REFERENCES public.staff_members(id) ON DELETE SET NULL,
  received_at TIMESTAMPTZ,
  notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_warehouse_transfers_status ON public.warehouse_transfers(target_division, status);

-- 9. DAFTAR BELANJA OTOMATIS
CREATE TABLE IF NOT EXISTS public.shopping_list_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  suggested_qty NUMERIC(12,3) NOT NULL DEFAULT 0,
  ordered_qty NUMERIC(12,3) NOT NULL DEFAULT 0,
  status shopping_status_type NOT NULL DEFAULT 'perlu_dibeli',
  requested_by UUID REFERENCES public.staff_members(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.staff_members(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('Asia/Jakarta', now()),
  notes TEXT
);

-- 10. ROW LEVEL SECURITY DASAR
ALTER TABLE public.module_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_opname_counts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.warehouse_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.warehouse_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shopping_list_items ENABLE ROW LEVEL SECURITY;

-- Kebijakan baca bagi pengguna terautentikasi
CREATE POLICY "Authenticated read permissions" ON public.module_permissions
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated read periods" ON public.inventory_periods
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated read items" ON public.inventory_items
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated read tx" ON public.inventory_transactions
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated read counts" ON public.stock_opname_counts
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated read warehouse tx" ON public.warehouse_transactions
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated read transfers" ON public.warehouse_transfers
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated read shopping" ON public.shopping_list_items
  FOR SELECT TO authenticated USING (true);

-- Kebijakan tulis berdasar peran (staf boleh catat transaksi/hitung fisik divisinya, pimpinan & admin kelola)
CREATE POLICY "Staff insert division inventory tx" ON public.inventory_transactions
  FOR INSERT TO authenticated WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.staff_members sm
      WHERE sm.auth_user_id = auth.uid() AND sm.is_active
      AND (sm.app_role = 'admin' OR sm.division = inventory_transactions.division)
    )
  );

CREATE POLICY "Staff insert division opname counts" ON public.stock_opname_counts
  FOR INSERT TO authenticated WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.staff_members sm
      WHERE sm.auth_user_id = auth.uid() AND sm.is_active
      AND (sm.app_role = 'admin' OR sm.division = stock_opname_counts.division)
    )
  );

CREATE POLICY "Leaders manage warehouse" ON public.warehouse_transactions
  FOR INSERT TO authenticated WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.staff_members sm
      WHERE sm.auth_user_id = auth.uid() AND sm.is_active
      AND sm.app_role IN ('admin', 'captain_bar', 'head_chef')
    )
  );

CREATE POLICY "Admin manage permissions" ON public.module_permissions
  FOR ALL TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.staff_members sm
      WHERE sm.auth_user_id = auth.uid() AND sm.is_active AND sm.app_role = 'admin'
    )
  );
