/* SI-KIB: papan kerja sertipikasi tanah Kota Bogor.
   Halaman statis. Semua data diambil dari Supabase sesudah masuk. */

// ================================================================ alat bantu

const h = (tag, sifat = {}, ...anak) => {
  const [nama, ...kelas] = tag.split(".");
  const el = document.createElement(nama || "div");
  if (kelas.length) el.className = kelas.join(" ");
  for (const [k, v] of Object.entries(sifat)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "data") Object.assign(el.dataset, v);
    else if (k === "value" || k === "checked" || k === "disabled" || k === "hidden") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...anak.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false && x !== ""));
  return el;
};
const ganti = (el, ...anak) => el.replaceChildren(...anak.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false && x !== ""));

const format0 = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const format2 = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });
const angka = (n) => format2.format(n);
const m2 = (n) => (n === null || n === undefined ? "luas belum ada" : `${angka(n)} m²`);
const m2Bulat = (n) => `${format0.format(n)} m²`;
const formatPersen = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const persen = (a, b) => (!b || !a ? "0%" : a === b ? "100%" : `${formatPersen.format((a / b) * 100)}%`);
const formatWaktu = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const waktu = (w) => formatWaktu.format(new Date(w));
const lalu = (w) => {
  const mnt = Math.round((Date.now() - new Date(w)) / 60000);
  if (mnt < 1) return "baru saja";
  if (mnt < 60) return `${mnt} menit lalu`;
  if (mnt < 60 * 24) return `${Math.floor(mnt / 60)} jam lalu`;
  return waktu(w);
};
const susunan = new Intl.Collator("id", { numeric: true, sensitivity: "base" });
const rapat = (nama) => nama.replace(/ (?=\S{1,3}$)/, "\u00a0"); // "Jaya 1" tidak terpisah di ujung baris
const tunda = (f, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; };

// ================================================================ keadaan

const TAHAP = ["kib_a", "rencana", "loket", "pengukuran", "php", "sertipikat"];
const DI_BPN = ["loket", "pengukuran", "php"];
const TAHUN_AWAL = 2026; // berkas di kertas kerja 2025-2026
const DIGESER = "Digeser di papan";
const BELUM_DIISI = "Belum diisi";
const PERAN = { admin: "Admin", petugas: "Petugas", lihat: "Lihat saja" };

const S = { saya: null, versi: 0, kartu: new Map(), sinkron: null, target: {}, tahunRencana: 2027, langsung: "menyambung", terakhirAmbil: 0, putus: false, menunggu: 0 };

const namaTahap = (t, tahun) => ({ kib_a: "KIB A", rencana: `Rencana ${tahun || S.tahunRencana}`, loket: "Loket", pengukuran: "Pengukuran", php: "PHP", sertipikat: "Sertipikat" })[t] || t;
const bolehUbah = () => S.saya?.status === "aktif" && (S.saya.peran === "admin" || S.saya.peran === "petugas");
const admin = () => S.saya?.status === "aktif" && S.saya.peran === "admin";
const namaKib = (k) => k.kib || "Tanpa KIB ID";
const berlabel = (label, nilai) => [label, " : ", h("b", {}, nilai || "-")]; // "Nomor Berkas : 39378/2026", tanda - kalau belum ada

// Papan per tahun: 2026 langsung dari loket, tahun sesudahnya mulai dari rencana yang dipilih di KIB A
const kolomPapan = (tahun) => TAHAP.filter((t) => t !== "kib_a" && (t !== "rencana" || tahun > TAHUN_AWAL));
const daftarTahun = () => [...new Set([TAHUN_AWAL, S.tahunRencana, ...[...S.kartu.values()].map((k) => k.tahun).filter(Boolean)])].sort();

function dariBaris([id, kib, guna, jenis, luas, kel, kec, tahap, rincian, berkas, digeser, sumber, , pada, rencana, berkasTahun]) {
  const m = /^(\d+)(?:\.(\d+))?/.exec(kib || ""), nb = /^(\d+)\/(\d+)/.exec(berkas || "");
  return lengkapi({
    id, kib, guna, jenis, luas: luas === null ? null : Number(luas), kel: kel || BELUM_DIISI, kec: kec || BELUM_DIISI, tahap, rincian: rincian || BELUM_DIISI,
    berkas, digeser, sumber, pada: pada || 0, rencana, kk: Boolean(berkasTahun),
    urut: m ? Number(m[1]) * 1000 + Number(m[2] || 0) : Number.MAX_SAFE_INTEGER,
    urutBerkas: nb ? Number(nb[2]) * 1e7 + Number(nb[1]) : Number.MAX_SAFE_INTEGER,
    cari: `${kib || ""} ${guna} ${kel || ""} ${kec || ""} ${berkas || ""}`.toLowerCase(),
  });
}
// Tahun papan tempat berkas ini berada. Kosong berarti hanya ada di daftar KIB A.
function tahunBerkas(k) {
  if (k.tahap === "kib_a") return null;
  if (k.rencana || k.tahap === "rencana") return k.rencana || S.tahunRencana;
  if (k.tahap === "sertipikat" && !k.kk && !k.digeser) return null; // sudah bersertipikat dari dulu
  const th = Number(k.berkas?.split("/")[1]);
  return th > TAHUN_AWAL && th <= S.tahunRencana ? th : TAHUN_AWAL;
}
function lengkapi(k) {
  k.tahun = tahunBerkas(k);
  k.ket = !k.digeser ? k.rincian : k.tahap === "kib_a" ? "Dikembalikan dari papan" : DIGESER;
  k.status = k.tahap === "sertipikat" ? "sertipikat" : k.tahun ? String(k.tahun) : "belum";
  return k;
}
// posisi dalam satu kalimat pendek, untuk tabel KIB A
function posisiSingkat(k) {
  if (k.tahap === "kib_a" || k.tahap === "sertipikat") return k.ket;
  const nama = namaTahap(k.tahap, k.tahun);
  return k.tahap === "rencana" || k.digeser || k.rincian === nama ? nama : `${nama}, ${/^[A-Z][a-z]/.test(k.rincian) ? k.rincian[0].toLowerCase() + k.rincian.slice(1) : k.rincian}`;
}

const pendengar = new Set();
const siarkan = (ids) => { for (const f of [...pendengar]) f(ids); };

// ================================================================ sambungan ke Supabase

const sb = window.supabase.createClient(window.SIKIB.alamat, window.SIKIB.kunci, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: "sikib-sesi" },
});

class Galat extends Error {}
const GANGGUAN = "Ada gangguan di server. Coba lagi sebentar lagi.";
const TANPA_JARINGAN = "Tidak tersambung ke server. Periksa internetnya, lalu coba lagi.";
const jaringanPutus = (e) => /fetch|network|load failed|timeout/i.test(`${e?.name} ${e?.message}`);

async function rpc(nama, isi = {}) {
  const { data, error } = await sb.rpc(nama, isi);
  if (!error) return data;
  if (jaringanPutus(error)) throw new Galat(TANPA_JARINGAN);
  if (/^(42501|22023|P0002|P0001)$/.test(error.code || "") && !/permission denied/.test(error.message)) throw new Galat(error.message);
  if (error.code === "PGRST301" || error.code === "PGRST303" || /jwt/i.test(error.message)) throw new Galat("Sesi habis. Silakan masuk lagi.");
  console.error(nama, error);
  throw new Galat(GANGGUAN);
}

async function fungsi(nama, isi = {}) {
  const { data, error } = await sb.functions.invoke(nama, { body: isi });
  if (!error) return data;
  let pesan = "";
  try { pesan = (await error.context.json()).pesan; } catch { /* bukan jawaban dari fungsi */ }
  throw new Galat(pesan || (error.name === "FunctionsFetchError" ? TANPA_JARINGAN : GANGGUAN));
}

function terapkan(d) {
  S.versi = d.versi; S.sinkron = d.sinkron; S.target = d.target || {}; S.tahunRencana = d.rencana?.tahun || S.tahunRencana;
  const ids = [];
  for (const b of d.baris) {
    if (b[12]) S.kartu.set(b[0], dariBaris(b)); else S.kartu.delete(b[0]);
    ids.push(b[0]);
  }
  return ids;
}

let ambilan = null, ambilLagi = false;
function ambilPerubahan() {
  if (ambilan) { ambilLagi = true; return ambilan; }
  ambilan = (async () => {
    try {
      do {
        ambilLagi = false;
        const d = await rpc("papan", { p_sejak: S.versi });
        if (!d) return void periksaAkun();
        if (d.versi < S.versi) { S.versi = 0; S.kartu.clear(); ambilLagi = true; continue; }
        const ids = terapkan(d);
        S.terakhirAmbil = Date.now(); S.putus = false;
        if (ids.length) siarkan(ids);
      } while (ambilLagi);
    } catch (e) {
      S.putus = true; throw e;
    } finally { ambilan = null; gambarKabar(); }
  })();
  return ambilan;
}
const segarkan = () => ambilPerubahan().catch(() => {});
const segarkanSebentarLagi = tunda(segarkan, 120);

let saluran = null, jam = null;
function mulaiSiaran() {
  saluran = sb.channel("papan")
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "denyut" }, (p) => { if (!(Number(p.new?.versi) <= S.versi)) segarkanSebentarLagi(); })
    .subscribe((status) => {
      const dulu = S.langsung;
      S.langsung = status === "SUBSCRIBED" ? "nyala" : "berkala";
      if (S.langsung === "nyala" && dulu !== "nyala") segarkanSebentarLagi();
      gambarKabar();
    });
  // jaring pengaman kalau jaringan kantor memblokir sambungan langsung
  jam = setInterval(() => {
    if (!document.hidden && Date.now() - S.terakhirAmbil > (S.langsung === "nyala" ? 90_000 : 12_000)) segarkan();
    gambarKabar();
  }, 4000);
}
function hentikanSiaran() {
  clearInterval(jam);
  if (saluran) sb.removeChannel(saluran);
  saluran = null; S.langsung = "menyambung";
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && S.saya?.status === "aktif" && Date.now() - S.terakhirAmbil > 5000) segarkan(); });
addEventListener("online", () => { if (S.saya?.status === "aktif") segarkan(); });

// ---------------------------------------------------------------- memindahkan kartu

// Aturan yang sama dengan di database: spreadsheet tidak mengenal "rencana", jadi KIB A di sana dibaca sebagai rencana
function ubahPosisi(k, ke, rencana) {
  k.rencana = ke === "kib_a" ? null : ke === "rencana" ? rencana || S.tahunRencana : rencana === undefined ? k.rencana : rencana || null;
  k.tahap = ke; k.pada = Math.floor(Date.now() / 1000);
  k.digeser = ke !== (k.rencana && k.sumber === "kib_a" ? "rencana" : k.sumber);
  lengkapi(k);
}
const kabarPindah = (nama, ke, dari) =>
  ke === "rencana" ? `${nama} masuk ${namaTahap(ke)}` : ke !== "kib_a" ? `${nama} dipindahkan ke ${namaTahap(ke)}` : dari === "rencana" ? `${nama} dikeluarkan dari ${namaTahap(dari)}` : `${nama} dikembalikan ke KIB A`;

async function pindahkan(ids, ke, { urungkan = false, rencana } = {}) {
  const asal = new Map();
  for (const id of ids) {
    const k = S.kartu.get(id);
    if (k && k.tahap !== ke) asal.set(id, { ...k });
  }
  if (!asal.size) return false;
  if (asal.size > 100 && !urungkan && !(await tanya({ judul: ke === "rencana" ? `Masukkan ${angka(asal.size)} bidang ke ${namaTahap(ke)}?` : `Pindahkan ${angka(asal.size)} bidang ke ${namaTahap(ke)}?`, tombol: ke === "rencana" ? "Masukkan" : "Pindahkan" }))) return false;

  for (const id of asal.keys()) ubahPosisi(S.kartu.get(id), ke, rencana);
  siarkan([...asal.keys()]);

  const daftar = [...asal.keys()];
  const selesai = [];
  try {
    for (let i = 0; i < daftar.length; i += 1000) {
      const bagian = daftar.slice(i, i + 1000);
      await rpc("pindah", rencana === undefined ? { p_ids: bagian, p_ke: ke } : { p_ids: bagian, p_ke: ke, p_rencana: rencana });
      selesai.push(...bagian);
    }
  } catch (e) {
    for (const [id, k] of asal) if (!selesai.includes(id)) S.kartu.set(id, k);
    siarkan(daftar);
    kabari(`${e.message} Kartunya dikembalikan ke posisi semula.`, { galat: true });
    return false;
  }
  segarkan();
  if (urungkan) return true;
  const semua = [...asal.values()];
  kabari(kabarPindah(asal.size === 1 ? semua[0].guna : `${angka(asal.size)} bidang`, ke, semua.every((k) => k.tahap === semua[0].tahap) ? semua[0].tahap : ""), {
    aksi: "Urungkan",
    lakukan: async () => {
      // tahun rencananya ikut dikembalikan, supaya berkas 2026 tidak tertinggal di papan 2027
      for (const isi of kelompokkan(daftar, (id) => `${asal.get(id).tahap} ${asal.get(id).rencana || 0}`).values()) await pindahkan(isi, asal.get(isi[0]).tahap, { urungkan: true, rencana: asal.get(isi[0]).rencana || 0 });
      kabari("Dikembalikan ke posisi semula");
    },
  });
  return true;
}
function kelompokkan(daftar, f) {
  const m = new Map();
  for (const x of daftar) { const k = f(x); (m.get(k) || m.set(k, []).get(k)).push(x); }
  return m;
}

