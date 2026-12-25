// Pendaftaran akun (menunggu persetujuan admin), tautan atur ulang kata sandi, dan penghapusan akun.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const jawab = (isi: unknown, status = 200) => new Response(JSON.stringify(isi), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const tolak = (pesan: string, status = 400) => jawab({ pesan }, status);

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

async function daftar(isi: Record<string, unknown>) {
  const nama = String(isi.nama ?? "").replace(/\s+/g, " ").trim();
  const email = String(isi.email ?? "").trim().toLowerCase();
  const sandi = String(isi.sandi ?? "");
  const kode = String(isi.kode ?? "").trim();
  if (nama.length < 2 || nama.length > 80) return tolak("Nama diisi 2 sampai 80 huruf");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 200) return tolak("Alamat email belum benar");
  if (sandi.length < 8 || sandi.length > 72) return tolak("Kata sandi paling sedikit 8 huruf atau angka");

  let peran = "lihat", status = "menunggu", sidikKode = "";
  if (kode) {
    sidikKode = await sidik256(kode);
    const p = await rpc("pakai_undangan", { p_sidik: sidikKode, p_email: email });
    if (!p) return tolak("Tautan ini sudah dipakai atau sudah kedaluwarsa", 403);
    peran = p; status = "aktif";
  } else if ((await rpc("jumlah_menunggu")) >= 40) {
    return tolak("Terlalu banyak akun yang menunggu persetujuan. Hubungi admin dulu.", 429);
  }

  const { data, error } = await db.auth.admin.createUser({ email, password: sandi, email_confirm: true, user_metadata: { nama } });
  if (error) {
    if (sidikKode) await rpc("batal_undangan", { p_sidik: sidikKode });
    if (error.code === "email_exists" || /already/i.test(error.message)) return tolak("Email ini sudah terdaftar. Silakan masuk.", 409);
    if (error.code === "weak_password") return tolak("Kata sandi terlalu mudah ditebak. Pakai yang lebih panjang.");
    if (error.code === "validation_failed" || error.code === "email_address_invalid") return tolak("Alamat email belum benar");
    console.error("createUser", error.code, error.message);
    return tolak("Akun belum bisa dibuat. Coba lagi sebentar lagi.", 500);
  }
  try {
    await rpc("buat_profil", { p_id: data.user.id, p_nama: nama, p_email: email, p_peran: peran, p_status: status });
  } catch (e) {
    await db.auth.admin.deleteUser(data.user.id);
    if (sidikKode) await rpc("batal_undangan", { p_sidik: sidikKode });
    throw e;
  }
  return jawab({ status });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return tolak("Gunakan POST", 405);
  try {
    const isi = await req.json().catch(() => ({}));
    if (isi.aksi === "daftar") return await daftar(isi);

    // selain mendaftar: hanya admin yang sedang masuk
    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data } = token ? await db.auth.getUser(token) : { data: { user: null } };
    const saya = data.user ? await rpc("profil_akun", { p_id: data.user.id }) : null;
    if (!saya || saya.status !== "aktif" || saya.peran !== "admin") return tolak("Akun ini tidak punya hak untuk tindakan tersebut", 403);

    const id = String(isi.id ?? "");
    if (!/^[0-9a-f-]{36}$/.test(id)) return tolak("Akun tidak dikenal");
    const orang = await rpc("profil_akun", { p_id: id });
    if (!orang) return tolak("Akun tidak ditemukan", 404);

    if (isi.aksi === "tautan") {
      const r = await db.auth.admin.generateLink({ type: "recovery", email: orang.email });
      if (r.error) throw r.error;
      return jawab({ token: r.data.properties.hashed_token });
    }
    if (isi.aksi === "hapus") {
      if (id === data.user!.id) return tolak("Akun sendiri tidak bisa dihapus dari sini");
      const r = await db.auth.admin.deleteUser(id);
      if (r.error) throw r.error;
      return jawab({ ok: true });
    }
    return tolak("Tindakan tidak dikenal");
  } catch (e) {
    console.error(e);
    return tolak("Ada gangguan di server. Coba lagi sebentar lagi.", 500);
  }
});
