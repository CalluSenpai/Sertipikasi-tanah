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
const DIGESER = "Digeser di papan";
const BELUM_DIISI = "Belum diisi";
const PERAN = { admin: "Admin", petugas: "Petugas", lihat: "Lihat saja" };

const S = { saya: null, versi: 0, kartu: new Map(), sinkron: null, target: {}, tahunRencana: 2027, langsung: "menyambung", terakhirAmbil: 0, putus: false, menunggu: 0 };

const namaTahap = (t) => ({ kib_a: "KIB A", rencana: `Rencana ${S.tahunRencana}`, loket: "Loket", pengukuran: "Pengukuran", php: "PHP", sertipikat: "Sertipikat" })[t] || t;
const bolehUbah = () => S.saya?.status === "aktif" && (S.saya.peran === "admin" || S.saya.peran === "petugas");
const admin = () => S.saya?.status === "aktif" && S.saya.peran === "admin";
const namaKib = (k) => (k.kib ? k.kib : k.berkas ? `Berkas ${k.berkas}` : "Tanpa KIB ID");

function dariBaris([id, kib, guna, jenis, luas, kel, kec, tahap, rincian, berkas, digeser, sumber, , pada, rencana, berkasTahun]) {
  const m = /^(\d+)(?:\.(\d+))?/.exec(kib || "");
  return lengkapi({
    id, kib, guna, jenis, luas: luas === null ? null : Number(luas), kel: kel || BELUM_DIISI, kec: kec || BELUM_DIISI, tahap, rincian: rincian || BELUM_DIISI,
    berkas, digeser, sumber, pada: pada || 0, rencana, kk: Boolean(berkasTahun),
    urut: m ? Number(m[1]) * 1000 + Number(m[2] || 0) : Number.MAX_SAFE_INTEGER,
    cari: `${kib || ""} ${guna} ${kel || ""} ${kec || ""} ${berkas || ""}`.toLowerCase(),
  });
}
function lengkapi(k) { k.ket = k.digeser ? DIGESER : k.rincian; return k; }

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