// ================================================================ kabar singkat dan dialog

const wadah = document.getElementById("aplikasi");
const wadahKabar = document.getElementById("kabar");

function kabari(teks, { aksi, lakukan, galat = false } = {}) {
  const el = h(`div.kabar-singkat${galat ? ".galat" : ""}`, {}, h("span", {}, teks), aksi && h("button", { type: "button", onclick: () => { el.remove(); lakukan(); } }, aksi));
  wadahKabar.replaceChildren(el);
  setTimeout(() => el.remove(), aksi || galat ? 9000 : 4000);
}

function dialog(isi) {
  const d = h("dialog", {}, isi);
  document.body.append(d);
  d.addEventListener("close", () => d.remove());
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
  d.showModal();
  return d;
}
function tanya({ judul, isi, tombol, bahaya }) {
  return new Promise((selesai) => {
    const d = dialog(h("form", { method: "dialog" }, h("h2", {}, judul), isi && h("p", {}, isi),
      h("div.aksi", {}, h("button.tombol", { type: "submit", value: "batal" }, "Batal"), h(`button.tombol${bahaya ? ".bahaya" : ".utama"}`, { type: "submit", value: "ya" }, tombol))));
    d.addEventListener("close", () => selesai(d.returnValue === "ya"));
  });
}

// ================================================================ masuk dan mendaftar

const bidangIsian = (label, sifat, bantuan) => h("label.isian", {}, h("span", {}, label), h("input", { required: true, ...sifat }), bantuan && h("small", {}, bantuan));

function gerbang(...isi) {
  document.title = "SI-KIB";
  ganti(wadah, h("div.gerbang", {},
    h("div.gerbang-lapangan", {}, h("div.papan-aset", {},
      h("div.plang", {}, h("h1", {}, "Tanah milik Pemerintah Kota Bogor"), h("p", {}, "Papan kerja sertipikasi, dari KIB A sampai sertipikatnya terbit.")),
      h("div.tiang", { "aria-hidden": "true" }, h("i"), h("i")))),
    h("main.gerbang-isi", {}, h("div", {}, ...isi))));
}

function formulir(judul, isian, tombol, kirim, kaki) {
  const galat = h("p.pesan-galat", { role: "alert", hidden: true });
  const btn = h("button.tombol.utama", { type: "submit" }, tombol);
  const f = h("form", {
    onsubmit: async (e) => {
      e.preventDefault();
      galat.hidden = true; btn.disabled = true;
      try { await kirim(Object.fromEntries(new FormData(f))); }
      catch (x) { galat.textContent = x instanceof Galat ? x.message : GANGGUAN; if (!(x instanceof Galat)) console.error(x); galat.hidden = false; }
      finally { btn.disabled = false; }
    },
  }, h("h2", {}, judul), galat, ...isian, btn);
  return [f, kaki && h("p.kaki", {}, kaki)];
}

async function masuk(email, sandi) {
  const { error } = await sb.auth.signInWithPassword({ email: email.trim().toLowerCase(), password: sandi });
  if (!error) return;
  if (jaringanPutus(error)) throw new Galat(TANPA_JARINGAN);
  if (error.code === "invalid_credentials") throw new Galat("Email atau kata sandinya salah.");
  if (/rate_limit/.test(error.code || "")) throw new Galat("Terlalu sering mencoba. Tunggu beberapa menit.");
  throw new Galat(GANGGUAN);
}

const HalamanMasuk = () => gerbang(formulir("Masuk", [
  bidangIsian("Email", { type: "email", name: "email", autocomplete: "username" }),
  bidangIsian("Kata sandi", { type: "password", name: "sandi", autocomplete: "current-password" }),
], "Masuk", async (d) => { await masuk(d.email, d.sandi); await mulai(); },
["Belum punya akun? ", h("a", { href: "#/daftar" }, "Daftar"), h("br"), "Lupa kata sandi? Minta admin membuatkan tautan atur ulang."]));

const HalamanDaftar = ({ kode }) => gerbang(formulir(kode ? "Buat akun admin" : "Daftar akun", [
  bidangIsian("Nama lengkap", { type: "text", name: "nama", autocomplete: "name", minlength: 2, maxlength: 80 }),
  bidangIsian("Email", { type: "email", name: "email", autocomplete: "username" }),
  bidangIsian("Kata sandi", { type: "password", name: "sandi", autocomplete: "new-password", minlength: 8, maxlength: 72 }, "Paling sedikit 8 huruf atau angka."),
], kode ? "Buat akun admin" : "Daftar", async (d) => {
  await fungsi("akun", { aksi: "daftar", nama: d.nama, email: d.email, sandi: d.sandi, kode });
  await masuk(d.email, d.sandi);
  history.replaceState(null, "", "#/rekap");
  await mulai();
}, ["Sudah punya akun? ", h("a", { href: "#/masuk" }, "Masuk")]));

const HalamanAturSandi = ({ token }) => gerbang(formulir("Buat kata sandi baru", [
  bidangIsian("Kata sandi baru", { type: "password", name: "sandi", autocomplete: "new-password", minlength: 8, maxlength: 72 }, "Paling sedikit 8 huruf atau angka."),
], "Simpan dan masuk", async (d) => {
  if (!HalamanAturSandi.terbukti) {
    const { error } = await sb.auth.verifyOtp({ token_hash: token, type: "recovery" });
    if (error) throw new Galat("Tautan ini sudah dipakai atau sudah lewat satu jam. Minta tautan baru ke admin.");
    HalamanAturSandi.terbukti = true;
  }
  const { error } = await sb.auth.updateUser({ password: d.sandi });
  if (error) throw new Galat(error.code === "same_password" ? "Kata sandinya sama dengan yang lama. Pakai yang lain." : error.code === "weak_password" ? "Kata sandi terlalu mudah ditebak. Pakai yang lebih panjang." : GANGGUAN);
  HalamanAturSandi.terbukti = false;
  history.replaceState(null, "", "#/rekap");
  await mulai();
}));

function HalamanMenunggu() {
  const nonaktif = S.saya?.status === "nonaktif";
  gerbang(h("h2", {}, nonaktif ? "Akun ini dinonaktifkan" : "Menunggu persetujuan admin"),
    h("div.penjelasan", {},
      h("p", {}, nonaktif ? "Hubungi admin kalau akun ini masih diperlukan." : `Akun ${S.saya?.email || "ini"} sudah terdaftar. Halaman ini terbuka sendiri begitu admin menyetujuinya.`),
      h("div", {}, h("button.tombol", { type: "button", onclick: keluar }, "Keluar"))));
}

async function keluar() {
  hentikanSiaran();
  await sb.auth.signOut({ scope: "local" });
  Object.assign(S, { saya: null, versi: 0, sinkron: null, menunggu: 0 }); S.kartu.clear();
  history.replaceState(null, "", "#/masuk");
  rute();
}

let jamTunggu = null;
async function periksaAkun() {
  clearInterval(jamTunggu);
  const saya = await rpc("saya");
  S.saya = saya;
  if (!saya) { await keluar(); return false; }
  if (saya.status !== "aktif") {
    hentikanSiaran(); S.kartu.clear(); S.versi = 0; tampilan = null;
    HalamanMenunggu();
    jamTunggu = setInterval(async () => { try { const x = await rpc("saya"); if (x?.status === "aktif") { clearInterval(jamTunggu); mulai(); } } catch { /* dicoba lagi */ } }, 15_000);
    return false;
  }
  return true;
}

