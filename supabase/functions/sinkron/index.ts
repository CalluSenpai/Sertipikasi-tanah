// Menarik KIBs A 2026 dan posisi berkas dari Google Sheets, lalu menulis yang berubah saja ke database.
// Dipanggil tiap 10 menit oleh penjadwal (header x-kunci) atau oleh admin/petugas dari halaman web.
import { createClient } from "npm:@supabase/supabase-js@2";
import { bacaCsv, olah } from "./olah.js";

const DASAR = Deno.env.get("SUMBER_DASAR") ?? "https://docs.google.com";
const SUMBER = {
  kib: { nama: "Database Baru KIB A", buku: Deno.env.get("BUKU_KIB") ?? "__BUKU_KIB__", gid: "1453766676" },
  status: { nama: "Kertas Kerja Status Sertipikasi", buku: Deno.env.get("BUKU_STATUS") ?? "__BUKU_STATUS__", gid: "201" },
};

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const jawab = (isi: unknown, status = 200) => new Response(JSON.stringify(isi), { status, headers: { ...CORS, "Content-Type": "application/json" } });

function kunciServer(): string {
  try { const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); if (k.default) return k.default; } catch { /* pakai kunci lama */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
}
const db = createClient(Deno.env.get("SUPABASE_URL")!, kunciServer(), { auth: { persistSession: false, autoRefreshToken: false } });

async function rpc(nama: string, isi: Record<string, unknown> = {}) {
  const { data, error } = await db.rpc(nama, isi);
  if (error) throw new Error(error.message);
  return data;
}

async function sidik256(teks: string) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(teks));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function unduh(s: { nama: string; buku: string; gid: string }) {
  const r = await fetch(`${DASAR}/spreadsheets/d/${s.buku}/export?format=csv&gid=${s.gid}`, { signal: AbortSignal.timeout(60_000) });
  if (!r.ok || !(r.headers.get("content-type") ?? "").includes("csv")) {
    await r.body?.cancel();
    throw new Error(`Spreadsheet "${s.nama}" tidak bisa dibuka${r.ok ? "" : ` (${r.status})`}. Pastikan aksesnya masih "Siapa saja yang memiliki link".`);
  }
  return bacaCsv(await r.text());
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return jawab({ pesan: "Gunakan POST" }, 405);

  // --- siapa yang memanggil
  const kunci = req.headers.get("x-kunci");
  let manual = false;
  if (kunci) {
    if (!(await rpc("cek_kunci", { p_nama: "sinkron", p_sidik: await sidik256(kunci) }))) return jawab({ pesan: "Kunci salah" }, 401);
  } else {
    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data } = token ? await db.auth.getUser(token) : { data: { user: null } };
    const p = data.user ? await rpc("profil_akun", { p_id: data.user.id }) : null;
    if (!p || p.status !== "aktif" || !["admin", "petugas"].includes(p.peran)) return jawab({ pesan: "Akun ini tidak punya hak untuk tindakan tersebut" }, 403);
    manual = true;
  }

  const lalu = await rpc("status_sinkron");
  if (manual && lalu?.pada && Date.now() - Date.parse(lalu.pada) < 30_000) return jawab(lalu);

  const mulai = Date.now();
  try {
    const [kib, status] = await Promise.all([unduh(SUMBER.kib), unduh(SUMBER.status)]);
    const { kartu, jumlah } = olah(kib, status);
    const lama = await rpc("sidik_sumber");
    const beda = kartu.filter((k: { id: string; sidik: string }) => lama[k.id] !== k.sidik);
    const ids = kartu.map((k: { id: string }) => k.id);
    const total = { baru: 0, berubah: 0, pindah: 0, hilang: 0 };
    const adaHilang = Object.keys(lama).length > 0 && (() => { const s = new Set(ids); return Object.keys(lama).some((id) => !s.has(id)); })();
    for (let i = 0; i < beda.length || (i === 0 && adaHilang); i += 1500) {
      const h = await rpc("terapkan_sinkron", { p_kartu: beda.slice(i, i + 1500), p_ids: ids });
      for (const k of Object.keys(total) as (keyof typeof total)[]) total[k] += h[k];
    }
    const hasil = { status: "ok", pada: new Date().toISOString(), kartu: kartu.length, ...total, tanpa_kib: jumlah.tanpaPasangan, milidetik: Date.now() - mulai };
    await rpc("catat_sinkron", { p_nilai: hasil });
    return jawab(hasil);
  } catch (e) {
    const hasil = { status: "gagal", pada: new Date().toISOString(), pesan: (e as Error).message, terakhir_ok: lalu?.status === "ok" ? lalu.pada : lalu?.terakhir_ok ?? null };
    await rpc("catat_sinkron", { p_nilai: hasil });
    return jawab(hasil, 200);
  }
});
