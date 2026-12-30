'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Coffee, KeyRound, ShieldCheck, UserCheck } from 'lucide-react';
import { roleLabelId, useMarsStore } from '@/lib/mars-store';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

export default function LoginPage() {
  const router = useRouter();
  const { allAccounts, setCurrentUserId } = useMarsStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const supabaseEnabled = isSupabaseConfigured();

  const handleSupabaseLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabaseEnabled) {
      setStatusMsg('Supabase belum dikonfigurasi di .env.local. Gunakan Masuk Cepat di bawah.');
      return;
    }
    setLoading(true);
    setStatusMsg(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) {
      setStatusMsg(`Gagal masuk: ${error.message}`);
      return;
    }
    router.push('/');
  };

  const handleDemoSelect = (staffId: string) => {
    setCurrentUserId(staffId);
    router.push('/');
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-2xl space-y-5">
        <div className="glass-hero rounded-3xl p-6 sm:p-8 text-center">
          <div className="w-14 h-14 rounded-2xl bg-[#B4492D] text-[#F3E9E4] flex items-center justify-center mx-auto shadow-lg mb-3">
            <Coffee className="w-7 h-7" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Mars Hub</h1>
          <p className="text-sm opacity-75 mt-1">
            Portal Jadwal Shift, Stok Opname, dan Gudang & Belanja · Mars Coffee
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Masuk Cepat sesuai Peran */}
          <div className="solid-surface rounded-3xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-extrabold">
              <UserCheck className="w-4 h-4 text-[#B4492D]" />
              Masuk Cepat (Simulasi Peran)
            </div>
            <p className="text-xs opacity-70">
              Pilih peran untuk membuka Portal Mars Hub sesuai hak akses Admin, Captain Bar, Head Chef, atau Staf.
            </p>
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {allAccounts
                .filter((s) => s.isActive)
                .map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleDemoSelect(s.id)}
                    className="w-full text-left solid-muted hover:border-[#B4492D] rounded-2xl p-3 flex items-center justify-between transition cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className="w-3 h-3 rounded-full"
                        style={{ backgroundColor: s.badgeColor }}
                      />
                      <div>
                        <p className="text-xs font-bold">{s.fullName}</p>
                        <p className="text-[11px] opacity-70">
                          {s.appRole === 'admin'
                            ? 'Semua Modul & Hak Akses'
                            : `${s.position} · ${s.division === 'bar' ? 'Bar' : 'Kitchen'}`}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#B4492D]/15 text-[#B4492D]">
                      {roleLabelId(s.appRole)}
                    </span>
                  </button>
                ))}
            </div>
          </div>

          {/* Login Supabase Auth */}
          <form onSubmit={handleSupabaseLogin} className="solid-surface rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-sm font-extrabold">
                <KeyRound className="w-4 h-4 text-[#7BA7A0]" />
                Login Akun Supabase
              </span>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full solid-muted">
                {supabaseEnabled ? 'Terhubung' : 'Mode Lokal'}
              </span>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold mb-1">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@marscoffee.id"
                  className="w-full solid-muted rounded-xl px-3 py-2 text-sm outline-none focus:border-[#B4492D]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Kata Sandi</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full solid-muted rounded-xl px-3 py-2 text-sm outline-none focus:border-[#B4492D]"
                />
              </div>
            </div>

            {statusMsg && (
              <p className="text-xs font-semibold text-[#B4492D] bg-[#B4492D]/10 rounded-xl p-2.5">
                {statusMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-[#B4492D] text-[#F3E9E4] text-sm font-bold hover:opacity-95 disabled:opacity-60 cursor-pointer"
            >
              {loading ? 'Memproses...' : 'Masuk dengan Supabase'}
            </button>

            <div className="flex items-start gap-2 text-[11px] opacity-70 pt-1">
              <ShieldCheck className="w-4 h-4 shrink-0 text-[#7BA7A0]" />
              <span>
                Row Level Security aktif: staf hanya melihat modul & divisi sesuai hak aksesnya, serta transaksi stok bersifat append-only.
              </span>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