async function mulai() {
  ganti(wadah, h("div.memuat", {}, "Memuat data bidang tanah"));
  try {
    if (!(await periksaAkun())) return;
    S.versi = 0; S.kartu.clear();
    await ambilPerubahan();
  } catch (e) {
    ganti(wadah, h("div.memuat", {}, h("div", {}, h("p", {}, e instanceof Galat ? e.message : GANGGUAN), h("br"), h("button.tombol", { type: "button", onclick: mulai }, "Coba lagi"))));
    if (!(e instanceof Galat)) console.error(e);
    return;
  }
  if (S.saya?.status !== "aktif") return;
  mulaiSiaran();
  if (admin()) hitungMenunggu();
  tampilan = null;
  if (/^#\/(masuk|daftar|atur-sandi)?(\?|$)/.test(location.hash || "#/")) history.replaceState(null, "", "#/rekap");
  rute();
}

// ================================================================ kerangka

let bagianKabar = null, bagianMenu = null, isiHalaman = null;

function kerangka() {
  bagianKabar = h("div.tarik-turun");
  bagianMenu = h("nav.menu", { "aria-label": "Halaman" });
  isiHalaman = h("main", {});
  isiHalaman.style.display = "contents";
  ganti(wadah, h("div.rangka", {},
    h("header.kepala", {},
      h("a.merek.plang", { href: "#/rekap", data: { tahap: "sertipikat" } }, "SI-KIB"), bagianMenu,
      h("div.kepala-kanan", {}, bagianKabar, menuOrang())),
    isiHalaman));
  gambarKabar();
}

function gambarMenu(jalur) {
  const butir = [["rekap", "Rekap"], ["kib-a", "KIB A"], ...daftarTahun().map((th) => [`berkas-${th}`, `Berkas ${th}`]), admin() && ["akun", "Akun"]].filter(Boolean);
  ganti(bagianMenu, butir.map(([k, n]) => h("a", { href: `#/${k}`, "aria-current": jalur === k ? "page" : null }, n, k === "akun" && S.menunggu > 0 && h("span.lencana", { "aria-label": `${S.menunggu} menunggu` }, String(S.menunggu)))));
}

function tarikTurun(wadahnya, tombol, isi) {
  const kotak = h("div.isi", { hidden: true }, isi);
  const tutup = () => { kotak.hidden = true; tombol.setAttribute("aria-expanded", "false"); };
  tombol.setAttribute("aria-expanded", "false");
  tombol.addEventListener("click", () => { const buka = kotak.hidden; kotak.hidden = !buka; tombol.setAttribute("aria-expanded", String(buka)); });
  wadahnya.addEventListener("keydown", (e) => { if (e.key === "Escape" && !kotak.hidden) { e.stopPropagation(); tutup(); tombol.focus(); } });
  document.addEventListener("pointerdown", (e) => { if (!kotak.hidden && !wadahnya.contains(e.target)) tutup(); });
  ganti(wadahnya, tombol, kotak);
  return tutup;
}

let isiKabar = null, tombolKabar = null;
function gambarKabar() {
  if (!bagianKabar?.isConnected) return;
  if (!tombolKabar || !bagianKabar.contains(tombolKabar)) {
    tombolKabar = h("button.tombol.polos.kabar", { type: "button" });
    isiKabar = h("div", {}); isiKabar.style.display = "contents";
    tarikTurun(bagianKabar, tombolKabar, isiKabar);
  }
  const s = S.sinkron || {};
  const gagal = s.status === "gagal";
  const pada = gagal ? s.terakhir_ok : s.pada;
  const warna = S.putus ? "mati" : gagal ? "peringatan" : S.langsung === "menyambung" ? "" : "nyala";
  const teks = S.putus ? "Terputus, mencoba lagi" : pada ? `Data spreadsheet ${lalu(pada)}` : "Tersambung";
  const kunci = `${warna}|${teks}|${S.langsung}|${s.pada}|${bolehUbah()}`;
  if (tombolKabar.dataset.kunci === kunci) return;
  tombolKabar.dataset.kunci = kunci;
  ganti(tombolKabar, h(`span.titik${warna ? "." + warna : ""}`, { "aria-hidden": "true" }), h("span.tulisan", {}, teks));
  tombolKabar.setAttribute("aria-label", `Status data: ${teks}`);
  ganti(isiKabar,
    h("p", {}, S.putus ? "Sambungan ke server terputus. Halaman ini mencoba lagi sendiri." : S.langsung === "nyala" ? "Tersambung langsung. Geseran orang lain langsung muncul di sini." : "Geseran orang lain muncul paling lama 15 detik."),
    pada && h("p", {}, `Spreadsheet terakhir ditarik ${waktu(pada)}, otomatis tiap 10 menit.`),
    gagal && h("p.pesan-galat", {}, `Tarikan terakhir gagal. ${s.pesan}`),
    bolehUbah() && h("button.tombol", { type: "button", onclick: tarikSpreadsheet }, "Tarik spreadsheet sekarang"));
}

async function tarikSpreadsheet(e) {
  const btn = e.currentTarget;
  btn.disabled = true; btn.textContent = "Menarik data";
  try {
    const r = await fungsi("sinkron");
    S.sinkron = r;
    if (r.status === "gagal") kabari(r.pesan, { galat: true });
    else kabari(r.baru + r.berubah + r.hilang ? `Spreadsheet ditarik. ${angka(r.baru + r.berubah)} kartu diperbarui, ${angka(r.pindah)} pindah kolom.` : "Spreadsheet ditarik. Tidak ada perubahan.");
    await segarkan();
  } catch (x) { kabari(x.message, { galat: true }); }
  btn.disabled = false; btn.textContent = "Tarik spreadsheet sekarang"; gambarKabar();
}

function menuOrang() {
  const el = h("div.tarik-turun");
  tarikTurun(el, h("button.tombol.polos", { type: "button" }, S.saya.nama.split(" ")[0]),
    [h("div", {}, h("strong", {}, S.saya.nama), h("p.redup", {}, S.saya.email), h("p.redup", {}, PERAN[S.saya.peran])),
      h("button.tombol", { type: "button", onclick: gantiSandi }, "Ganti kata sandi"),
      h("button.tombol", { type: "button", onclick: keluar }, "Keluar")]);
  return el;
}

function gantiSandi() {
  const [f] = formulir("Ganti kata sandi", [bidangIsian("Kata sandi baru", { type: "password", name: "sandi", autocomplete: "new-password", minlength: 8, maxlength: 72 }, "Paling sedikit 8 huruf atau angka.")], "Simpan", async (d) => {
    const { error } = await sb.auth.updateUser({ password: d.sandi });
    if (error) throw new Galat(error.code === "same_password" ? "Kata sandinya sama dengan yang lama. Pakai yang lain." : error.code === "weak_password" ? "Kata sandi terlalu mudah ditebak. Pakai yang lebih panjang." : GANGGUAN);
    kotak.close(); kabari("Kata sandi diganti");
  });
  const kotak = dialog(f);
}

// ================================================================ alamat halaman

let tampilan = null; // { jalur, perbarui(param), data(ids), tutup() }

function bacaAlamat() {
  const [jalur, cari = ""] = (location.hash.replace(/^#\/?/, "") || "").split("?");
  return { jalur, param: Object.fromEntries(new URLSearchParams(cari)) };
}
const tulisAlamat = (jalur, param) => { const p = new URLSearchParams(Object.entries(param).filter(([, v]) => v)).toString(); return `#/${jalur}${p ? "?" + p : ""}`; };

function rute() {
  const { jalur, param } = bacaAlamat();
  if (jalur === "atur-sandi" && param.token) return HalamanAturSandi(param);
  if (!S.saya) return jalur === "daftar" ? HalamanDaftar(param) : HalamanMasuk();
  if (S.saya.status !== "aktif") return HalamanMenunggu();
  if (jalur === "berkas") return void (history.replaceState(null, "", tulisAlamat(`berkas-${TAHUN_AWAL}`, param)), rute()); // alamat lama
  const tahun = Number(/^berkas-(\d{4})$/.exec(jalur)?.[1]);
  const halaman = tahun ? (p) => HalamanPapan(p, tahun) : { "kib-a": HalamanKib, akun: admin() ? HalamanAkun : null }[jalur] || HalamanRekap;
  const nama = halaman === HalamanRekap ? "rekap" : jalur;
  if (!wadah.querySelector(".rangka")) { kerangka(); tampilan = null; }
  gambarMenu(nama);
  if (tampilan?.jalur !== nama) {
    tampilan?.tutup?.();
    if (tampilan) pendengar.delete(tampilan.data);
    document.body.classList.remove("ada-bilah");
    tampilan = { jalur: nama, ...halaman(param) };
    if (tampilan.data) pendengar.add(tampilan.data);
    scrollTo(0, 0);
  } else tampilan.perbarui?.(param);
  sesuaikanLaci(param.id);
}
addEventListener("hashchange", rute);

// ================================================================ daftar maya dan saringan (dipakai papan dan KIB A)

// Hanya baris yang terlihat yang digambar, supaya ribuan bidang tetap ringan di HP
class DaftarMaya {
  constructor({ buat, isi, tinggi, sela = 4 }) {
    Object.assign(this, { buat, isiBaris: isi, tinggi, sela, daftar: [], letak: [0], lebar: 0, simpul: new Map(), baru: new Set() });
    this.isi = h("div.isi-maya");
  }
  pasang(gulir) {
    this.gulir = gulir;
    gulir.addEventListener("scroll", () => this.gambar(), { passive: true });
    new ResizeObserver(() => { const ubah = gulir.clientWidth !== this.lebar; if (ubah) this.ukur(); this.gambar(ubah); }).observe(gulir);
  }
  atur(daftar) { this.daftar = daftar; this.isi.hidden = !daftar.length; this.ukur(); this.gambar(true); }
  ukur() { // letak atas tiap baris, karena tingginya bisa berbeda
    this.lebar = this.gulir.clientWidth;
    let y = 0;
    this.letak = [0, ...this.daftar.map((k) => (y += this.tinggi(k)))];
    this.isi.style.height = `${y}px`;
  }
  barisDi(y) { // baris yang memuat posisi y
    let a = 0, b = this.daftar.length;
    while (a < b) { const m = (a + b) >> 1; if (this.letak[m + 1] <= y) a = m + 1; else b = m; }
    return a;
  }
  gambar(paksa = false) {
    const atas = this.gulir.scrollTop - this.isi.offsetTop, layar = this.gulir.clientHeight || 600;
    const dari = Math.max(0, this.barisDi(atas) - this.sela), sampai = Math.min(this.daftar.length, this.barisDi(atas + layar) + 1 + this.sela);
    const tampak = new Set();
    for (let i = dari; i < sampai; i++) {
      const k = this.daftar[i];
      tampak.add(k.id);
      let el = this.simpul.get(k.id);
      if (!el) { el = this.buat(k); this.simpul.set(k.id, el); this.isi.append(el); this.isiBaris(el, k, i); }
      else if (paksa) this.isiBaris(el, k, i);
      if (this.baru.delete(k.id)) { el.classList.remove("baru"); void el.offsetWidth; el.classList.add("baru"); }
      el.style.transform = `translateY(${this.letak[i]}px)`;
    }
    for (const [id, el] of this.simpul) if (!tampak.has(id)) { el.remove(); this.simpul.delete(id); }
  }
  tunjukkan(id) {
    const i = this.daftar.findIndex((k) => k.id === id);
    if (i < 0) return;
    const y = this.letak[i], t = this.letak[i + 1] - y;
    if (y < this.gulir.scrollTop || y > this.gulir.scrollTop + this.gulir.clientHeight - this.isi.offsetTop - t) this.gulir.scrollTop = Math.max(0, y - t);
    this.gambar();
  }
}

const nomorBidang = (k) => [k.kib, k.kib?.split(".")[0], k.berkas].filter(Boolean); // KIB induk mencakup pecahannya
// Kata pencarian. Beberapa KIB ID atau nomor berkas sekaligus (ditempel dari spreadsheet) berarti cocok dengan salah satunya.
function bacaCari(q) {
  const kata = q.toLowerCase().replace(/(\d{3,}),(\d{1,2})(?=[\s;,]|$)/g, "$1.$2").split(/[\s;,]+/).filter(Boolean);
  const ids = kata.length > 1 && kata.every((w) => /^\d+(\.\d+|\/20\d\d)?$/.test(w)) ? [...new Set(kata)] : null;
  if (!ids) return { cocok: (k) => kata.every((w) => k.cari.includes(w)), ids };
  const s = new Set(ids);
  return { cocok: (k) => nomorBidang(k).some((x) => s.has(x)), ids };
}
const lolosSaring = (k, f) => (!f.kec || k.kec === f.kec) && (!f.kel || k.kel === f.kel) && (!f.jenis || k.jenis === f.jenis) && (!f.ket || k.ket === f.ket);
const hitungUnik = (daftar, ambil) => {
  const m = new Map(); for (const k of daftar) m.set(ambil(k), (m.get(ambil(k)) || 0) + 1);
  return [...m].sort((a, b) => (a[0] === BELUM_DIISI) - (b[0] === BELUM_DIISI) || susunan.compare(a[0], b[0]));
};
const opsi = (d) => d.map(([v, n]) => h("option", { value: v }, `${v} (${format0.format(n)})`));

const SARING_KOSONG = { q: "", kec: "", kel: "", jenis: "", ket: "" };
function buatSaringan({ f, saatUbah, opsiKet, urutan, kanan = [] }) {
  const pilihan = (nama, label) => h("select", { "aria-label": label, onchange: (e) => { f[nama] = e.target.value; if (nama === "kec") f.kel = ""; saatUbah(); } });
  const isian = { kec: pilihan("kec", "Kecamatan"), kel: pilihan("kel", "Kelurahan"), jenis: pilihan("jenis", "Jenis peruntukan"), ket: pilihan("ket", "Keterangan") };
  const urut = h("select.urut", { "aria-label": "Urutkan", onchange: () => { f.urut = urut.value; saatUbah(); } }, Object.entries(urutan).map(([v, [n]]) => h("option", { value: v }, `Urut: ${n}`)));
  const cari = h("input", {
    type: "search", placeholder: "Cari KIB ID, peruntukan, nomor berkas", title: "Beberapa KIB ID atau nomor berkas bisa dicari sekaligus, pisahkan dengan spasi", "aria-label": "Cari bidang",
    oninput: tunda(() => { f.q = cari.value; saatUbah(); }, 120),
    onpaste: (e) => { // satu kolom KIB ID dari spreadsheet: baris barunya dijadikan spasi
      const teks = e.clipboardData?.getData("text/plain") || "";
      if (!/[\n\t]/.test(teks.trim())) return;
      e.preventDefault(); cari.setRangeText(teks.trim().replace(/\s+/g, " "), cari.selectionStart, cari.selectionEnd, "end"); cari.dispatchEvent(new Event("input"));
    },
  });
  const bersih = h("button.tombol.polos", { type: "button", hidden: true, onclick: () => { Object.assign(f, SARING_KOSONG); cari.value = ""; saatUbah(); } }, "Hapus saringan");
  const el = h("div.saringan", { role: "search" }, h("div.cari", {}, cari), h("button.tombol.tombol-saring", { type: "button", onclick: () => el.classList.toggle("terbuka") }, "Saring"),
    isian.kec, isian.kel, isian.jenis, isian.ket, bersih, h("div.ujung", {}, urut, kanan));
  return {
    el,
    tulis: () => { cari.value = f.q; },
    isi(semua) {
      const pasang = (nama, kosong, daftar) => {
        if (f[nama] && !daftar.some(([v]) => v === f[nama])) daftar = [...daftar, [f[nama], 0]];
        ganti(isian[nama], h("option", { value: "" }, kosong), opsi(daftar));
      };
      pasang("kec", "Kecamatan", hitungUnik(semua, (k) => k.kec));
      pasang("kel", "Kelurahan", hitungUnik(f.kec ? semua.filter((k) => k.kec === f.kec) : semua, (k) => k.kel));
      pasang("jenis", "Jenis", hitungUnik(semua, (k) => k.jenis));
      ganti(isian.ket, h("option", { value: "" }, "Keterangan"), opsiKet(semua));
      if (f.ket && ![...isian.ket.options].some((o) => o.value === f.ket)) isian.ket.append(opsi([[f.ket, 0]])[0]);
      for (const [nama, s] of Object.entries(isian)) { s.value = f[nama]; s.classList.toggle("terisi", Boolean(f[nama])); }
      urut.value = f.urut;
      bersih.hidden = !Object.keys(SARING_KOSONG).some((n) => f[n]);
    },
  };
}
const bacaSaring = (f, p, urutan, urutAwal) => Object.assign(f, { q: p.q || "", kec: p.kec || "", kel: p.kel || "", jenis: p.jenis || "", ket: p.ket || "", urut: urutan[p.urut] ? p.urut : urutAwal });

// ================================================================ papan berkas per tahun

// Kartu yang namanya tidak muat satu baris dibuat lebih tinggi. Lebar tiap teks diukur sekali saja.
const kanvas = document.createElement("canvas").getContext("2d"), lebarTeks = new Map();
function ukurTeks(teks, huruf) {
  const kunci = `${huruf}|${teks}`;
  if (!lebarTeks.has(kunci)) { kanvas.font = `${huruf} Overpass, system-ui, sans-serif`; lebarTeks.set(kunci, kanvas.measureText(teks).width); }
  return lebarTeks.get(kunci);
}
document.fonts?.addEventListener?.("loadingdone", () => { lebarTeks.clear(); siarkan([]); });
const URUTAN = {
  terakhir: ["Terakhir digeser", (a, b) => b.pada - a.pada || a.urut - b.urut],
  kib: ["KIB ID", (a, b) => a.urut - b.urut || susunan.compare(a.id, b.id)],
  berkas: ["Nomor berkas", (a, b) => a.urutBerkas - b.urutBerkas || a.urut - b.urut],
  lokasi: ["Kelurahan", (a, b) => susunan.compare(a.kec, b.kec) || susunan.compare(a.kel, b.kel) || susunan.compare(a.guna, b.guna)],
  guna: ["Peruntukan A-Z", (a, b) => susunan.compare(a.guna, b.guna) || a.urut - b.urut],
  luas: ["Luas terbesar", (a, b) => (b.luas ?? -1) - (a.luas ?? -1) || a.urut - b.urut],
};

class Lajur {
  constructor(tahap, tahun, papan) {
    this.tahap = tahap; this.tahun = tahun; this.papan = papan;
    this.maya = new DaftarMaya({ buat: (k) => h("button.kartu", { type: "button", data: { id: k.id } }), isi: papan.isiKartu, tinggi: (k) => (this.duaBaris(k) ? 125 : 106) }); // termasuk jarak 8 px
    this.kosong = h("p.kosong", { hidden: true });
    this.gulir = h("div.gulir", { tabindex: "-1" }, this.kosong, this.maya.isi);
    this.jumlah = h("span.angka"); this.nama = h("h2"); this.luas = h("span"); this.semua = h("button.tautan", { type: "button", onclick: () => papan.pilihSemua(this) }, "Pilih semua");
    this.el = h("section.lajur", { data: { tahap } }, h("div.plang", { data: { tahap } }, this.nama, this.jumlah), h("div.bawah-plang", {}, this.luas, this.semua), this.gulir);
    this.maya.pasang(this.gulir);
  }
  get daftar() { return this.maya.daftar; }
  duaBaris(k) { // 40 = jarak tepi lajur dan tepi kartu. Di lajur lebar, luas ada di samping nama
    return ukurTeks(k.guna, "600 15px") > this.gulir.clientWidth - 40 - (this.el.clientWidth >= 260 ? ukurTeks(m2(k.luas).replace(/\d/g, "0"), "400 13px") + 12 : 0) - 2; // angkanya dicetak sama lebar
  }
  atur(daftar, total) {
    const nama = namaTahap(this.tahap, this.tahun);
    this.nama.textContent = nama;
    this.jumlah.textContent = format0.format(daftar.length);
    this.el.setAttribute("aria-label", `${nama}, ${format0.format(daftar.length)} bidang`);
    this.luas.textContent = daftar.length !== total ? `dari ${format0.format(total)} bidang` : daftar.length ? m2Bulat(daftar.reduce((n, k) => n + (k.luas || 0), 0)) : "";
    this.semua.hidden = !this.papan.modePilih || !daftar.length;
    this.kosong.hidden = daftar.length > 0;
    ganti(this.kosong, total ? "Tidak ada yang cocok dengan pencarian ini." : ["Belum ada bidang. ", this.tahap === "rencana" && bolehUbah() && h("a", { href: "#/kib-a" }, "Pilih dari KIB A")]);
    this.maya.atur(daftar);
  }
}

function HalamanPapan(param, tahun) {
  document.title = `Berkas ${tahun} | SI-KIB`;
  const KOLOM = kolomPapan(tahun);
  const f = { ...SARING_KOSONG, urut: "terakhir" };
  const papan = { modePilih: false, pilih: new Set(), terakhirDipilih: null };
  papan.isiKartu = (el, k) => {
    ganti(el, h("span.kib", {}, berlabel("KIB ID", k.kib)), h("span.nomor", {}, berlabel("Nomor Berkas", k.berkas)), h("span.guna", {}, rapat(k.guna)), h("span.luas", {}, m2(k.luas)),
      h("span.lokasi", {}, h("span.kel", {}, k.kel === BELUM_DIISI ? "-" : k.kel), h("span.kec", {}, k.kec === BELUM_DIISI ? "-" : k.kec)));
    el.classList.toggle("dua", Boolean(lajur[k.tahap]?.duaBaris(k)));
    el.classList.toggle("dipilih", papan.pilih.has(k.id));
    el.classList.toggle("dibuka", laciTerbuka === k.id);
    if (papan.modePilih) el.setAttribute("aria-pressed", String(papan.pilih.has(k.id))); else el.removeAttribute("aria-pressed");
  };
  const lajur = Object.fromEntries(KOLOM.map((t) => [t, new Lajur(t, tahun, papan)]));
  const lajurKartu = (id) => { const k = S.kartu.get(id); return k?.tahun === tahun ? lajur[k.tahap] : undefined; };
  const milik = () => [...S.kartu.values()].filter((k) => k.tahun === tahun);
  const sebelum = new Map();

  const tombolPilih = h("button.tombol", { type: "button", "aria-pressed": "false", onclick: () => aturModePilih(!papan.modePilih) }, "Pilih banyak");
  const saringan = buatSaringan({
    f, urutan: URUTAN, kanan: bolehUbah() && tombolPilih, saatUbah: () => { simpanAlamat(); hitung(); },
    opsiKet: (semua) => { // dikelompokkan per kolom
      const digeser = semua.filter((k) => k.ket === DIGESER).length;
      return [digeser > 0 && opsi([[DIGESER, digeser]]), KOLOM.map((t) => [t, hitungUnik(semua.filter((k) => k.tahap === t && k.ket !== DIGESER), (k) => k.ket)]).filter(([, d]) => d.length).map(([t, d]) => h("optgroup", { label: namaTahap(t, tahun) }, opsi(d)))];
    },
  });
  const simpanAlamat = () => history.replaceState(history.state, "", tulisAlamat(`berkas-${tahun}`, { ...f, urut: f.urut === "terakhir" ? "" : f.urut, id: laciTerbuka }));

  function hitung(berubah) {
    const semua = milik(), { cocok } = bacaCari(f.q);
    saringan.isi(semua);
    const kolom = Object.fromEntries(KOLOM.map((t) => [t, []])), total = Object.fromEntries(KOLOM.map((t) => [t, 0]));
    for (const k of semua) { if (!lajur[k.tahap]) continue; total[k.tahap]++; if (lolosSaring(k, f) && cocok(k)) kolom[k.tahap].push(k); }
    // kartu yang baru pindah kolom diberi tanda sebentar
    if (berubah) for (const id of berubah) { const l = lajurKartu(id); if (l && sebelum.get(id) !== l.tahap) l.maya.baru.add(id); }
    for (const t of KOLOM) lajur[t].atur(kolom[t].sort(URUTAN[f.urut][1]), total[t]);
    sebelum.clear(); for (const k of semua) sebelum.set(k.id, k.tahap);
    for (const id of papan.pilih) if (!lajurKartu(id)) papan.pilih.delete(id);
    gambarBilah();
  }
  const gambarSemua = () => { for (const t of KOLOM) lajur[t].maya.gambar(true); };

  // ---- memilih banyak kartu
  const bilah = h("div.bilah-pilih", { hidden: true, role: "region", "aria-label": "Bidang terpilih" });
  function aturModePilih(nyala) {
    papan.modePilih = nyala;
    if (!nyala) { papan.pilih.clear(); papan.terakhirDipilih = null; }
    tombolPilih.setAttribute("aria-pressed", String(nyala));
    tombolPilih.textContent = nyala ? "Selesai memilih" : "Pilih banyak";
    for (const t of KOLOM) lajur[t].semua.hidden = !nyala || !lajur[t].daftar.length;
    gambarSemua(); gambarBilah();
  }
  const pindahkanPilihan = async (ke) => { if (await pindahkan([...papan.pilih], ke)) aturModePilih(false); };
  function gambarBilah() {
    bilah.hidden = !papan.modePilih;
    document.body.classList.toggle("ada-bilah", papan.modePilih);
    if (!papan.modePilih) return;
    const n = papan.pilih.size;
    let luas = 0; for (const id of papan.pilih) luas += S.kartu.get(id)?.luas || 0;
    ganti(bilah, h("span", {}, n ? h("strong", {}, `${format0.format(n)} bidang dipilih`) : "Tekan kartu yang mau dipindahkan", n > 0 && `, ${m2Bulat(luas)}`),
      n > 0 && h("div.ke", {}, "Pindahkan ke", KOLOM.map((t) => h("button.plang.plang-kecil", { type: "button", data: { tahap: t }, onclick: () => pindahkanPilihan(t) }, namaTahap(t, tahun))),
        h("button.tombol", { type: "button", onclick: () => pindahkanPilihan("kib_a") }, kembaliKeKib(tahun))));
  }
  papan.pilihSemua = (l) => {
    const semuaTerpilih = l.daftar.every((k) => papan.pilih.has(k.id));
    for (const k of l.daftar) semuaTerpilih ? papan.pilih.delete(k.id) : papan.pilih.add(k.id);
    gambarSemua(); gambarBilah();
  };
  function pilihKartu(id, rentang) {
    pilihRentang(papan, lajurKartu(id).daftar, id, rentang);
    gambarSemua(); gambarBilah();
  }

  // ---- geser dan jatuhkan
  const area = h(`div.lajur-lajur${bolehUbah() ? ".boleh-geser" : ""}`, {}, KOLOM.map((t) => lajur[t].el));
  let g = null, abaikanKlik = false;

  function angkat() {
    clearTimeout(g.tunggu);
    if (!lajurKartu(g.id)) return batalGeser();
    g.aktif = true; g.dari = S.kartu.get(g.id).tahap;
    g.ids = papan.pilih.has(g.id) ? [...papan.pilih] : [g.id];
    const kotak = g.el.getBoundingClientRect();
    g.ox = g.x0 - kotak.left; g.oy = g.y0 - kotak.top;
    g.hantu = g.el.cloneNode(true);
    g.hantu.className = `kartu hantu${lajur[g.dari].el.clientWidth >= 260 ? " lebar" : ""}${g.el.classList.contains("dua") ? " dua" : ""}`; g.hantu.style.width = `${kotak.width}px`; g.hantu.removeAttribute("data-id"); g.hantu.setAttribute("aria-hidden", "true");
    if (g.ids.length > 1) g.hantu.append(h("span.jumlah", {}, format0.format(g.ids.length)));
    document.body.append(g.hantu);
    document.body.classList.add("sedang-geser");
    for (const id of g.ids) lajurKartu(id)?.maya.simpul.get(id)?.classList.add("diangkat");
    if (g.jenis === "touch") navigator.vibrate?.(12);
    gerakkan(); dorong();
  }
  function gerakkan() {
    g.hantu.style.transform = `translate(${g.x - g.ox}px, ${g.y - g.oy}px) rotate(1.5deg)`;
    let tujuan = null;
    for (const t of KOLOM) {
      const r = lajur[t].el.getBoundingClientRect();
      if (g.x >= r.left - 5 && g.x <= r.right + 5 && g.y >= r.top - 40 && g.y <= r.bottom + 40) tujuan = t;
    }
    if (tujuan === g.tujuan) return;
    if (g.tujuan) lajur[g.tujuan].el.classList.remove("tujuan");
    g.tujuan = tujuan;
    if (tujuan && tujuan !== g.dari) lajur[tujuan].el.classList.add("tujuan");
  }
  function dorong() { // papan ikut bergeser saat kartu didekatkan ke tepi layar
    if (!g?.aktif) return;
    const r = area.getBoundingClientRect(), tepi = 56;
    const laju = g.x < r.left + tepi ? -(r.left + tepi - g.x) : g.x > r.right - tepi ? g.x - (r.right - tepi) : 0;
    if (laju) { area.scrollLeft += Math.max(-16, Math.min(16, laju / 3)); gerakkan(); }
    requestAnimationFrame(dorong);
  }
  function batalGeser() {
    if (!g) return;
    clearTimeout(g.tunggu);
    if (g.aktif) {
      g.hantu.remove(); document.body.classList.remove("sedang-geser");
      if (g.tujuan) lajur[g.tujuan].el.classList.remove("tujuan");
      for (const el of area.querySelectorAll(".diangkat")) el.classList.remove("diangkat");
    }
    g = null;
  }
  area.addEventListener("pointerdown", (e) => {
    abaikanKlik = false;
    if (e.button !== 0 || !e.isPrimary || !bolehUbah()) return;
    const el = e.target.closest(".kartu");
    if (!el) return;
    g = { id: el.dataset.id, el, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, jenis: e.pointerType, pid: e.pointerId, aktif: false, tujuan: null };
    if (e.pointerType === "touch") g.tunggu = setTimeout(() => g && !g.aktif && angkat(), 300);
  });
  const saatGerak = (e) => {
    if (!g || e.pointerId !== g.pid) return;
    g.x = e.clientX; g.y = e.clientY;
    if (!g.aktif) {
      const jauh = Math.hypot(g.x - g.x0, g.y - g.y0);
      if (g.jenis === "touch") { if (jauh > 9) batalGeser(); return; }
      if (jauh < 5) return;
      angkat(); return;
    }
    gerakkan();
  };
  const saatLepas = (e) => {
    if (!g || e.pointerId !== g.pid) return;
    if (!g.aktif) return batalGeser();
    const { ids, tujuan, id } = g;
    abaikanKlik = true; setTimeout(() => { abaikanKlik = false; }, 60);
    batalGeser();
    if (!tujuan || ids.every((x) => S.kartu.get(x)?.tahap === tujuan)) return;
    pindahkan(ids, tujuan).then((jadi) => { if (jadi && papan.modePilih && ids.length > 1) aturModePilih(false); });
    lajur[tujuan].maya.tunjukkan(id);
  };
  const saatBatal = (e) => { if (g && e.pointerId === g.pid) batalGeser(); };
  const saatTombol = (e) => {
    if (e.key !== "Escape") return;
    if (g?.aktif) { e.stopImmediatePropagation(); batalGeser(); } else if (papan.modePilih && !laciTerbuka) aturModePilih(false);
  };
  addEventListener("pointermove", saatGerak); addEventListener("pointerup", saatLepas); addEventListener("pointercancel", saatBatal); addEventListener("keydown", saatTombol, true);
  area.addEventListener("touchmove", (e) => { if (g?.aktif) e.preventDefault(); }, { passive: false });
  area.addEventListener("contextmenu", (e) => { if (g?.jenis === "touch") e.preventDefault(); });
  area.addEventListener("dragstart", (e) => e.preventDefault());
  area.addEventListener("click", (e) => {
    if (abaikanKlik) { abaikanKlik = false; return; }
    const el = e.target.closest(".kartu");
    if (!el) return;
    const id = el.dataset.id;
    if (bolehUbah() && (papan.modePilih || e.ctrlKey || e.metaKey)) { if (!papan.modePilih) aturModePilih(true); pilihKartu(id, e.shiftKey); } else bukaLaci(id);
  });

  ganti(isiHalaman, h("div.halaman-papan", {}, h("h1.hanya-pembaca", {}, `Berkas ${tahun}`), saringan.el, area, bilah));

  function perbarui(p) {
    bacaSaring(f, p, URUTAN, "terakhir"); saringan.tulis();
    hitung();
    if (lajur[p.kolom]) { area.scrollLeft = lajur[p.kolom].el.offsetLeft - 20; simpanAlamat(); }
    if (p.id) lajurKartu(p.id)?.maya.tunjukkan(p.id);
  }
  perbarui(param);
  return {
    perbarui, data: (ids) => { if (!g?.aktif) hitung(ids); else { const tunggu = setInterval(() => { if (!g?.aktif) { clearInterval(tunggu); hitung(ids); } }, 200); } }, laci: gambarSemua,
    tutup: () => { batalGeser(); removeEventListener("pointermove", saatGerak); removeEventListener("pointerup", saatLepas); removeEventListener("pointercancel", saatBatal); removeEventListener("keydown", saatTombol, true); },
  };
}
const kembaliKeKib = (tahun) => (tahun > TAHUN_AWAL ? `Keluarkan dari berkas ${tahun}` : "Kembalikan ke KIB A");

// klik biasa menambah atau membuang satu, klik dengan Shift mengambil semua di antaranya
function pilihRentang(p, daftar, id, rentang) {
  const i = rentang ? daftar.findIndex((k) => k.id === p.terakhirDipilih) : -1, j = daftar.findIndex((k) => k.id === id);
  if (i >= 0 && j >= 0) for (const k of daftar.slice(Math.min(i, j), Math.max(i, j) + 1)) p.pilih.add(k.id);
  else p.pilih.has(id) ? p.pilih.delete(id) : p.pilih.add(id);
  p.terakhirDipilih = id;
}

// ================================================================ KIB A: seluruh bidang, tempat memilih rencana

const URUTAN_KIB = {
  kib: ["KIB ID", (a, b) => a.urut - b.urut || susunan.compare(a.id, b.id)],
  guna: ["Peruntukan", (a, b) => susunan.compare(a.guna, b.guna)],
  kel: ["Kelurahan", (a, b) => (a.kel === BELUM_DIISI) - (b.kel === BELUM_DIISI) || susunan.compare(a.kel, b.kel)],
  kec: ["Kecamatan", (a, b) => (a.kec === BELUM_DIISI) - (b.kec === BELUM_DIISI) || susunan.compare(a.kec, b.kec) || susunan.compare(a.kel, b.kel)],
  luas: ["Luas", (a, b) => (b.luas ?? -1) - (a.luas ?? -1)],
  berkas: ["Nomor berkas", (a, b) => a.urutBerkas - b.urutBerkas],
  ket: ["Keterangan", (a, b) => susunan.compare(posisiSingkat(a), posisiSingkat(b))],
};
const layarSempit = matchMedia("(max-width: 900px)"); // barisnya disusun bertumpuk, sama dengan di gaya.css

function HalamanKib(param) {
  document.title = "KIB A | SI-KIB";
  const f = { ...SARING_KOSONG, urut: "kib" };
  const p = { pilih: new Set(), terakhirDipilih: null };
  let status = "belum", terbalik = false, cariTerakhir = "";
  // yang bisa dicentang: yang belum diproses (untuk dimasukkan) dan yang masih rencana (untuk dikeluarkan)
  const bisaDipilih = (k) => bolehUbah() && (k.tahap === "kib_a" || k.tahap === "rencana");
  const daftarStatus = () => [["belum", "Belum diproses"], ...daftarTahun().map((th) => [String(th), th > TAHUN_AWAL ? namaTahap("rencana", th) : `Berproses ${th}`]), ["sertipikat", "Bersertipikat"], ["semua", "Semua"]];

  const saringan = buatSaringan({ f, urutan: URUTAN_KIB, saatUbah: () => { terbalik = terbalik && f.urut === urutTerakhir; simpanAlamat(); hitung(); }, opsiKet: (semua) => opsi(hitungUnik(semua, (k) => k.ket)) });
  let urutTerakhir = f.urut;
  const tab = h("div.pilihan.tab-status", { role: "group", "aria-label": "Status bidang" });
  const catatan = h("p.catatan-cari", { role: "status", hidden: true });
  const kosong = h("p.kosong", { hidden: true });

  const buatBaris = (k) => h("div.baris-kib", { role: "row", data: { id: k.id } });
  function isiBaris(el, k, i) {
    el.setAttribute("aria-rowindex", String(i + 2));
    el.classList.toggle("dipilih", p.pilih.has(k.id));
    el.classList.toggle("dibuka", laciTerbuka === k.id);
    const kunci = [k.kib, k.guna, k.kel, k.kec, k.luas, k.berkas, k.tahap, posisiSingkat(k), p.pilih.has(k.id), bisaDipilih(k)].join("|");
    if (el.kunci === kunci) return; // isinya sama: jangan digambar ulang, supaya fokus papan ketik tidak hilang
    el.kunci = kunci;
    const cek = bisaDipilih(k) && h("input", { type: "checkbox", checked: p.pilih.has(k.id), "aria-label": `Pilih ${namaKib(k)}, ${k.guna}` });
    const tanda = h("i", { "aria-hidden": "true" });
    ganti(el, h("label.cek", { role: "cell" }, cek), h("span.kib.angka", { role: "cell" }, h("span.label-hp", {}, "KIB ID : "), k.kib || "-"), h("span.guna", { role: "cell" }, h("button", { type: "button" }, k.guna)),
      h("span.kel", { role: "cell" }, k.kel), h("span.kec", { role: "cell" }, k.kec), h("span.luas.angka", { role: "cell" }, k.luas === null ? "" : m2(k.luas)),
      h("span.berkas.angka", { role: "cell" }, h("span.label-hp", {}, "Nomor Berkas : "), k.berkas || "-"), h("span.ket", { role: "cell", data: { tahap: k.tahap }, title: posisiSingkat(k) }, tanda, h("span", {}, posisiSingkat(k))));
  }
  const maya = new DaftarMaya({ buat: buatBaris, isi: isiBaris, tinggi: () => (layarSempit.matches ? 98 : 42), sela: 8 });
  const cekSemua = h("input", { type: "checkbox", "aria-label": "Pilih semua yang tampil", onchange: () => { for (const k of maya.daftar) if (bisaDipilih(k)) cekSemua.checked ? p.pilih.add(k.id) : p.pilih.delete(k.id); gambarPilihan(); } });
  const kepala = h("div.baris-kib.kepala-kib", { role: "row", "aria-rowindex": "1" }, h("label.cek", { role: "columnheader" }, bolehUbah() && [cekSemua, h("span", {}, "Pilih semua yang tampil")]),
    Object.entries(URUTAN_KIB).map(([v, [n]]) => h(`span.${v}`, { role: "columnheader", data: { urut: v } }, h("button", { type: "button", onclick: () => { terbalik = f.urut === v && !terbalik; f.urut = v; urutTerakhir = v; simpanAlamat(); hitung(); } }, n))));
  const tabel = h(`div.gulir-kib${bolehUbah() ? "" : ".tanpa-cek"}`, { role: "table", "aria-label": "Daftar KIB A", tabindex: "-1" }, kepala, kosong, maya.isi);
  maya.pasang(tabel);
  const bilah = h("div.bilah-pilih", { hidden: true, role: "region", "aria-label": "Bidang terpilih" });

  const simpanAlamat = () => history.replaceState(history.state, "", tulisAlamat("kib-a", { status: status === "belum" ? "" : status, ...f, urut: f.urut === "kib" && !terbalik ? "" : (terbalik ? "-" : "") + f.urut, id: laciTerbuka }));

  function hitung() {
    const semua = [...S.kartu.values()], { cocok, ids } = bacaCari(f.q);
    const dalam = (k) => status === "semua" || k.status === status;
    const jumlah = {}, daftar = [];
    for (const k of semua) {
      if (!lolosSaring(k, f) || !cocok(k)) continue;
      jumlah[k.status] = (jumlah[k.status] || 0) + 1; jumlah.semua = (jumlah.semua || 0) + 1;
      if (dalam(k)) daftar.push(k);
    }
    saringan.isi(semua.filter(dalam));
    const pilihStatus = (v) => { status = v; simpanAlamat(); hitung(); tabel.scrollTop = 0; };
    ganti(tab, daftarStatus().map(([v, n]) => h("button", { type: "button", "aria-pressed": String(status === v), onclick: () => pilihStatus(v) }, n, " ", h("span.angka", {}, format0.format(jumlah[v] || 0)))));
    const urutkan = URUTAN_KIB[f.urut][1];
    maya.atur(daftar.sort((a, b) => (terbalik ? -1 : 1) * urutkan(a, b) || a.urut - b.urut));
    tabel.setAttribute("aria-rowcount", String(daftar.length + 1));
    for (const el of kepala.querySelectorAll("[data-urut]")) el.setAttribute("aria-sort", el.dataset.urut !== f.urut ? "none" : (f.urut === "luas") !== terbalik ? "descending" : "ascending");
    kosong.hidden = daftar.length > 0;
    if (!daftar.length) {
      const lain = daftarStatus().filter(([v]) => v !== "semua" && v !== status && jumlah[v]);
      ganti(kosong, lain.length ? ["Tidak ada yang cocok di sini. Ada di ", lain.map(([v, n], i) => [i > 0 && ", ", h("button.tautan", { type: "button", onclick: () => pilihStatus(v) }, `${n} (${format0.format(jumlah[v])})`)]), "."] : semua.some(dalam) ? "Tidak ada yang cocok dengan pencarian ini." : "Belum ada bidang.");
    }
    if (f.q !== cariTerakhir) { cariTerakhir = f.q; tabel.scrollTop = 0; }
    const ada = ids && new Set(semua.flatMap(nomorBidang)), hilang = ids ? ids.filter((x) => !ada.has(x)) : [];
    catatan.hidden = !ids;
    if (ids) catatan.textContent = `${format0.format(ids.length)} nomor dicari, ${format0.format(ids.length - hilang.length)} ditemukan.${hilang.length ? ` Tidak ada di KIB A: ${hilang.slice(0, 20).join(", ")}${hilang.length > 20 ? ` dan ${hilang.length - 20} lainnya` : ""}.` : ""}`;
    for (const id of p.pilih) { const k = S.kartu.get(id); if (!k || !bisaDipilih(k)) p.pilih.delete(id); }
    gambarPilihan(false);
  }

  function gambarPilihan(baris = true) {
    if (baris) maya.gambar(true);
    const bisa = maya.daftar.filter(bisaDipilih), terpilih = bisa.filter((k) => p.pilih.has(k.id)).length;
    cekSemua.disabled = !bisa.length; cekSemua.checked = bisa.length > 0 && terpilih === bisa.length; cekSemua.indeterminate = terpilih > 0 && terpilih < bisa.length;
    const dipilih = [...p.pilih].map((id) => S.kartu.get(id));
    bilah.hidden = !dipilih.length;
    document.body.classList.toggle("ada-bilah", dipilih.length > 0);
    if (!dipilih.length) return;
    const masuk = dipilih.filter((k) => k.tahap === "kib_a"), keluar = dipilih.filter((k) => k.tahap === "rencana");
    const jalankan = async (daftar, ke) => { if (await pindahkan(daftar.map((k) => k.id), ke)) { for (const k of daftar) p.pilih.delete(k.id); gambarPilihan(); } };
    const angkaDua = masuk.length && keluar.length;
    ganti(bilah, h("span", {}, h("strong", {}, `${format0.format(dipilih.length)} bidang dipilih`), `, ${m2Bulat(dipilih.reduce((n, k) => n + (k.luas || 0), 0))}`),
      h("div.ke", {}, masuk.length > 0 && h("button.plang.plang-kecil", { type: "button", data: { tahap: "rencana" }, onclick: () => jalankan(masuk, "rencana") }, `Masukkan ke ${namaTahap("rencana")}${angkaDua ? ` (${format0.format(masuk.length)})` : ""}`),
        keluar.length > 0 && h("button.tombol", { type: "button", onclick: () => jalankan(keluar, "kib_a") }, `Keluarkan dari ${namaTahap("rencana")}${angkaDua ? ` (${format0.format(keluar.length)})` : ""}`),
        h("button.tombol.polos", { type: "button", onclick: () => { p.pilih.clear(); gambarPilihan(); } }, "Batal pilih")));
  }

  maya.isi.addEventListener("click", (e) => {
    const id = e.target.closest(".baris-kib")?.dataset.id;
    if (!id) return;
    if (e.target.closest(".cek")) {
      if (e.target.tagName !== "INPUT") return; // klik pada label diteruskan ke kotaknya
      pilihRentang(p, maya.daftar.filter(bisaDipilih), id, e.shiftKey); gambarPilihan();
      maya.simpul.get(id)?.querySelector("input")?.focus({ preventScroll: true });
    } else bukaLaci(id);
  });
  const saatTombol = (e) => { if (e.key === "Escape" && !laciTerbuka && p.pilih.size && !document.querySelector("dialog[open]")) { p.pilih.clear(); gambarPilihan(); } };
  const saatLayar = () => hitung();
  addEventListener("keydown", saatTombol); layarSempit.addEventListener("change", saatLayar);

  ganti(isiHalaman, h("div.halaman-papan.halaman-kib", {}, h("h1.hanya-pembaca", {}, "KIB A"), h("div.baris-tab", {}, tab), saringan.el, catatan, tabel, bilah));

  function perbarui(q) {
    status = daftarStatus().some(([v]) => v === q.status) ? q.status : "belum";
    terbalik = q.urut?.startsWith("-") || false;
    bacaSaring(f, { ...q, urut: q.urut?.replace("-", "") }, URUTAN_KIB, "kib"); urutTerakhir = f.urut; saringan.tulis();
    hitung();
    if (q.id) maya.tunjukkan(q.id);
  }
  perbarui(param);
  return { perbarui, data: hitung, laci: () => maya.gambar(true), tutup: () => { removeEventListener("keydown", saatTombol); layarSempit.removeEventListener("change", saatLayar); } };
}

// ================================================================ rincian satu bidang (laci kanan)

let laci = null, laciTerbuka = "", asalFokus = null;

function bukaLaci(id) {
  asalFokus = document.activeElement;
  const { jalur, param } = bacaAlamat();
  const alamat = tulisAlamat(jalur || "rekap", { ...param, id });
  if (laciTerbuka) history.replaceState(history.state, "", alamat); else history.pushState({ laci: true }, "", alamat);
  sesuaikanLaci(id);
}
function tutupLaci() {
  if (history.state?.laci) return history.back();
  const { jalur, param } = bacaAlamat();
  delete param.id;
  history.replaceState(null, "", tulisAlamat(jalur, param));
  sesuaikanLaci("");
}
function sesuaikanLaci(id) {
  id = id && S.kartu.has(id) ? id : "";
  if (id === laciTerbuka && (!id || laci?.isConnected)) return;
  laciTerbuka = id;
  laci?.remove(); laci = null;
  document.body.classList.toggle("ada-laci", Boolean(id));
  tampilan?.laci?.();
  if (!id) { pendengar.delete(laciBerubah); asalFokus?.isConnected && asalFokus.focus?.({ preventScroll: true }); return; }
  laci = h("aside.laci", { "aria-label": "Rincian bidang", tabindex: "-1" });
  wadah.append(laci);
  pendengar.add(laciBerubah);
  isiLaci(null);
  laci.focus({ preventScroll: true });
  muatLaci();
}
addEventListener("keydown", (e) => { if (e.key === "Escape" && laciTerbuka && !document.querySelector("dialog[open]")) tutupLaci(); });

const laciBerubah = (ids) => { if (ids.includes(laciTerbuka)) { gambarPosisi(); muatLaci(); } };

async function muatLaci() {
  const id = laciTerbuka;
  try { const d = await rpc("detail_bidang", { p_id: id }); if (id === laciTerbuka) isiLaci(d); }
  catch (e) { if (id === laciTerbuka) kabari(e.message, { galat: true }); }
}

let kotakPosisi = null;
function gambarPosisi() {
  const k = S.kartu.get(laciTerbuka);
  if (!k || !kotakPosisi) return;
  const th = k.tahun, boleh = bolehUbah();
  if (!th) { // hanya ada di KIB A
    const bersertipikat = k.tahap === "sertipikat";
    ganti(kotakPosisi, h("h3", {}, bersertipikat ? "Bersertipikat" : "Belum diproses"), h("p.beda-sumber", {}, k.digeser ? `Dikembalikan dari papan. Di spreadsheet masih ${namaTahap(k.sumber)}.` : `Keterangan: ${k.ket}.`),
      boleh && !bersertipikat && h("button.plang.plang-kecil.aksi-posisi", { type: "button", data: { tahap: "rencana" }, onclick: () => pindahkan([k.id], "rencana") }, `Masukkan ke ${namaTahap("rencana")}`));
    return;
  }
  const sumber = k.rencana && k.sumber === "kib_a" ? null : k.sumber; // di spreadsheet belum terdaftar
  const ket = k.digeser ? (sumber ? `Di spreadsheet masih ${namaTahap(sumber)}${k.rincian === namaTahap(sumber) ? "" : `: ${k.rincian}`}.` : "Di spreadsheet belum terdaftar.")
    : !sumber ? `Keterangan di KIB A: ${k.rincian}.` : k.rincian !== namaTahap(k.tahap) ? `Keterangan: ${k.rincian}.` : "";
  ganti(kotakPosisi, h("h3", {}, `Berkas ${th}`),
    h("div.pilih-posisi", { role: "group", "aria-label": "Posisi berkas", data: { n: kolomPapan(th).length } }, kolomPapan(th).map((t) => h(`button${t === k.tahap ? ".plang" : ""}`, { type: "button", data: { tahap: t }, disabled: !boleh, "aria-pressed": String(t === k.tahap), onclick: () => pindahkan([k.id], t) }, namaTahap(t, th)))),
    ket && h("p.beda-sumber", {}, ket),
    boleh && h("button.tautan.kembali-kib", { type: "button", onclick: () => pindahkan([k.id], "kib_a") }, kembaliKeKib(th)));
}

function daftarFakta(baris) {
  const isi = baris.filter(([, v]) => v !== null && v !== undefined && v !== "");
  return isi.length ? h("dl.fakta", {}, isi.map(([a, b]) => [h("dt", {}, a), h("dd", {}, b)])) : null;
}

function isiLaci(d) {
  const k = S.kartu.get(laciTerbuka);
  if (!laci || !k) return;
  const catatanLama = laci.querySelector("textarea");
  const sedangMenulis = catatanLama && catatanLama.value !== catatanLama.dataset.asal ? catatanLama.value : null;
  const gulir = laci.querySelector(".laci-isi")?.scrollTop || 0;
  const r = d?.bidang.rinci || {};
  kotakPosisi = h("div");
  const kepala = h("div.laci-kepala", {},
    h("div", {}, h("p.nomor-laci", {}, berlabel("KIB ID", k.kib)), h("p.nomor-laci", {}, berlabel("Nomor Berkas", k.berkas)), h("h2", {}, k.guna),
      h("p", {}, k.kel === BELUM_DIISI && k.kec === BELUM_DIISI ? "Lokasi belum diisi" : [k.kel, k.kec].filter((x) => x !== BELUM_DIISI).join(", "))),
    h("button.tombol.polos.kecil", { type: "button", onclick: tutupLaci }, "Tutup"));

  const luasLain = [r.luas_kib !== undefined && r.luas_kib !== k.luas && `KIB ${m2(r.luas_kib)}`, r.luas_ukur !== undefined && r.luas_ukur !== k.luas && `hasil ukur ${m2(r.luas_ukur)}`].filter(Boolean).join(", ");
  const bagian = [
    r.cek?.length && h("div.perlu-cek", {}, h("strong", {}, "Perlu dicek di spreadsheet"), r.cek.map((c) => h("p", {}, c))),
    h("section", {}, kotakPosisi),
    h("section", {}, daftarFakta([
      ["Luas", luasLain ? `${m2(k.luas)} (${luasLain})` : m2(k.luas)],
      ["No. sertipikat", d?.bidang.no_sertipikat], ["Proses", r.keterangan_proses], ["Catatan BPN", r.catatan_bpn],
      ["Peta", r.link_maps?.startsWith("https://") && h("a", { href: r.link_maps, target: "_blank", rel: "noopener noreferrer" }, "Buka Google Maps")],
    ])),
  ];
  if (d) {
    if (r.batas_utara || r.batas_timur || r.batas_selatan || r.batas_barat) {
      const sisi = (n, v) => h(`div.${n}`, {}, h("b", {}, n[0].toUpperCase() + n.slice(1)), v || h("span.redup", {}, "belum diisi"));
      bagian.push(h("section", {}, h("h3", {}, "Batas tanah"), h("div.batas", {}, sisi("utara", r.batas_utara), sisi("barat", r.batas_barat),
        h("div.petak", {}, h("i"), h("i"), h("i"), h("i"), k.luas === null ? "" : m2(k.luas)), sisi("timur", r.batas_timur), sisi("selatan", r.batas_selatan))));
    }
    const asal = d.bidang.catatan || "";
    if (bolehUbah()) {
      const teks = h("textarea", { "aria-label": "Catatan", maxlength: 2000, placeholder: "Misalnya: GU belum ada, tunggu gambar ukur", data: { asal } });
      teks.value = sedangMenulis ?? asal;
      const simpan = h("button.tombol.kecil", { type: "button", hidden: teks.value === asal, onclick: async () => {
        simpan.disabled = true;
        try { await rpc("simpan_catatan", { p_id: k.id, p_catatan: teks.value }); teks.dataset.asal = teks.value; kabari("Catatan disimpan"); await muatLaci(); }
        catch (e) { kabari(e.message, { galat: true }); }
        simpan.disabled = false;
      } }, "Simpan catatan");
      teks.addEventListener("input", () => { simpan.hidden = teks.value === teks.dataset.asal; });
      bagian.push(h("section", {}, h("h3", {}, "Catatan"), h("div.isian", {}, teks, h("div", {}, simpan))));
    } else if (asal) bagian.push(h("section", {}, h("h3", {}, "Catatan"), h("p", {}, asal)));

    const data = daftarFakta([
      ["Alamat", r.alamat], ["Peruntukan", r.peruntukan_asli], ["SKPD", r.skpd], ["Status di KIB A", r.status_kib], ["Jenis barang", r.nama_barang], ["Kode barang", r.kode_barang], ["NIBAR", r.nibar], ["No. register", r.no_reg],
      ["Tahun perolehan", r.tahun_perolehan], ["Harga", r.harga !== undefined && `Rp${angka(r.harga)}`], ["Asal usul", r.asal_usul], ["Status tanah", r.status_tanah], ["PIC ukur/berkas", r.pic], ["Gambar Respati", r.respati], ["Verifikasi BKAD", r.verif_bkad],
    ]);
    if (data) bagian.push(h("section", {}, h("h3", {}, "Data KIB A"), data));
    bagian.push(h("section", {}, h("h3", {}, "Riwayat"), d.riwayat.length ? h("ol.riwayat", {}, d.riwayat.map((x) => h("li", {}, h("span", {}, kalimatRiwayat(x)), h("time", { datetime: x.pada }, waktu(x.pada))))) : h("p.redup", {}, "Belum pernah digeser.")));
  } else bagian.push(h("p.redup", {}, "Memuat rincian"));

  ganti(laci, kepala, h("div.laci-isi", {}, bagian));
  laci.querySelector(".laci-isi").scrollTop = gulir;
  gambarPosisi();
}
// "memasukkan X ke Rencana 2027", "memindahkan X dari Loket ke PHP", dan seterusnya
function kalimatPindah(x, apa) {
  const dari = x.dari && namaTahap(x.dari, x.tahun), ke = x.ke && namaTahap(x.ke, x.tahun);
  if (x.ke === "rencana" && x.dari !== "rencana") return ["memasukkan ", apa, ` ke ${ke}`];
  if (x.dari === "rencana" && x.ke === "kib_a") return ["mengeluarkan ", apa, ` dari ${dari}`];
  if (x.ke === "kib_a") return ["mengembalikan ", apa, " ke KIB A"];
  return ["memindahkan ", apa, dari ? ` dari ${dari}` : "", ke ? ` ke ${ke}` : ""];
}
const kalimatRiwayat = (x) =>
  x.jenis === "geser" ? [x.nama, " ", kalimatPindah(x, "bidang ini")]
    : x.jenis === "sinkron" ? `Posisi di spreadsheet berubah, pindah dari ${namaTahap(x.dari, x.tahun)} ke ${namaTahap(x.ke, x.tahun)}`
      : x.isi ? `${x.nama} menulis catatan: ${x.isi}` : `${x.nama} menghapus catatan`;

// ================================================================ rekap

// Pembagian seluruh KIB A: tiap bidang masuk tepat satu kelompok
const kelompokKib = () => [["sertipikat", "sertipikat", "Bersertipikat"], ...daftarTahun().map((th) => (th > TAHUN_AWAL ? [String(th), "rencana", namaTahap("rencana", th)] : [String(th), "proses", `Berproses ${th}`])), ["belum", "kib_a", "Belum diproses"]];

let arah = null;
function pasangArah(el, teks) { // keterangan saat batang disentuh kursor
  const buka = (e) => { arah?.remove(); arah = h("div.keterangan-arah", {}, teks); document.body.append(arah); pindah(e); };
  const pindah = (e) => { if (!arah) return; const r = arah.getBoundingClientRect(); arah.style.left = `${Math.min(innerWidth - r.width - 8, Math.max(8, e.clientX + 12))}px`; arah.style.top = `${Math.max(8, e.clientY - r.height - 10)}px`; };
  el.addEventListener("pointerenter", buka); el.addEventListener("pointermove", pindah); el.addEventListener("pointerleave", () => { arah?.remove(); arah = null; });
  return el;
}
function batang(bagian, total, label) {
  const el = h("div.batang", { role: "img", "aria-label": `${label}: ${bagian.filter((b) => b[2]).map((b) => `${b[1]} ${format0.format(b[2])}`).join(", ") || "kosong"}` });
  for (const [warna, nama, n] of bagian) {
    if (!n) continue;
    const i = h("i"); i.style.width = `${(n / total) * 100}%`; i.style.setProperty("--isi", `var(--${warna})`);
    el.append(pasangArah(i, `${nama}: ${format0.format(n)} bidang (${persen(n, total)})`));
  }
  return el;
}
const legenda = (butir) => h("ul.legenda", {}, butir.map(([warna, teks]) => { const i = h("i", { "aria-hidden": "true" }); i.style.setProperty("--isi", `var(--${warna})`); return h("li", {}, i, teks); }));

function HalamanRekap() {
  document.title = "Rekap | SI-KIB";
  const halaman = h("div.halaman");
  ganti(isiHalaman, halaman);
  let per = "kec", lingkup = "kib", terbuka = new Set(), aktivitas = null;

  const muatAktivitas = tunda(async () => { try { aktivitas = await rpc("aktivitas", { p_batas: 10 }); gambar(); } catch { /* bagian ini boleh terlambat */ } }, 60);
  const pilihan = (label, butir, kini, atur) => h("div.pilihan", { role: "group", "aria-label": label }, butir.map(([v, n]) => h("button", { type: "button", "aria-pressed": String(kini === v), onclick: () => { atur(v); gambar(); } }, n)));

  function gambar() {
    const semua = [...S.kartu.values()], tahunan = daftarTahun(), KELOMPOK = kelompokKib();
    const luas = (d) => d.reduce((n, k) => n + (k.luas || 0), 0), pada = (d, t) => d.filter((k) => k.tahap === t);

    // ---- satu baris per tahun: capaian di kiri, posisi berkas di kanan
    const barisTahun = (th) => {
      const d = semua.filter((k) => k.tahun === th), target = Number(S.target[th]) || 0;
      const terbit = pada(d, "sertipikat").length, diBpn = d.filter((k) => DI_BPN.includes(k.tahap)).length, rencana = pada(d, "rencana").length;
      const bagian = kolomPapan(th).reverse().map((t) => [t, t === "sertipikat" ? "Terbit" : namaTahap(t, th), pada(d, t).length]);
      const mulai = terbit > 0 || th === TAHUN_AWAL, utama = mulai ? terbit : d.length;
      return h("section.tahunan", {},
        h("div.capaian", {},
          h("div.kepala-bagian", {}, h("h2", {}, `Berkas ${th}`), admin() && h("button.tautan", { type: "button", onclick: () => ubahTarget(th) }, target ? "Ubah target" : `Isi target ${th}`)),
          h("p.besar", {}, h("strong", {}, format0.format(utama)), target ? ` dari target ${format0.format(target)} ${mulai ? "sudah terbit" : "masuk rencana"}` : mulai ? " sertipikat sudah terbit" : " bidang masuk rencana"),
          d.length > 0 && batang(bagian, Math.max(target, d.length), `Berkas ${th}`),
          d.length ? (target > 0 || diBpn > 0) && h("p.redup", {}, [target > 0 && `${persen(utama, target)} dari target`, diBpn > 0 && `${format0.format(diBpn)} berkas masih di BPN`, rencana > 0 && mulai && `${format0.format(rencana)} masih rencana`].filter(Boolean).join(", "))
            : h("p", {}, "Masih kosong. ", bolehUbah() && [h("a", { href: "#/kib-a" }, "Pilih bidangnya dari KIB A"), "."])),
        h("div.deret-plang", {}, kolomPapan(th).map((t) => { const x = pada(d, t); return h(`a.plang${x.length ? "" : ".kosong"}`, { href: tulisAlamat(`berkas-${th}`, { kolom: t }), data: { tahap: t } }, h("b", {}, namaTahap(t, th)), h("strong", {}, format0.format(x.length)), h("span", {}, m2Bulat(luas(x)))); })));
    };

    // ---- seluruh KIB A
    const jumlahStatus = (d) => Object.fromEntries(KELOMPOK.map(([st]) => [st, d.filter((k) => k.status === st).length]));
    const nSemua = jumlahStatus(semua);
    const blokKib = h("section.capaian", {}, h("div.kepala-bagian", {}, h("h2", {}, "KIB A"), h("a", { href: "#/kib-a" }, "Buka daftar KIB A")),
      h("p.besar", {}, h("strong", {}, format0.format(nSemua.sertipikat)), ` dari ${format0.format(semua.length)} bidang sudah bersertipikat (${persen(nSemua.sertipikat, semua.length)})`),
      batang(KELOMPOK.map(([st, w, n]) => [w, n, nSemua[st]]), semua.length, "KIB A"),
      legenda(KELOMPOK.map(([st, w, n]) => [w, h("a", { href: tulisAlamat("kib-a", { status: st === "belum" ? "" : st }) }, `${n} ${format0.format(nSemua[st])}`)])));

    // ---- tabel per wilayah atau per jenis, untuk seluruh KIB A atau berkas satu tahun
    const th = lingkup === "kib" ? 0 : Number(lingkup), isi = th ? semua.filter((k) => k.tahun === th) : semua;
    const kolom = th ? kolomPapan(th).map((t) => ({ nama: namaTahap(t, th), ambil: (k) => k.tahap === t, ke: (p) => tulisAlamat(`berkas-${th}`, { ...p, kolom: t }), warna: t }))
      : [...KELOMPOK].reverse().map(([st, w, n]) => ({ nama: n, ambil: (k) => k.status === st, ke: (p) => tulisAlamat("kib-a", { ...p, status: st === "belum" ? "" : st }), warna: w }));
    const urutanBatang = [...kolom].reverse();
    const kelompok = (daftar, ambil) => [...kelompokkan(daftar, ambil)].sort((a, b) => (a[0] === BELUM_DIISI) - (b[0] === BELUM_DIISI) || (per === "kec" ? (a[0] === "Kabupaten Bogor") - (b[0] === "Kabupaten Bogor") || susunan.compare(a[0], b[0]) : b[1].length - a[1].length));
    const baris = (nama, daftar, param, { anakAda, kelas } = {}) => {
      const n = kolom.map((k) => daftar.filter(k.ambil).length), jadi = daftar.filter((k) => k.tahap === "sertipikat").length;
      const kepala = anakAda ? h("button.buka-anak", { type: "button", "aria-expanded": String(terbuka.has(nama)), onclick: () => { terbuka.has(nama) ? terbuka.delete(nama) : terbuka.add(nama); gambar(); } }, nama) : nama;
      return h(`tr${kelas ? "." + kelas : ""}`, {}, h("th", { scope: "row" }, kepala), h("td", {}, format0.format(daftar.length)),
        kolom.map((k, i) => h(`td${n[i] ? "" : ".nol"}`, {}, n[i] && param ? h("a", { href: k.ke(param) }, format0.format(n[i])) : format0.format(n[i]))),
        h("td", {}, persen(jadi, daftar.length)), h("td.lebar", {}, daftar.length > 0 && batang(urutanBatang.map((k) => [k.warna, k.nama, n[kolom.indexOf(k)]]), daftar.length, nama)));
    };
    const isiTabel = [];
    for (const [nama, daftar] of kelompok(isi, (k) => (per === "kec" ? k.kec : k.jenis))) {
      const punyaAnak = per === "kec" && nama !== BELUM_DIISI && nama !== "Kabupaten Bogor";
      isiTabel.push(baris(nama, daftar, per === "kec" ? { kec: nama } : { jenis: nama }, { anakAda: punyaAnak }));
      if (punyaAnak && terbuka.has(nama)) for (const [kel, d] of kelompok(daftar, (k) => k.kel)) isiTabel.push(baris(kel, d, { kec: nama, kel }, { kelas: "anak" }));
    }
    if (isi.length) isiTabel.push(baris("Jumlah", isi, null, { kelas: "jumlah" }));
    const tabel = h("section", {},
      h("div.kepala-bagian", {}, h("h2", {}, `${lingkup === "kib" ? "KIB A" : `Berkas ${lingkup}`} ${per === "kec" ? "per kecamatan" : "per jenis peruntukan"}`),
        h("div.pilihan-pilihan", {}, pilihan("Data", [["kib", "KIB A"], ...tahunan.map((x) => [String(x), `Berkas ${x}`])], lingkup, (v) => { lingkup = v; }), pilihan("Kelompokkan", [["kec", "Kecamatan"], ["jenis", "Jenis"]], per, (v) => { per = v; }))),
      isi.length ? [h("div.bungkus-tabel", { tabindex: "0", role: "region", "aria-label": "Tabel rekap" }, h("table", {},
        h("thead", {}, h("tr", {}, h("th", { scope: "col" }, per === "kec" ? "Kecamatan" : "Jenis"), h("th", { scope: "col" }, "Bidang"), kolom.map((k) => h("th", { scope: "col" }, k.nama)), h("th", { scope: "col" }, "Persen"), h("th", { scope: "col" }, h("span.hanya-pembaca", {}, "Pembagian")))),
        h("tbody", {}, isiTabel))), legenda(urutanBatang.map((k) => [k.warna, k.nama]))]
        : h("p.redup", {}, `Belum ada bidang di berkas ${lingkup}.`));

    // ---- rincian posisi
    const rinci = (judul, d, tahap, ke) => h("div", { data: { tahap } }, h("h3", {}, h("i", { "aria-hidden": "true" }), h("span", {}, judul), h("span.angka", {}, format0.format(d.length))),
      h("ul", {}, [...kelompokkan(d, (k) => k.ket)].sort((a, b) => b[1].length - a[1].length).map(([ket, x]) => h("li", {}, h("a", { href: ke(ket) }, h("span", {}, ket), h("span.angka", {}, format0.format(x.length)))))));
    const rincianTahun = tahunan.map((x) => [x, semua.filter((k) => k.tahun === x)]).filter(([, d]) => d.length).map(([x, d]) => h("section", {}, h("div.kepala-bagian", {}, h("h2", {}, `Rincian berkas ${x}`)),
      h("div.rincian-posisi", {}, kolomPapan(x).reverse().filter((t) => pada(d, t).length).map((t) => rinci(namaTahap(t, x), pada(d, t), t, (ket) => tulisAlamat(`berkas-${x}`, { ket, kolom: t }))))));
    const belum = semua.filter((k) => k.status === "belum");
    const kegiatan = h("section", {}, h("div.kepala-bagian", {}, h("h2", {}, "Aktivitas terakhir")),
      !aktivitas ? h("p.redup", {}, "Memuat") : !aktivitas.length ? h("p.redup", {}, "Belum ada kartu yang digeser.")
        : h("ol.aktivitas", {}, aktivitas.map((x) => h("li", {}, h("span", {}, kalimatAktivitas(x)), h("time", { datetime: x.pada }, lalu(x.pada))))));

    ganti(halaman, h("div.judul", {}, h("h1", {}, "Rekap sertipikasi tanah"), h("p", {}, `${format0.format(semua.length)} bidang, ${m2Bulat(luas(semua))}. KIB yang sudah dipecah dihitung per pecahannya.`)),
      tahunan.map(barisTahun), blokKib, tabel,
      h("div.tiga", {}, h("div.tumpuk", {}, rincianTahun), h("section", {}, h("div.kepala-bagian", {}, h("h2", {}, "Rincian yang belum diproses")), h("div.rincian-posisi", {}, rinci("Belum diproses", belum, "kib_a", (ket) => tulisAlamat("kib-a", { ket })))), kegiatan));
  }

  function ubahTarget(tahun) {
    const [f] = formulir(`Target ${tahun}`, [h("label.isian", {}, h("span", {}, "Jumlah bidang"), h("input", { type: "number", name: "target", min: 0, max: 100000, step: 1, value: S.target[tahun] || "" }), h("small", {}, "Kosongkan untuk menghapus target."))], "Simpan target", async (d) => {
      await rpc("simpan_target", { p_tahun: tahun, p_target: Number(d.target) || 0 });
      kotak.close(); await ambilPerubahan(); gambar(); kabari(`Target ${tahun} disimpan`);
    });
    const kotak = dialog(f);
  }

  gambar(); muatAktivitas();
  return { data: () => { gambar(); muatAktivitas(); } };
}

function kalimatAktivitas(x) {
  const bidang = h("button.tautan", { type: "button", onclick: () => bukaLaci(x.id) }, x.peruntukan);
  if (x.jenis === "catatan") return [`${x.nama} menulis catatan di `, bidang];
  const apa = x.jumlah > 1 ? `${angka(x.jumlah)} bidang` : bidang;
  if (x.jenis === "sinkron") return [apa, " pindah", x.dari ? ` dari ${namaTahap(x.dari, x.tahun)}` : "", x.ke ? ` ke ${namaTahap(x.ke, x.tahun)}` : "", " mengikuti spreadsheet"];
  return [x.nama, " ", kalimatPindah(x, apa)];
}

// ================================================================ akun (admin)

async function hitungMenunggu() {
  try { const d = await rpc("daftar_akun"); S.menunggu = d.filter((a) => a.status === "menunggu").length; if (bagianMenu?.isConnected) gambarMenu(tampilan?.jalur || "rekap"); return d; } catch { return null; }
}
setInterval(() => { if (admin() && !document.hidden) (tampilan?.jalur === "akun" ? tampilan.muat() : hitungMenunggu()); }, 45_000);

function HalamanAkun() {
  document.title = "Akun | SI-KIB";
  const halaman = h("div.halaman.sempit", {}, h("p.redup", {}, "Memuat akun"));
  ganti(isiHalaman, halaman);

  const jalankan = async (kerja, pesan) => { try { await kerja(); if (pesan) kabari(pesan); await muat(); } catch (e) { kabari(e.message, { galat: true }); } };
  const atur = (a, peran, status, pesan) => jalankan(() => rpc("atur_akun", { p_id: a.id, p_peran: peran, p_status: status }), pesan);

  async function tautanSandi(a) {
    try {
      const { token } = await fungsi("akun", { aksi: "tautan", id: a.id });
      const tautan = `${location.origin}${location.pathname}#/atur-sandi?token=${token}`;
      const kotak = h("input", { type: "text", readonly: true, value: tautan, "aria-label": "Tautan atur ulang", onfocus: (e) => e.target.select() });
      dialog(h("form", { method: "dialog" }, h("h2", {}, `Tautan kata sandi baru untuk ${a.nama}`), h("p", {}, "Kirim tautan ini langsung ke orangnya. Berlaku satu jam dan hanya sekali pakai."), kotak,
        h("div.aksi", {}, h("button.tombol", { type: "submit" }, "Tutup"), h("button.tombol.utama", { type: "button", onclick: async () => { try { await navigator.clipboard.writeText(tautan); kabari("Tautan disalin"); } catch { kotak.select(); } } }, "Salin tautan"))));
    } catch (e) { kabari(e.message, { galat: true }); }
  }
  async function hapus(a, tombol) {
    if (await tanya({ judul: `${tombol} akun ${a.nama}?`, isi: `Akun ${a.email} dihapus. Riwayat geserannya tetap tersimpan.`, tombol, bahaya: true })) jalankan(() => fungsi("akun", { aksi: "hapus", id: a.id }), `Akun ${a.nama} dihapus`);
  }

  function gambar(daftar) {
    const orang = (a, aksi) => h("li", {}, h("div", {}, h("p.nama", {}, a.nama), h("p.redup", {}, a.email), h("p.redup", {}, a.status === "menunggu" ? `Mendaftar ${lalu(a.dibuat_pada)}` : a.terakhir_masuk ? `Terakhir masuk ${lalu(a.terakhir_masuk)}` : "Belum pernah masuk")), h("div.aksi", {}, aksi));
    const bagian = (judul, isi, kosong) => (isi.length || kosong) && h("section", {}, h("div.kepala-bagian", {}, h("h2", {}, judul)), isi.length ? h("ul.daftar-akun", {}, isi) : h("p.redup", {}, kosong));
    const menunggu = daftar.filter((a) => a.status === "menunggu"), aktif = daftar.filter((a) => a.status === "aktif"), mati = daftar.filter((a) => a.status === "nonaktif");
    ganti(halaman, h("div.judul", {}, h("h1", {}, "Akun"), h("p", {}, "Admin mengatur akun dan target. Petugas menggeser kartu dan menulis catatan. Lihat saja hanya membaca.")),
      bagian("Menunggu persetujuan", menunggu.map((a) => orang(a, [
        h("button.tombol.kecil.utama", { type: "button", onclick: () => atur(a, "petugas", "aktif", `${a.nama} disetujui sebagai Petugas`) }, "Setujui sebagai Petugas"),
        h("button.tombol.kecil", { type: "button", onclick: () => atur(a, "lihat", "aktif", `${a.nama} disetujui, lihat saja`) }, "Setujui, lihat saja"),
        h("button.tombol.kecil.bahaya", { type: "button", onclick: () => hapus(a, "Tolak") }, "Tolak")])), "Tidak ada yang menunggu. Orang baru mendaftar sendiri dari halaman masuk."),
      bagian("Aktif", aktif.map((a) => orang(a, a.id === S.saya.id ? h("span.redup", {}, `${PERAN[a.peran]}, akun ini`) : [
        (() => { const s = h("select", { "aria-label": `Peran ${a.nama}`, onchange: () => atur(a, s.value, "aktif", `${a.nama} sekarang ${PERAN[s.value]}`) }, Object.entries(PERAN).map(([v, n]) => h("option", { value: v }, n))); s.value = a.peran; return s; })(),
        h("button.tombol.kecil", { type: "button", onclick: () => tautanSandi(a) }, "Atur ulang sandi"),
        h("button.tombol.kecil.bahaya", { type: "button", onclick: () => atur(a, a.peran, "nonaktif", `Akun ${a.nama} dinonaktifkan`) }, "Nonaktifkan")]))),
      bagian("Nonaktif", mati.map((a) => orang(a, [
        h("button.tombol.kecil", { type: "button", onclick: () => atur(a, a.peran, "aktif", `Akun ${a.nama} aktif lagi`) }, "Aktifkan lagi"),
        h("button.tombol.kecil.bahaya", { type: "button", onclick: () => hapus(a, "Hapus") }, "Hapus")]))));
  }
  let terakhir = "";
  async function muat() {
    const d = await hitungMenunggu();
    if (!d) { if (!terakhir) ganti(halaman, h("p", {}, TANPA_JARINGAN)); return; }
    const kunci = JSON.stringify(d);
    if (kunci !== terakhir) { terakhir = kunci; gambar(d); }
  }
  muat();
  return { muat };
}

// ================================================================ mulai

sb.auth.onAuthStateChange((kejadian) => { if (kejadian === "SIGNED_OUT" && S.saya) setTimeout(keluar, 0); });

(async () => {
  const { jalur, param } = bacaAlamat();
  if (jalur === "atur-sandi" && param.token) return rute();
  const { data } = await sb.auth.getSession();
  if (data.session && !(jalur === "daftar" && param.kode)) await mulai(); else rute();
})();
