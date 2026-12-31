-- Mars Hub: Pemisahan Ruang Bar & Kitchen + Menu & Rekap Majoo (Kitchen)
-- Satu database dengan penanda divisi; tidak menyalin tabel atau membuat dua aplikasi.

-- 1. Penanda divisi pada master barang gudang & daftar belanja
ALTER TABLE public.inventory_items
  ADD COLUMN IF NOT EXISTS owner_division division_type NULL;

CREATE INDEX IF NOT EXISTS idx_inventory_items_owner_div
  ON public.inventory_items(scope, owner_division);

ALTER TABLE public.shopping_list_items
  ADD COLUMN IF NOT EXISTS division division_type NULL;

CREATE INDEX IF NOT EXISTS idx_shopping_list_div
  ON public.shopping_list_items(division, status);

-- 2. Perluas module_permissions dengan 'menu_rekap' untuk Kitchen
ALTER TABLE public.module_permissions
  DROP CONSTRAINT IF EXISTS module_permissions_module_key_check;

ALTER TABLE public.module_permissions
  ADD CONSTRAINT module_permissions_module_key_check CHECK (
    module_key IN (
      'jadwal',
      'stok_bar',
      'stok_kitchen',
      'koreksi_approval',
      'gudang_belanja',
      'kelola_akses',
      'menu_rekap'
    )
  );

-- 3. Daftar Menu Makanan Kitchen (sumber: kolom FOOD di Kode_Unik_Daftar_Menu_Majoo.xlsx)
CREATE TABLE IF NOT EXISTS public.kitchen_menu_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'FOOD',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('Asia/Jakarta', now())
);

-- 4. Data Penjualan Harian Majoo (Kitchen) dengan penanda data contoh & cegah duplikasi
CREATE TABLE IF NOT EXISTS public.majoo_sales_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  division division_type NOT NULL DEFAULT 'kitchen' CHECK (division = 'kitchen'),
  sale_date DATE NOT NULL,
  sku TEXT NOT NULL,
  menu_name TEXT NOT NULL,
  qty_sold NUMERIC(12,2) NOT NULL DEFAULT 0,
  is_sample BOOLEAN NOT NULL DEFAULT false,
  source_file TEXT,
  uploaded_by UUID REFERENCES public.staff_members(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('Asia/Jakarta', now()),
  UNIQUE (sale_date, sku, is_sample)
);

CREATE INDEX IF NOT EXISTS idx_majoo_sales_date
  ON public.majoo_sales_entries(sale_date, sku);

-- 5. RLS untuk tabel baru
ALTER TABLE public.kitchen_menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.majoo_sales_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated read kitchen menu" ON public.kitchen_menu_items
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Authenticated read majoo sales" ON public.majoo_sales_entries
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Kitchen leaders manage menu & sales" ON public.majoo_sales_entries
  FOR ALL TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.staff_members sm
      WHERE sm.auth_user_id = auth.uid() AND sm.is_active
      AND (sm.app_role IN ('admin', 'head_chef') OR sm.division = 'kitchen')
    )
  );