async function pindahkan(ids, ke, { urungkan = false } = {}) {
  const asal = new Map();
  for (const id of ids) {
    const k = S.kartu.get(id);
    if (k && k.tahap !== ke) asal.set(id, { ...k });
  }
  if (!asal.size) return;
  if (asal.size > 100 && !urungkan && !(await tanya({ judul: `Pindahkan ${angka(asal.size)} bidang ke ${namaTahap(ke)}?`, tombol: "Pindahkan" }))) return;

  const kini = Math.floor(Date.now() / 1000);
  for (const id of asal.keys()) {
    const k = S.kartu.get(id);
    k.tahap = ke; k.pada = kini; k.digeser = ke !== k.sumber;
    if (ke === "rencana") k.rencana = S.tahunRencana; else if (ke === "kib_a") k.rencana = null;
    lengkapi(k);
  }
  siarkan([...asal.keys()]);

  const daftar = [...asal.keys()];
  const selesai = [];
  try {
    for (let i = 0; i < daftar.length; i += 1000) {
      const bagian = daftar.slice(i, i + 1000);
      await rpc("pindah", { p_ids: bagian, p_ke: ke });
      selesai.push(...bagian);
    }
  } catch (e) {
    for (const [id, k] of asal) if (!selesai.includes(id)) S.kartu.set(id, k);
    siarkan(daftar);
    kabari(`${e.message} Kartunya dikembalikan ke posisi semula.`, { galat: true });
    return;
  }
  segarkan();
  if (urungkan) return;
  const nama = asal.size === 1 ? [...asal.values()][0].guna : `${angka(asal.size)} bidang`;
  kabari(`${nama} dipindahkan ke ${namaTahap(ke)}`, {
    aksi: "Urungkan",
    lakukan: async () => {
      const perAsal = kelompokkan([...asal.keys()], (id) => asal.get(id).tahap);
      for (const [dari, isi] of perAsal) await pindahkan([...isi], dari, { urungkan: true });
      kabari("Dikembalikan ke posisi semula");
    },
  });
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
  const butir = [["rekap", "Rekap"], ["berkas", "Daftar Berkas"], admin() && ["akun", "Akun"]].filter(Boolean);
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
  const halaman = { rekap: HalamanRekap, berkas: HalamanPapan, akun: admin() ? HalamanAkun : null }[jalur] || HalamanRekap;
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

// ================================================================ daftar berkas (papan)

const TINGGI = 86; // tinggi satu kartu termasuk jaraknya
const URUTAN = {
  terakhir: ["Terakhir digeser", (a, b) => b.pada - a.pada || a.urut - b.urut],
  kib: ["KIB ID", (a, b) => a.urut - b.urut || susunan.compare(a.id, b.id)],
  lokasi: ["Kelurahan", (a, b) => susunan.compare(a.kec, b.kec) || susunan.compare(a.kel, b.kel) || susunan.compare(a.guna, b.guna)],
  guna: ["Peruntukan A-Z", (a, b) => susunan.compare(a.guna, b.guna) || a.urut - b.urut],
  luas: ["Luas terbesar", (a, b) => (b.luas ?? -1) - (a.luas ?? -1) || a.urut - b.urut],
};

const cocok = (k, f, kata) =>
  (!f.kec || k.kec === f.kec) && (!f.kel || k.kel === f.kel) && (!f.jenis || k.jenis === f.jenis) &&
  (!f.ket || (f.ket === "rencana" ? k.rencana === S.tahunRencana : k.ket === f.ket)) && kata.every((w) => k.cari.includes(w));

class Lajur {
  constructor(tahap, papan) {
    this.tahap = tahap; this.papan = papan; this.daftar = []; this.simpul = new Map(); this.baru = new Set();
    this.isi = h("div.isi-lajur");
    this.kosong = h("p.kosong", { hidden: true });
    this.gulir = h("div.gulir", { onscroll: () => this.gambar(), tabindex: "-1" }, this.kosong, this.isi);
    this.jumlah = h("span.angka"); this.nama = h("h2"); this.luas = h("span"); this.semua = h("button.tautan", { type: "button", onclick: () => papan.pilihSemua(this) }, "Pilih semua");
    this.el = h("section.lajur", { data: { tahap } }, h("div.plang", { data: { tahap } }, this.nama, this.jumlah), h("div.bawah-plang", {}, this.luas, this.semua), this.gulir);
    new ResizeObserver(() => this.gambar()).observe(this.gulir);
  }
  atur(daftar, total) {
    this.daftar = daftar;
    this.nama.textContent = namaTahap(this.tahap);
    this.jumlah.textContent = format0.format(daftar.length);
    this.el.setAttribute("aria-label", `${namaTahap(this.tahap)}, ${format0.format(daftar.length)} bidang`);
    this.luas.textContent = daftar.length !== total ? `dari ${format0.format(total)} bidang` : daftar.length ? m2Bulat(daftar.reduce((n, k) => n + (k.luas || 0), 0)) : "";
    this.semua.hidden = !this.papan.modePilih || !daftar.length;
    this.isi.style.height = `${daftar.length * TINGGI}px`;
    this.isi.hidden = !daftar.length;
    this.kosong.hidden = daftar.length > 0;
    this.kosong.textContent = total ? "Tidak ada yang cocok dengan pencarian ini." : this.tahap === "rencana" && bolehUbah() ? "Belum ada bidang. Geser kartu dari kolom KIB A ke sini, atau pakai Pilih banyak." : "Belum ada bidang.";
    this.gambar(true);
  }
  gambar(paksa = false) {
    const atas = this.gulir.scrollTop, tinggi = this.gulir.clientHeight || 600;
    const dari = Math.max(0, Math.floor(atas / TINGGI) - 4), sampai = Math.min(this.daftar.length, Math.ceil((atas + tinggi) / TINGGI) + 4);
    const tampak = new Set();
    for (let i = dari; i < sampai; i++) {
      const k = this.daftar[i];
      tampak.add(k.id);
      let el = this.simpul.get(k.id);
      if (!el) { el = h("button.kartu", { type: "button", data: { id: k.id } }); this.simpul.set(k.id, el); this.isi.append(el); this.papan.isiKartu(el, k); }
      else if (paksa) this.papan.isiKartu(el, k);
      if (this.baru.delete(k.id)) { el.classList.remove("baru"); void el.offsetWidth; el.classList.add("baru"); }
      el.style.transform = `translateY(${i * TINGGI}px)`;
    }
    for (const [id, el] of this.simpul) if (!tampak.has(id)) { el.remove(); this.simpul.delete(id); }
  }
  tunjukkan(id) {
    const i = this.daftar.findIndex((k) => k.id === id);
    if (i < 0) return;
    const y = i * TINGGI;
    if (y < this.gulir.scrollTop || y > this.gulir.scrollTop + this.gulir.clientHeight - TINGGI) this.gulir.scrollTop = Math.max(0, y - TINGGI);
    this.gambar();
  }
}

function HalamanPapan(param) {
  document.title = "Daftar Berkas | SI-KIB";
  const f = { q: "", kec: "", kel: "", jenis: "", ket: "", urut: "terakhir" };
  const papan = { modePilih: false, pilih: new Set(), terakhirDipilih: null };
  const lajur = Object.fromEntries(TAHAP.map((t) => [t, new Lajur(t, papan)]));
  const sebelum = new Map();

  papan.isiKartu = (el, k) => {
    ganti(el, h("span.baris", {}, h("span.kib", {}, namaKib(k)), h("span", {}, m2(k.luas))), h("span.guna", {}, rapat(k.guna)));
    el.classList.toggle("dipilih", papan.pilih.has(k.id));
    el.classList.toggle("dibuka", laciTerbuka === k.id);
    if (papan.modePilih) el.setAttribute("aria-pressed", String(papan.pilih.has(k.id))); else el.removeAttribute("aria-pressed");
  };

  // ---- saringan
  const pilihan = (nama, label) => h("select", { "aria-label": label, onchange: (e) => { f[nama] = e.target.value; if (nama === "kec") f.kel = ""; simpanAlamat(); hitung(); } });
  const isian = { kec: pilihan("kec", "Kecamatan"), kel: pilihan("kel", "Kelurahan"), jenis: pilihan("jenis", "Jenis peruntukan"), ket: pilihan("ket", "Keterangan"), urut: pilihan("urut", "Urutkan") };
  const cari = h("input", { type: "search", placeholder: "Cari KIB ID, peruntukan, nomor berkas", "aria-label": "Cari bidang", oninput: tunda(() => { f.q = cari.value; simpanAlamat(); hitung(); }, 120) });
  const tombolPilih = h("button.tombol", { type: "button", "aria-pressed": "false", onclick: () => aturModePilih(!papan.modePilih) }, "Pilih banyak");
  const tombolBersih = h("button.tombol.polos", { type: "button", hidden: true, onclick: () => { Object.assign(f, { q: "", kec: "", kel: "", jenis: "", ket: "" }); cari.value = ""; simpanAlamat(); hitung(); } }, "Hapus saringan");
  const saringan = h("div.saringan", { role: "search" }, h("div.cari", {}, cari),
    h("button.tombol.tombol-saring", { type: "button", onclick: () => saringan.classList.toggle("terbuka") }, "Saring"),
    isian.kec, isian.kel, isian.jenis, isian.ket, tombolBersih, h("div.ujung", {}, isian.urut, bolehUbah() && tombolPilih));

  const simpanAlamat = () => history.replaceState(history.state, "", tulisAlamat("berkas", { ...f, urut: f.urut === "terakhir" ? "" : f.urut, id: laciTerbuka }));

  function isiPilihan() {
    const semua = [...S.kartu.values()];
    const unik = (ambil, daftar = semua) => {
      const m = new Map(); for (const k of daftar) m.set(ambil(k), (m.get(ambil(k)) || 0) + 1);
      return [...m].sort((a, b) => (a[0] === BELUM_DIISI) - (b[0] === BELUM_DIISI) || susunan.compare(a[0], b[0]));
    };
    const isi = (el, nama, kosong, daftar) => {
      const opsi = [h("option", { value: "" }, kosong), ...daftar.map(([v, n]) => h("option", { value: v }, `${v} (${format0.format(n)})`))];
      if (f[nama] && !daftar.some(([v]) => v === f[nama])) opsi.push(h("option", { value: f[nama] }, `${f[nama]} (0)`));
      ganti(el, opsi); el.value = f[nama]; el.classList.toggle("terisi", Boolean(f[nama]));
    };
    isi(isian.kec, "kec", "Kecamatan", unik((k) => k.kec));
    isi(isian.kel, "kel", "Kelurahan", unik((k) => k.kel, f.kec ? semua.filter((k) => k.kec === f.kec) : semua));
    isi(isian.jenis, "jenis", "Jenis", unik((k) => k.jenis));
    // keterangan dikelompokkan per kolom
    const perTahap = TAHAP.map((t) => [t, unik((k) => k.ket, semua.filter((k) => k.tahap === t && k.ket !== DIGESER))]).filter(([, d]) => d.length);
    const digeser = semua.filter((k) => k.digeser).length, rencana = semua.filter((k) => k.rencana === S.tahunRencana).length;
    ganti(isian.ket, h("option", { value: "" }, "Keterangan"),
      h("option", { value: "rencana" }, `Rencana ${S.tahunRencana}, semua kolom (${format0.format(rencana)})`),
      h("option", { value: DIGESER }, `${DIGESER} (${format0.format(digeser)})`),
      perTahap.map(([t, d]) => h("optgroup", { label: namaTahap(t) }, d.map(([v, n]) => h("option", { value: v }, `${v} (${format0.format(n)})`)))));
    isian.ket.value = f.ket; isian.ket.classList.toggle("terisi", Boolean(f.ket));
    if (!isian.urut.options.length) ganti(isian.urut, Object.entries(URUTAN).map(([v, [n]]) => h("option", { value: v }, `Urut: ${n}`)));
    isian.urut.value = f.urut;
    tombolBersih.hidden = !(f.q || f.kec || f.kel || f.jenis || f.ket);
  }

  function hitung(berubah) {
    isiPilihan();
    const kata = f.q.toLowerCase().split(/\s+/).filter(Boolean);
    const kolom = Object.fromEntries(TAHAP.map((t) => [t, []]));
    const total = Object.fromEntries(TAHAP.map((t) => [t, 0]));
    for (const k of S.kartu.values()) { total[k.tahap]++; if (cocok(k, f, kata)) kolom[k.tahap].push(k); }
    const banding = (URUTAN[f.urut] || URUTAN.terakhir)[1];
    // kartu yang baru pindah kolom diberi tanda sebentar
    if (berubah) for (const id of berubah) { const k = S.kartu.get(id); if (k && sebelum.has(id) && sebelum.get(id) !== k.tahap) lajur[k.tahap].baru.add(id); }
    for (const t of TAHAP) lajur[t].atur(kolom[t].sort(banding), total[t]);
    sebelum.clear(); for (const k of S.kartu.values()) sebelum.set(k.id, k.tahap);
    for (const id of papan.pilih) if (!S.kartu.has(id)) papan.pilih.delete(id);
    gambarBilah();
  }
  const gambarSemua = () => { for (const t of TAHAP) lajur[t].gambar(true); };
  papan.gambarSemua = gambarSemua;

  // ---- memilih banyak kartu
  const bilah = h("div.bilah-pilih", { hidden: true, role: "region", "aria-label": "Bidang terpilih" });
  function aturModePilih(nyala) {
    papan.modePilih = nyala;
    if (!nyala) { papan.pilih.clear(); papan.terakhirDipilih = null; }
    tombolPilih.setAttribute("aria-pressed", String(nyala));
    tombolPilih.textContent = nyala ? "Selesai memilih" : "Pilih banyak";
    for (const t of TAHAP) lajur[t].semua.hidden = !nyala || !lajur[t].daftar.length;
    gambarSemua(); gambarBilah();
  }
  function gambarBilah() {
    bilah.hidden = !papan.modePilih;
    document.body.classList.toggle("ada-bilah", papan.modePilih);
    if (!papan.modePilih) return;
    const n = papan.pilih.size;
    let luas = 0; for (const id of papan.pilih) luas += S.kartu.get(id)?.luas || 0;
    ganti(bilah, h("span", {}, n ? h("strong", {}, `${format0.format(n)} bidang dipilih`) : "Tekan kartu yang mau dipindahkan", n > 0 && `, ${m2Bulat(luas)}`),
      n > 0 && h("div.ke", {}, "Pindahkan ke", TAHAP.map((t) => h("button.plang.plang-kecil", { type: "button", data: { tahap: t }, onclick: async () => { const ids = [...papan.pilih]; await pindahkan(ids, t); if (ids.some((id) => S.kartu.get(id)?.tahap === t)) aturModePilih(false); } }, namaTahap(t)))));
  }
  papan.pilihSemua = (l) => {
    const semuaTerpilih = l.daftar.every((k) => papan.pilih.has(k.id));
    for (const k of l.daftar) semuaTerpilih ? papan.pilih.delete(k.id) : papan.pilih.add(k.id);
    gambarSemua(); gambarBilah();
  };
  function pilihKartu(id, rentang) {
    const l = lajur[S.kartu.get(id).tahap];
    if (rentang && papan.terakhirDipilih) {
      const i = l.daftar.findIndex((k) => k.id === papan.terakhirDipilih), j = l.daftar.findIndex((k) => k.id === id);
      if (i >= 0) { for (const k of l.daftar.slice(Math.min(i, j), Math.max(i, j) + 1)) papan.pilih.add(k.id); papan.terakhirDipilih = id; gambarSemua(); gambarBilah(); return; }
    }
    papan.pilih.has(id) ? papan.pilih.delete(id) : papan.pilih.add(id);
    papan.terakhirDipilih = id;
    gambarSemua(); gambarBilah();
  }

  // ---- geser dan jatuhkan
  const area = h(`div.lajur-lajur${bolehUbah() ? ".boleh-geser" : ""}`, {}, TAHAP.map((t) => lajur[t].el));
  let g = null, abaikanKlik = false;

  function angkat() {
    clearTimeout(g.tunggu);
    const k = S.kartu.get(g.id);
    if (!k) return batalGeser();
    g.aktif = true; g.dari = k.tahap;
    g.ids = papan.pilih.has(g.id) ? [...papan.pilih] : [g.id];
    const kotak = g.el.getBoundingClientRect();
    g.ox = g.x0 - kotak.left; g.oy = g.y0 - kotak.top;
    g.hantu = g.el.cloneNode(true);
    g.hantu.className = "kartu hantu"; g.hantu.style.width = `${kotak.width}px`; g.hantu.removeAttribute("data-id"); g.hantu.setAttribute("aria-hidden", "true");
    if (g.ids.length > 1) g.hantu.append(h("span.jumlah", {}, format0.format(g.ids.length)));
    document.body.append(g.hantu);
    document.body.classList.add("sedang-geser");
    for (const id of g.ids) lajur[S.kartu.get(id).tahap].simpul.get(id)?.classList.add("diangkat");
    if (g.jenis === "touch") navigator.vibrate?.(12);
    gerakkan(); dorong();
  }
  function gerakkan() {
    g.hantu.style.transform = `translate(${g.x - g.ox}px, ${g.y - g.oy}px) rotate(1.5deg)`;
    let tujuan = null;
    for (const t of TAHAP) {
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
    pindahkan(ids, tujuan).then(() => { if (papan.modePilih && ids.length > 1) aturModePilih(false); });
    lajur[tujuan].tunjukkan(id);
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

  ganti(isiHalaman, h("div.halaman-papan", {}, h("h1.hanya-pembaca", {}, "Daftar Berkas"), saringan, area, bilah));

  function perbarui(p) {
    Object.assign(f, { q: p.q || "", kec: p.kec || "", kel: p.kel || "", jenis: p.jenis || "", ket: p.ket || "", urut: URUTAN[p.urut] ? p.urut : "terakhir" });
    cari.value = f.q;
    hitung();
    if (p.kolom && lajur[p.kolom]) { area.scrollLeft = lajur[p.kolom].el.offsetLeft - 20; simpanAlamat(); }
    if (p.id && lajur[S.kartu.get(p.id)?.tahap]) lajur[S.kartu.get(p.id).tahap].tunjukkan(p.id);
  }
  perbarui(param);
  return {
    perbarui, data: (ids) => { if (!g?.aktif) hitung(ids); else { const tunggu = setInterval(() => { if (!g?.aktif) { clearInterval(tunggu); hitung(ids); } }, 200); } }, laci: gambarSemua,
    tutup: () => { batalGeser(); removeEventListener("pointermove", saatGerak); removeEventListener("pointerup", saatLepas); removeEventListener("pointercancel", saatBatal); removeEventListener("keydown", saatTombol, true); },
  };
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
  ganti(kotakPosisi,
    h("div.pilih-posisi", { role: "group", "aria-label": "Posisi berkas" }, TAHAP.map((t) => h(`button${t === k.tahap ? ".plang" : ""}`, { type: "button", data: { tahap: t }, disabled: !bolehUbah(), "aria-pressed": String(t === k.tahap), onclick: () => pindahkan([k.id], t) }, namaTahap(t)))),
    (k.digeser || k.rincian !== namaTahap(k.tahap)) && h("p.beda-sumber", {}, k.digeser ? `Di spreadsheet masih ${namaTahap(k.sumber)}${k.rincian === namaTahap(k.sumber) ? "" : `: ${k.rincian}`}.` : `Keterangan: ${k.rincian}.`));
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
    h("div", {}, h("p.redup.angka", {}, k.kib ? `KIB ${k.kib}` : namaKib(k)), h("h2", {}, k.guna),
      h("p", {}, k.kel === BELUM_DIISI && k.kec === BELUM_DIISI ? "Lokasi belum diisi" : [k.kel, k.kec].filter((x) => x !== BELUM_DIISI).join(", "))),
    h("button.tombol.polos.kecil", { type: "button", onclick: tutupLaci }, "Tutup"));

  const luasLain = [r.luas_kib !== undefined && r.luas_kib !== k.luas && `KIB ${m2(r.luas_kib)}`, r.luas_ukur !== undefined && r.luas_ukur !== k.luas && `hasil ukur ${m2(r.luas_ukur)}`].filter(Boolean).join(", ");
  const bagian = [
    r.cek?.length && h("div.perlu-cek", {}, h("strong", {}, "Perlu dicek di spreadsheet"), r.cek.map((c) => h("p", {}, c))),
    h("section", {}, h("h3", {}, "Posisi"), kotakPosisi),
    h("section", {}, daftarFakta([
      ["Luas", luasLain ? `${m2(k.luas)} (${luasLain})` : m2(k.luas)],
      ["Nomor berkas", k.berkas], ["No. sertipikat", d?.bidang.no_sertipikat], ["Proses", r.keterangan_proses], ["Catatan BPN", r.catatan_bpn],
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
const kalimatRiwayat = (x) =>
  x.jenis === "geser" ? `${x.nama} memindahkan dari ${namaTahap(x.dari)} ke ${namaTahap(x.ke)}`
    : x.jenis === "sinkron" ? `Posisi di spreadsheet berubah, pindah dari ${namaTahap(x.dari)} ke ${namaTahap(x.ke)}`
      : x.isi ? `${x.nama} menulis catatan: ${x.isi}` : `${x.nama} menghapus catatan`;

// ================================================================ rekap

const KELOMPOK = [["sertipikat", "Bersertipikat", (t) => t === "sertipikat"], ["proses", "Proses di BPN", (t) => t === "loket" || t === "pengukuran" || t === "php"], ["rencana", "", (t) => t === "rencana"], ["kib_a", "Belum bersertipikat", (t) => t === "kib_a"]];
const namaKelompok = (k, n) => n || namaTahap(k);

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
  let per = "kec", terbuka = new Set(), aktivitas = null;

  const muatAktivitas = tunda(async () => { try { aktivitas = await rpc("aktivitas", { p_batas: 10 }); gambar(); } catch { /* bagian ini boleh terlambat */ } }, 60);

  function gambar() {
    const semua = [...S.kartu.values()];
    const total = Object.fromEntries(TAHAP.map((t) => [t, { n: 0, luas: 0 }]));
    let luasSemua = 0;
    for (const k of semua) { total[k.tahap].n++; total[k.tahap].luas += k.luas || 0; luasSemua += k.luas || 0; }
    const keBerkas = (p) => tulisAlamat("berkas", p);

    const deret = h("div.deret-plang", {}, TAHAP.map((t) => h("a.plang", { href: keBerkas({ kolom: t }), data: { tahap: t } }, h("b", {}, namaTahap(t)), h("strong", {}, format0.format(total[t].n)), h("span", {}, m2Bulat(total[t].luas)))));

    // ---- target 2026 dan rencana tahun berikutnya
    const b26 = semua.filter((k) => k.kk && !k.rencana);
    const terbit = b26.filter((k) => k.tahap === "sertipikat").length;
    const diBpn = b26.filter((k) => ["loket", "pengukuran", "php"].includes(k.tahap));
    const target26 = Number(S.target["2026"]) || 0;
    const ukuran = Math.max(target26, terbit + diBpn.length, 1);
    const hitungT = (d, t) => d.filter((k) => k.tahap === t).length;
    const blok26 = h("section.capaian", {},
      h("div.kepala-bagian", {}, h("h2", {}, "Berkas 2026"), admin() && h("button.tautan", { type: "button", onclick: () => ubahTarget(2026) }, "Ubah target")),
      h("p.besar", {}, h("strong", {}, format0.format(terbit)), target26 ? ` dari target ${format0.format(target26)} sudah terbit (${persen(terbit, target26)})` : " sertipikat sudah terbit"),
      batang([["sertipikat", "Terbit", terbit], ["proses", "Masih di BPN", diBpn.length]], ukuran, "Berkas 2026"),
      legenda([["sertipikat", `Terbit ${format0.format(terbit)}`], ["proses", `Masih di BPN ${format0.format(diBpn.length)}: loket ${hitungT(diBpn, "loket")}, pengukuran ${hitungT(diBpn, "pengukuran")}, PHP ${hitungT(diBpn, "php")}`]]));

    const th = S.tahunRencana, rcn = semua.filter((k) => k.rencana === th), targetR = Number(S.target[th]) || 0;
    const bagR = [["sertipikat", "Terbit", hitungT(rcn, "sertipikat")], ["proses", "Di BPN", rcn.filter((k) => ["loket", "pengukuran", "php"].includes(k.tahap)).length], ["rencana", "Masih rencana", hitungT(rcn, "rencana")]];
    const blokR = h("section.capaian", {},
      h("div.kepala-bagian", {}, h("h2", {}, `Pengajuan ${th}`), admin() && h("button.tautan", { type: "button", onclick: () => ubahTarget(th) }, targetR ? "Ubah target" : `Isi target ${th}`)),
      h("p.besar", {}, h("strong", {}, format0.format(rcn.length)), targetR ? ` dari target ${format0.format(targetR)} bidang masuk rencana (${persen(rcn.length, targetR)})` : " bidang masuk rencana pengajuan"),
      rcn.length > 0 && batang(bagR, Math.max(targetR, rcn.length), `Pengajuan ${th}`),
      rcn.length ? legenda(bagR.filter((x) => x[2]).map(([w, n, j]) => [w, `${n} ${format0.format(j)}`]))
        : h("p", {}, "Rencana diisi dari ", h("a", { href: keBerkas({ kolom: "kib_a" }) }, "Daftar Berkas"), ", dengan menggeser kartu dari kolom KIB A."));

    // ---- tabel per wilayah atau per jenis
    const kelompok = (daftar, ambil) => [...kelompokkan(daftar, ambil)].sort((a, b) => (a[0] === BELUM_DIISI) - (b[0] === BELUM_DIISI) || (per === "kec" ? (a[0] === "Kabupaten Bogor") - (b[0] === "Kabupaten Bogor") || susunan.compare(a[0], b[0]) : b[1].length - a[1].length));
    const baris = (nama, daftar, param, opsi = {}) => {
      const n = Object.fromEntries(TAHAP.map((t) => [t, 0])); for (const k of daftar) n[k.tahap]++;
      const kepala = opsi.anakAda ? h("button.buka-anak", { type: "button", "aria-expanded": String(terbuka.has(nama)), onclick: () => { terbuka.has(nama) ? terbuka.delete(nama) : terbuka.add(nama); gambar(); } }, nama) : nama;
      return h(`tr${opsi.kelas ? "." + opsi.kelas : ""}`, {}, h("th", { scope: "row" }, kepala), h("td", {}, format0.format(daftar.length)),
        TAHAP.map((t) => h(`td${n[t] ? "" : ".nol"}`, {}, n[t] ? (param ? h("a", { href: keBerkas({ ...param, kolom: t }) }, format0.format(n[t])) : format0.format(n[t])) : "0")),
        h("td", {}, persen(n.sertipikat, daftar.length)),
        h("td.lebar", {}, batang(KELOMPOK.map(([w, nm, f]) => [w, namaKelompok(w, nm), TAHAP.filter(f).reduce((s, t) => s + n[t], 0)]), daftar.length, nama)));
    };
    const isiTabel = [];
    for (const [nama, daftar] of kelompok(semua, (k) => (per === "kec" ? k.kec : k.jenis))) {
      const punyaAnak = per === "kec" && nama !== BELUM_DIISI && nama !== "Kabupaten Bogor";
      isiTabel.push(baris(nama, daftar, per === "kec" ? { kec: nama } : { jenis: nama }, { anakAda: punyaAnak }));
      if (punyaAnak && terbuka.has(nama)) for (const [kel, d] of kelompok(daftar, (k) => k.kel)) isiTabel.push(baris(kel, d, { kec: nama, kel }, { kelas: "anak" }));
    }
    isiTabel.push(baris("Jumlah", semua, null, { kelas: "jumlah" }));
    const tabel = h("section", {},
      h("div.kepala-bagian", {}, h("h2", {}, per === "kec" ? "Per kecamatan" : "Per jenis peruntukan"),
        h("div.pilihan", { role: "group", "aria-label": "Kelompokkan" }, [["kec", "Kecamatan"], ["jenis", "Jenis"]].map(([v, n]) => h("button", { type: "button", "aria-pressed": String(per === v), onclick: () => { per = v; gambar(); } }, n)))),
      h("div.bungkus-tabel", { tabindex: "0", role: "region", "aria-label": "Tabel rekap" }, h("table", {},
        h("thead", {}, h("tr", {}, h("th", { scope: "col" }, per === "kec" ? "Kecamatan" : "Jenis"), h("th", { scope: "col" }, "Bidang"), TAHAP.map((t) => h("th", { scope: "col" }, namaTahap(t))), h("th", { scope: "col", colspan: 2 }, "Bersertipikat"))),
        h("tbody", {}, isiTabel))),
      (() => { const l = legenda(KELOMPOK.map(([w, n]) => [w, namaKelompok(w, n)])); l.style.marginTop = "10px"; return l; })());

    // ---- rincian posisi
    const posisi = (judul, tahap) => h("section", {}, h("div.kepala-bagian", {}, h("h2", {}, judul)), h("div.rincian-posisi", {}, tahap.filter((t) => total[t].n).map((t) =>
      h("div", { data: { tahap: t } }, h("h3", {}, h("i", { "aria-hidden": "true" }), h("span", {}, namaTahap(t)), h("span.angka", {}, format0.format(total[t].n))),
        h("ul", {}, [...kelompokkan(semua.filter((k) => k.tahap === t), (k) => k.ket)].sort((a, b) => b[1].length - a[1].length).map(([ket, d]) =>
          h("li", {}, h("a", { href: keBerkas({ ket, kolom: t }) }, h("span", {}, ket), h("span.angka", {}, format0.format(d.length))))))))));

    const kegiatan = h("section", {}, h("div.kepala-bagian", {}, h("h2", {}, "Aktivitas terakhir")),
      !aktivitas ? h("p.redup", {}, "Memuat") : !aktivitas.length ? h("p.redup", {}, "Belum ada kartu yang digeser.")
        : h("ol.aktivitas", {}, aktivitas.map((x) => h("li", {}, h("span", {}, kalimatAktivitas(x)), h("time", { datetime: x.pada }, lalu(x.pada))))));

    ganti(halaman, h("div.judul", {}, h("h1", {}, "Rekap sertipikasi tanah"), h("p", {}, `${format0.format(semua.length)} bidang, ${m2Bulat(luasSemua)}. KIB yang sudah dipecah dihitung per pecahannya.`)),
      deret, h("div.dua", {}, blok26, blokR), tabel, h("div.tiga", {}, posisi("Rincian berkas", ["sertipikat", "php", "pengukuran", "loket", "rencana"]), posisi("Rincian KIB A", ["kib_a"]), kegiatan));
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
  const banyak = x.jumlah > 1;
  if (x.jenis === "catatan") return [`${x.nama} menulis catatan di `, bidang];
  const ke = x.ke ? ` ke ${namaTahap(x.ke)}` : "", dari = x.dari ? ` dari ${namaTahap(x.dari)}` : "";
  if (x.jenis === "sinkron") return banyak ? `${angka(x.jumlah)} bidang pindah${ke} mengikuti spreadsheet` : [bidang, ` pindah${dari}${ke} mengikuti spreadsheet`];
  return banyak ? `${x.nama} memindahkan ${angka(x.jumlah)} bidang${dari}${ke}` : [`${x.nama} memindahkan `, bidang, `${dari}${ke}`];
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
