// Mengubah isi dua spreadsheet menjadi daftar kartu bidang tanah.
// Murni (tanpa jaringan dan tanpa database) supaya bisa diuji terpisah.

export const TAHAP = ["kib_a", "rencana", "loket", "pengukuran", "php", "sertipikat"];

// ---------------------------------------------------------------- CSV

export function bacaCsv(teks) {
  const baris = [];
  let kolom = [];
  let isi = "";
  let kutip = false;
  for (let i = 0; i < teks.length; i++) {
    const c = teks[i];
    if (kutip) {
      if (c === '"') {
        if (teks[i + 1] === '"') { isi += '"'; i++; } else kutip = false;
      } else isi += c;
    } else if (c === '"') kutip = true;
    else if (c === ",") { kolom.push(isi); isi = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && teks[i + 1] === "\n") i++;
      kolom.push(isi); isi = "";
      baris.push(kolom); kolom = [];
    } else isi += c;
  }
  if (isi !== "" || kolom.length) { kolom.push(isi); baris.push(kolom); }
  return baris;
}

// ---------------------------------------------------------------- pembersih

const GALAT = /^#(N\/A|REF!|VALUE!|ERROR!|DIV\/0!|NAME\?|NUM!)$/i;

export function bersih(v) {
  if (v === null || v === undefined) return "";
  const s = String(v)
    .replace(/[\u2060\u200b\u200c\u200d\ufeff]/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return GALAT.test(s) ? "" : s;
}

// "-" dan sejenisnya dianggap kosong
const isi = (v) => {
  const s = bersih(v);
  return /^[-–—.\s?\\]*$/.test(s) ? "" : s;
};

export function angka(v) {
  let s = bersih(v).replace(/^Rp\s*/i, "");
  if (!/^\d[\d.,]*$/.test(s)) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const bulat2 = (n) => Math.round(n * 100) / 100;

// "Luas terbaru" sebagian berasal dari ekspor peta: 896.604 maksudnya 896,604 m2,
// bukan 896 ribu m2. Kalau nilainya tidak masuk akal dibanding luas KIB, dibagi 1000.
export function luasTerbaru(terbaru, kib) {
  if (terbaru === null) return null;
  if (terbaru >= 10000 && kib && terbaru / kib > 50) return bulat2(terbaru / 1000);
  return terbaru;
}

export function rapikanId(v) {
  return bersih(v).replace(/\s/g, "").replace(",", ".");
}

const NOMOR_BERKAS = /(\d{2,6})\s*\/\s*(20\d{2})/;
export function nomorBerkas(...calon) {
  for (const c of calon) {
    const m = bersih(c).match(NOMOR_BERKAS);
    if (m) return `${Number(m[1])}/${m[2]}`;
  }
  return "";
}
// Berkas yang didaftarkan manual: kolom nomornya berisi "Manual 2026", nomornya ditulis di catatan sebagai "NB : 6456/2026"
export function nomorDariCatatan(...catatan) {
  for (const c of catatan) {
    const m = bersih(c).match(/\bNB\s*[:.]?\s*(\d{2,6}\s*\/\s*20\d{2})/i);
    if (m) return nomorBerkas(m[1]);
  }
  return "";
}

const KECIL = new Set(["dan", "di", "ke", "dari", "untuk", "yang", "atau", "dengan", "pada", "oleh", "depan", "seberang", "belakang", "samping"]);
const SINGKATAN = new Set(["RT", "RW", "RTH", "TPU", "TPS", "TPA", "SD", "SDN", "SMP", "SMPN", "SLTPN", "SMA", "SMAN", "SMUN", "TK", "PAUD", "PKK", "PLN", "PDAM", "UPTD", "PSU", "PKL", "BLK", "KPP", "IPB", "BPK", "BNR", "BPBD", "PUPR", "PMI", "MAN", "MI", "MTS", "PT", "ROW", "SKB", "PSC", "ORARI", "KNPI", "LPM", "KORAMIL", "RSUD", "RSKIA", "BMU", "KPKN", "PGB", "RE", "KH", "BTM", "II", "III", "IV", "VI", "VII", "VIII", "IX", "XI", "XII", "XIII", "XIV", "XV", "VIP", "BCC", "AC"]);

export function hurufJudul(s) {
  return s.replace(/[^\s/(),-]+/g, (kata, pos) => {
    const polos = kata.replace(/[.]/g, "").toUpperCase();
    if (SINGKATAN.has(polos) || /^[^AIUEO\d]{3,5}$/.test(polos)) return kata.toUpperCase();
    if (/\d/.test(kata)) return kata;
    const kecil = kata.toLowerCase();
    if (pos > 0 && KECIL.has(kecil)) return kecil;
    return kecil.replace(/(^|[.'’])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
  });
}

const semuaBesar = (s) => /\p{Lu}{4,}/u.test(s) && !/\p{Ll}{3,}/u.test(s);
const semuaKecil = (s) => /\p{Ll}{3,}/u.test(s) && !/\p{Lu}/u.test(s);
// "Jalan DANAU LIMBOTO" -> "Jalan Danau Limboto", singkatan dibiarkan
const redakan = (s) => s.replace(/\p{Lu}{4,}/gu, (kata) => (SINGKATAN.has(kata) || !/[AIUEO]/.test(kata) ? kata : kata[0] + kata.slice(1).toLowerCase()));

export function ringkas(s, maks = 64) {
  if (s.length <= maks) return s;
  const tanpaKurung = s.replace(/\s*\([^()]*\)?\s*$/, "").trim();
  if (tanpaKurung.length >= 18 && tanpaKurung.length <= maks) return tanpaKurung;
  const dasar = tanpaKurung.length >= 18 ? tanpaKurung : s;
  const potong = dasar.slice(0, maks);
  const batas = Math.max(potong.lastIndexOf(", "), potong.lastIndexOf(" - "));
  if (batas >= 30) return potong.slice(0, batas).trim() + "\u2026";
  return potong.slice(0, potong.lastIndexOf(" ")).replace(/[\s,(&/-]+$|\s(dan|di|s\/d|dari|ke)$/g, "").trim() + "\u2026";
}

// ---------------------------------------------------------------- wilayah

const WILAYAH = {
  "Bogor Utara": ["Tegal Gundil", "Bantarjati", "Kedung Halang", "Ciparigi", "Cibuluh", "Ciluar", "Tanah Baru", "Cimahpar"],
  "Bogor Selatan": ["Lawang Gintung", "Batutulis", "Bondongan", "Empang", "Pamoyanan", "Ranggamekar", "Mulyaharja", "Cikaret", "Bojongkerta", "Rancamaya", "Kertamaya", "Harjasari", "Muarasari", "Genteng", "Pakuan", "Cipaku"],
  "Bogor Tengah": ["Babakan", "Sempur", "Tegallega", "Babakan Pasar", "Gudang", "Paledang", "Panaragan", "Pabaton", "Kebon Kelapa", "Cibogor", "Ciwaringin"],
  "Bogor Barat": ["Menteng", "Sindangbarang", "Bubulak", "Margajaya", "Balumbang Jaya", "Situgede", "Semplak", "Cilendek Barat", "Cilendek Timur", "Curug Mekar", "Curug", "Pasir Jaya", "Pasir Kuda", "Pasir Mulya", "Gunung Batu", "Loji"],
  "Bogor Timur": ["Baranangsiang", "Sukasari", "Katulampa", "Sindangsari", "Sindangrasa", "Tajur"],
  "Tanah Sareal": ["Kebon Pedes", "Tanah Sareal", "Kedung Badak", "Sukaresmi", "Kedung Waringin", "Kedung Jaya", "Sukadamai", "Mekarwangi", "Kencana", "Kayumanis", "Cibadak"],
};
export const KECAMATAN = [...Object.keys(WILAYAH), "Kabupaten Bogor"];

const kunciNama = (s) => s.toLowerCase().replace(/[^a-z]/g, "");
const PETA_KEL = new Map();
for (const [kec, daftar] of Object.entries(WILAYAH)) {
  for (const kel of daftar) PETA_KEL.set(kunciNama(kel), { kel, kec });
}
const PETA_KEC = new Map(KECAMATAN.map((k) => [kunciNama(k), k]));

export function wilayah(kelMentah, kecMentah, alamat) {
  const kel = isi(kelMentah);
  const kec = isi(kecMentah);
  if (/^kabupaten/i.test(kel) || /^kabupaten/i.test(kec)) return { kelurahan: "", kecamatan: "Kabupaten Bogor" };
  const cocok = PETA_KEL.get(kunciNama(kel));
  if (cocok) return { kelurahan: cocok.kel, kecamatan: cocok.kec };
  // kelurahan kosong: coba baca "Kel. X" dari alamat
  for (const m of bersih(alamat).matchAll(/\bkel(?:urahan)?\b[.\s]*([A-Za-z]+(?:\s+[A-Za-z]+)?)/gi)) {
    const dua = PETA_KEL.get(kunciNama(m[1]));
    const satu = PETA_KEL.get(kunciNama(m[1].split(/\s+/)[0]));
    const w = dua || satu;
    if (w) return { kelurahan: w.kel, kecamatan: w.kec };
  }
  let kecBaku = PETA_KEC.get(kunciNama(kec)) || "";
  if (!kecBaku) {
    const m = bersih(alamat).match(/\bkec(?:amatan)?\b[.\s]*([A-Za-z]+\s+[A-Za-z]+)/i);
    if (m) kecBaku = PETA_KEC.get(kunciNama(m[1])) || "";
  }
  return { kelurahan: kel ? hurufJudul(kel) : "", kecamatan: kecBaku };
}

// ---------------------------------------------------------------- peruntukan

const POLOS = /^(jalan|taman|mesjid|rumah tinggal|tpu|tps|tps komunal|tps 3r|psu|idle|tanah idle|tanah kosong|irigasi|kantor pemerintahan|sekolah dasar|bangunan sekolah|(sdn?|smp)\/sederajat|taman\/rth|taman ?\/ ?penghijauan|taman (dan )?penghijauan|taman jalur hijau|taman median|taman fasos\/fasum|ruang terbuka hijau|sarana olahraga|sarana ibadah|sarana pendidikan|lapangan olahraga|mushola|masjid|bangunan|puskesmas|posyandu\/posbindu|posyandu|tanah untuk jalan|lahan kosong|sarana taman|fasilitas pendidikan|fasilitas olahraga|pemakaman umum|bangunan puskesmas|sekolah|tk\/paud|rumah dinas|rumah negara|aset pemerintah kota bogor)?$/i;

function alamatRingkas(alamat) {
  let s = bersih(alamat);
  s = s
    .replace(/^tanah\s+untul?k\s+jalan\s+(kotamadya|khusus\s*\/\s*komplek|kabupaten\/kota)\b[\s-]*/i, "")
    .replace(/^tanah\s+jalan\s*\(khusus komplek\)\s*/i, "")
    .replace(/^tanah\s+jaringan\/saluran\s+(tanah\s+untuk\s+)?(sarana|prasarana)?\s*/i, "")
    .replace(/^tanah\s+bangunan\s+(taman\s*\/\s*wisata\s*\/\s*rekreasi|puskesmas|balai sidang\s*\/\s*pertemuan)\s*/i, "")
    .replace(/^lain-lain\s+tanah\s+/i, "")
    .replace(/^(tanah\s+jalan\s+)+/i, "")
    .replace(/^tanah\s+(bangunan|kosong\s+yang\s+tidak\s+diusahakan)\s+/i, "")
    .replace(/^pendidikan\s+dan\s+latihan\s*(\(\s*\w+\s*\))?\s*/i, "")
    .replace(/^prasarana\s+(?=jalan|pita)/i, "")
    .replace(/\(sebanyak\s+(\d+)\s+ruas\)/i, "($1 ruas)")
    // nama pengembang dibuang, letaknya tetap: "PT Contoh Jaya Abadi Jl. Melati" -> "Jl. Melati"
    .replace(/(?<!\bperumahan\s+)\bPT\.?\s+(?:(?!(?:jl|jln|jalan|gg|gang|blok|perum\w*|komplek\w*|villa|taman|cluster|kel|kec|rt|rw)\b)[A-Za-z]+\b[.\s]*){1,4}[\s,]*/gi, "")
    .replace(/^(.*?)\(\s*(villa\s+[^()]+?)\s*\)/i, (_, a, b) => `${a.trim()} ${b}`)
    .replace(/\s*[-,]?\s*tanah fasos\s*-?\s*fasum\s*$/i, "")
    .replace(/[\s,]*\b(provinsi\s+)?jawa\s+barat\b/gi, "")
    .replace(/,?\s*\bkota\s+bogor\b\s*$/i, "")
    .replace(/[\s,-]*\bkec(amatan|l)?\b[.\s]+[A-Za-z]+(\s+(utara|selatan|tengah|barat|timur|sareal|(bar|tim|sel|teng|ut)\b\.?))?/gi, "")
    .replace(/[\s,-]*\bkel(urahan)?\b[.\s]+[A-Za-z]+(\s+(gundil|halang|baru|gintung|mekar|pasar|kelapa|kalapa|jaya|gede|barat|timur|kuda|mulya|batu|pedes|sareal|badak|waringin|manis|tulis))?/gi, "")
    .replace(/\bRT\.?\s*\d+[\s,/.]*(RW\.?\s*)?\d*\b/gi, "")
    .replace(/\bRW\.?\s*\d+\b/gi, "")
    .replace(/\bkota\s+bogor\b/gi, "")
    .replace(/\(\s*\)/g, "")
    .replace(/\(\s+/g, "(")
    .replace(/\s+([,.)])/g, "$1")
    .replace(/(\s+(dan|di|&))+\s*$/gi, "")
    .replace(/,(\s*,)+/g, ",")
    .replace(/[\s,-]+$/g, "")
    .replace(/^[\s,./-]+/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return s;
}

function awalan(s) {
  const m = s.match(/^\(([^()]*(?:\([^()]*\)[^()]*)*)\)\s*(.*)$/);
  return m ? { jenis: m[1].trim(), sisa: m[2].trim() } : { jenis: "", sisa: s };
}

const JENIS_AWALAN = [
  [/^jalan/, "Jalan"], [/^taman/, "Taman & RTH"], [/^tpu/, "TPU"],
  [/^(sdn?|smp|tk|lain-lain sarana pendidikan)\b/, "Pendidikan"],
  [/^(puskesmas|posyandu|rumah sakit|lain-lain sarana kesehatan)/, "Kesehatan"],
  [/^(sarana ibadah|mesjid|masjid|rumah ibadah)/, "Sarana ibadah"], [/^sarana olahraga/, "Olahraga"],
  [/^kantor/, "Kantor"], [/^(tps|irigasi|idle|rumah tinggal|rumah negara|terminal|pasar|museum)/, "Lainnya"],
];

export function jenisBidang(teks, kodeBarang) {
  const kurung = teks.match(/^\(([^()]*)\)\s*(.*)$/);
  if (kurung) {
    const j = JENIS_AWALAN.find(([pola]) => pola.test(kurung[1].trim().toLowerCase()));
    if (j) return j[1];
    // "(lain-lain Kantor Pemerintahan) Kolam Benih Ikan": yang dinilai isinya, bukan awalannya
    if (/^(lain-lain|pinjam)/i.test(kurung[1].trim())) return jenisBidang(kurung[2].replace(/\(.*$/, "").trim() || "lain", "");
  }
  const s = teks.toLowerCase();
  if (/^\(?\s*(jalan|jl\b|jln|gg\b|gang)/.test(s) || /^tanah (untuk )?jalan/.test(s) || /ramp/.test(s)) return "Jalan";
  if (/\btpu\b|makam|kuburan/.test(s)) return "TPU";
  if (/\bsdn?\b|\bsmp|sltp|\bsma|\btk\b|paud|sekolah|pendidikan|sanggar/.test(s)) return "Pendidikan";
  if (/puskesmas|pustu|posyandu|posbindu|rumah sakit|rsud|kesehatan|labkes/.test(s)) return "Kesehatan";
  if (/masjid|mesjid|mushola|musholla|ibadah|gereja/.test(s)) return "Sarana ibadah";
  if (/olah ?raga|lapangan|basket|jogging/.test(s) && !/taman/.test(s)) return "Olahraga";
  if (/taman|rth|hijau|median|bund?eran|bermain/.test(s)) return "Taman & RTH";
  if (/kantor|dinas|badan|kelurahan|kecamatan|gedung|balai/.test(s)) return "Kantor";
  if (/^1\.3\.1\.01\.03\.07/.test(kodeBarang || "")) return "Jalan";
  if (/^1\.3\.1\.01\.03\.13/.test(kodeBarang || "")) return "Taman & RTH";
  return "Lainnya";
}

export function rapikanPeruntukan(mentah, alamat) {
  const asal = bersih(mentah).replace(/^\d+$/, "");
  const { jenis, sisa } = awalan(asal);
  let inti = sisa.replace(/^kec\.?\s*(bogor\s+\w+|tanah\s+sareal)\s*-\s*/i, "");
  const jalan = /^jalan$/i.test(jenis);
  if (/^tps$/i.test(jenis) && !/tpa|akhir|landasan|timur/i.test(inti)) inti = /komunal/i.test(inti) ? "TPS komunal" : /\b3 ?r\b/i.test(inti) ? (/sampah/i.test(inti) ? "TPS 3R" : inti.replace(/\b3 ?r\b/i, "TPS 3R")) : "TPS";
  else if (/^lain-lain kantor pemerintah(an)?$/i.test(jenis) && !inti) inti = "Kantor pemerintahan";
  else if (/^(puskesmas|terminal|pasar|mesjid|masjid)$/i.test(jenis) && inti && !new RegExp(jenis, "i").test(inti)) inti = `${jenis} ${inti}`;
  else if (jenis) {
    if (jalan) inti = inti && !/^(jalan|jl\.?|jln\.?|gg\.?|gang)\b/i.test(inti) ? `Jalan ${inti}` : inti || "Jalan";
    else if (/^taman/i.test(jenis)) inti = inti && !/taman|rth|hijau|pulo/i.test(inti) ? (/^psu$/i.test(inti) ? "Taman" : `Taman ${inti}`) : inti || "Taman/RTH";
    else if (/^pinjam pakai$/i.test(jenis)) {
      const { sisa: s2 } = awalan(inti);
      inti = `Pinjam pakai ${(s2 || inti).replace(/^-\s*/, "")}`;
    } else if (!inti) inti = jenis;
  }
  inti = inti
    .replace(/^\(?pinjam pakai\)?\s*-\s*/i, "Pinjam pakai ")
    .replace(/\((lain-lain[^)]*|PINJAM PAKAI)\)/gi, "")
    .replace(/^pemakaian kekayaan daerah\s*-\s*/i, "")
    .replace(/^inventarisasi bmd\s+/i, "")
    .replace(/^tanah\s+(untuk\s+)?bangunan\s+(instalasi\s+)?/i, "")
    .replace(/^tanah\s+untuk\s+jalan$/i, "Jalan")
    .replace(/^tanah\s+jalan\s+/i, "Jalan ")
    .replace(/^bangunan\s+sekolah\s+dasar\s+/i, "SD ")
    .replace(/^bangunan\s+(sekolah\s+)?(?=(sdn?|smpn?|sltpn?|tk|paud|sman?|eks)\b)/i, "")
    .replace(/^gg\.?\s*(?=[A-Za-z])/i, "Gang ")
    .replace(/^bangunan\s+puskesmas\b/i, "Puskesmas")
    .replace(/^puskesmas\s+puskesmas/i, "Puskesmas")
    .replace(/^\(([^()]+)\)$/, "$1")
    .replace(/^\(([^()]+)\)\s+(?=\S)/, "$1 ")
    .replace(/^(untuk)\s+/i, "")
    .replace(/^kec\.?\s*(bogor\s+\w+|tanah\s+sareal)\s*-\s*/i, "")
    .replace(/^(jl|jln)\.?\s+/i, "Jalan ")
    .replace(/^jalan\s+jalan\b/i, "Jalan")
    .replace(/,(?=\S)/g, ", ")
    .replace(/\s*-{2,}\s*/g, ", ")
    .replace(/\s+([,.)])/g, "$1")
    .replace(/[\s,-]+$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  // Hanya nama jenisnya saja ("Jalan", "Taman"): lengkapi dari alamat supaya kartunya bisa dibedakan
  if (POLOS.test(inti) || !/\s/.test(inti)) {
    const dasar = !inti ? "" : /^(tps|kantor) /i.test(inti) || /^\p{Lu}{2,5}$/u.test(inti) ? inti : /^bangunan sekolah$/i.test(inti) ? "Sekolah" : hurufJudul(inti);
    const letak = alamatRingkas(alamat);
    // "Jl. X - Taman Pulo Jl. Y": ambil potongan yang memang menyebut jenisnya
    const kataDasar = dasar.toLowerCase().split(/[\s/]/)[0];
    const bagian = kataDasar && !/^jalan$/i.test(dasar) ? letak.split(/\s+-\s+/).find((p) => p.toLowerCase().startsWith(kataDasar) && p.length > kataDasar.length + 3) : "";
    if (/sederajat$/i.test(dasar)) inti = letak || dasar;
    else if (bagian) inti = bagian;
    else if (/^bangunan$/i.test(dasar)) inti = letak || dasar;
    else if (letak) {
      if (/^jalan$/i.test(dasar) && /^saluran\b/i.test(letak)) inti = letak;
      else if (/^jalan$/i.test(dasar)) inti = /^(jalan|jl|jln|gg|gang)\b/i.test(letak) ? letak : `Jalan ${letak}`;
      else if (dasar && letak.toLowerCase().startsWith(dasar.toLowerCase())) inti = letak;
      else if (/^taman/i.test(dasar) && /^taman\b/i.test(letak)) inti = letak;
      else inti = dasar ? `${dasar}, ${letak}` : letak;
      inti = inti.replace(/^(jl|jln)\.?\s+/i, "Jalan ");
    } else inti = dasar;
  }
  inti = inti
    .replace(/^jalan\s+(gg\.?\s*|gang\s+)(?=\S)/i, "Gang ")
    .replace(/^gg\.?\s*(?=\p{Lu})/iu, "Gang ")
    .replace(/^jalan\s+perumahan/i, "Jalan Perumahan");
  inti = semuaBesar(inti) || semuaKecil(inti) ? hurufJudul(inti) : redakan(inti);
  inti = inti.replace(/\(\s+/g, "(").replace(/^\p{Ll}/u, (c) => c.toUpperCase());
  return ringkas(inti) || "Peruntukan belum diisi";
}

// ---------------------------------------------------------------- posisi

export function tahapDariPosisi(posisi, keterangan, adaBerkas) {
  const p = posisi.toLowerCase();
  if (/^terbit/.test(p)) return { tahap: "sertipikat", rincian: /belum/.test(p) ? "Terbit, belum diambil" : "Terbit, sudah diserahkan" };
  if (/^phi/.test(p)) return { tahap: "php", rincian: "PHI (cetak sertipikat)" };
  if (/^ptip|panitia|risalah/.test(p)) return { tahap: "php", rincian: "PTIP (panitia dan risalah)" };
  if (/^php|ditunda/.test(p)) return { tahap: "php", rincian: hurufAwal(posisi) };
  if (/^pengukuran/.test(p)) return { tahap: "pengukuran", rincian: "Pengukuran" };
  if (/^pemetaan|^pemeriksaan|^perbaikan/.test(p)) return { tahap: "pengukuran", rincian: hurufAwal(posisi) };
  if (/dikembalikan/.test(p)) return { tahap: "loket", rincian: "Dikembalikan" };
  if (/bisa di ?proses/.test(p)) return { tahap: "loket", rincian: "Bisa diproses" };
  if (/^ditutup/.test(p)) return { tahap: "kib_a", rincian: "Berkas ditutup BPN" };
  if (/^belum lengkap/.test(p)) return { tahap: "kib_a", rincian: "Belum lengkap (GU/BAST/eviden)" };
  if (/^lengkap/.test(p)) return { tahap: "kib_a", rincian: "Berkas lengkap, belum didaftar" };
  if (/^terbit/i.test(keterangan)) return { tahap: "sertipikat", rincian: "Terbit, sudah diserahkan" };
  if (posisi) return { tahap: adaBerkas ? "loket" : "kib_a", rincian: hurufAwal(posisi) };
  if (adaBerkas) return { tahap: "loket", rincian: "Posisi belum diisi" };
  return { tahap: "kib_a", rincian: "Calon daftar" };
}
const hurufAwal = (s) => s.replace(/^\p{Ll}/u, (c) => c.toUpperCase());

export function tahapDariKib(status, detail) {
  const d = detail.toLowerCase();
  if (/^sudah/i.test(status) || /^selesai/.test(d)) {
    return { tahap: "sertipikat", rincian: /2026/.test(d) ? "Terbit 2026, tidak ada di kertas kerja" : "Terbit sebelum 2026" };
  }
  let r = "Belum ada keterangan";
  if (/tidak diketahui/.test(d)) r = "Lokasi belum diketahui";
  else if (/lokasi diketahui/.test(d)) r = "Lokasi diketahui";
  else if (/ada sketsa/.test(d)) r = "Ada sketsa";
  else if (/done e/.test(d)) r = "E-office selesai";
  else if (/tertolak/.test(d)) r = "Tertolak verval";
  else if (/ditolak/.test(d)) r = "Daftar mitra ditolak";
  else if (/daftar mitra/.test(d)) r = "Daftar mitra, tidak ada di kertas kerja";
  else if (/berkas fisik/.test(d)) r = "Berkas fisik 2026, tidak ada di kertas kerja";
  else if (/tidak di ?proses/.test(d)) r = "Tidak diproses";
  else if (/bermasalah/.test(d)) r = "Bermasalah";
  return { tahap: "kib_a", rincian: r };
}

// ---------------------------------------------------------------- kepala kolom

const samakan = (s) => bersih(s).toLowerCase();

function indeksKolom(kepala, nama, ke = 0) {
  let n = 0;
  for (let i = 0; i < kepala.length; i++) {
    if (samakan(kepala[i]) === nama.toLowerCase() && n++ === ke) return i;
  }
  return -1;
}

function kolomWajib(kepala, daftar, sheet) {
  const hasil = {};
  const hilang = [];
  for (const [k, nama, wajib = true, ke = 0] of daftar) {
    const i = indeksKolom(kepala, nama, ke);
    if (i < 0 && wajib) hilang.push(nama);
    hasil[k] = i;
  }
  if (hilang.length) throw new Error(`Kolom tidak ditemukan di sheet ${sheet}: ${hilang.join(", ")}`);
  return hasil;
}

const KOLOM_KIB = [
  ["status", "Keterangan Status"], ["detail", "Status Detail"], ["kib", "KIB ID"],
  ["rekon", "Rekon daftar mitra", false], ["respati", "Rekon Respati (Status)", false], ["respatiKet", "Rekon Respati (Keterangan)", false],
  ["pic", "PIC Ukur/Berkas", false], ["verif", "Verif BKAD", false], ["alamat", "Letak / Alamat"],
  ["berkas", "No Berkas Mitra", false], ["ketMitra", "Ket mitra/import", false], ["guna", "Penggunaan", false],
  ["gunaRapi", "Penggunaan dirapihkan"], ["sertipikat", "no sertipikat", false], ["kel", "Kelurahan"], ["kec", "Kecamatan"],
  ["utara", "Batas Utara", false], ["timur", "Batas Timur", false], ["selatan", "Batas Selatan", false], ["barat", "Batas Barat", false],
  ["maps", "Link Maps", false], ["luasBaru", "Luas terbaru", false], ["harga", "Harga", false], ["asal", "Asal Usul", false],
  ["barang", "Jenis Barang / Nama Barang", false], ["kode", "Kode Barang", false], ["reg", "No Reg", false], ["nibar", "NIBAR", false],
  ["skpd", "SKPD", false], ["luas", "Luas"], ["tahun", "Tahun Pembelian", false], ["hak", "Status Tanah", false],
];
const KOLOM_STATUS = [
  ["tahun", "Tahun"], ["kib", "KIB ID"], ["kel", "Kelurahan"], ["kec", "Kecamatan"], ["guna", "Peruntukan"], ["luas", "Luas"],
  ["berkas", "Nomor Berkas"], ["ket", "Keterangan"], ["posisi", "Posisi Berkas"], ["proses", "Keterangan Proses", false], ["bpn", "Catatan/Keterangan BPN", false],
];

// ---------------------------------------------------------------- sidik isi (FNV-1a 53 bit)

export function sidik(teks) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < teks.length; i++) {
    const c = teks.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

// ---------------------------------------------------------------- utama

const ID_SAH = /^\d+(\.\d+)?$/;
const url = (s) => { const m = bersih(s).match(/https:\/\/[^\s,;]+/); return m ? m[0] : ""; };

export function olah(tabelKib, tabelStatus) {
  // --- KIBs A 2026
  const kepalaKib = tabelKib[0] || [];
  const k = kolomWajib(kepalaKib, KOLOM_KIB, "KIBs A 2026");
  const ambil = (r, i) => (i >= 0 && i < r.length ? r[i] : "");

  const kib = [];
  for (let n = 1; n < tabelKib.length; n++) {
    const r = tabelKib[n];
    if (!isi(ambil(r, k.kib)) && !isi(ambil(r, k.alamat)) && !isi(ambil(r, k.gunaRapi))) continue;
    kib.push({
      r, n: n + 1,
      kib: rapikanId(ambil(r, k.kib)),
      nb: nomorBerkas(ambil(r, k.rekon)), nb2: nomorBerkas(ambil(r, k.berkas)),
      kel: kunciNama(bersih(ambil(r, k.kel))),
      selesai: /^sudah/i.test(bersih(ambil(r, k.status))),
      dipakai: false,
    });
  }

  // --- kertas kerja status (posisi berkas)
  const barisKepala = tabelStatus.findIndex((r) => r.some((c) => samakan(c) === "kib id") && r.some((c) => samakan(c) === "posisi berkas"));
  if (barisKepala < 0) throw new Error("Kepala kolom 'KIB ID' dan 'Posisi Berkas' tidak ditemukan di sheet Database");
  const s = kolomWajib(tabelStatus[barisKepala], KOLOM_STATUS, "Database");
  const status = [];
  for (let n = barisKepala + 1; n < tabelStatus.length; n++) {
    const r = tabelStatus[n];
    if (!isi(ambil(r, s.guna)) && !isi(ambil(r, s.berkas)) && !isi(ambil(r, s.kib))) continue;
    const id = rapikanId(ambil(r, s.kib));
    status.push({ r, n: n + 1, kib: ID_SAH.test(id) ? id : "", nb: nomorBerkas(ambil(r, s.berkas)), kel: kunciNama(bersih(ambil(r, s.kel))), luas: angka(ambil(r, s.luas)) });
  }

  // --- pasangkan: KIB ID dan nomor berkas sama-sama jadi petunjuk
  const perId = new Map(), perNb = new Map();
  const tambah = (m, key, v) => { if (key) (m.get(key) || m.set(key, []).get(key)).push(v); };
  for (const x of kib) { tambah(perId, x.kib, x); tambah(perNb, x.nb, x); if (x.nb2 !== x.nb) tambah(perNb, x.nb2, x); }

  const nilai = (st, x) =>
    (st.kib && x.kib === st.kib ? 4 : 0) + (st.nb && (x.nb === st.nb || x.nb2 === st.nb) ? 3 : 0) +
    (x.kel === st.kel ? 1 : 0) + (st.luas !== null && (angka(ambil(x.r, k.luasBaru)) === st.luas || angka(ambil(x.r, k.luas)) === st.luas) ? 0.5 : 0) +
    (x.selesai ? -0.25 : 0);
  const pasangan = [];
  for (const st of status) {
    const calon = new Set([...(perId.get(st.kib) || []), ...(perNb.get(st.nb) || [])]);
    for (const x of calon) pasangan.push([nilai(st, x), st, x]);
  }
  pasangan.sort((p, q) => q[0] - p[0] || p[1].n - q[1].n || p[2].n - q[2].n);
  for (const [, st, x] of pasangan) {
    if (st.x || x.dipakai) continue;
    st.x = x; x.dipakai = true; x.st = st;
  }

  // --- susun kartu
  const hasil = [];
  const nomorUrut = new Map();
  const kunciUnik = (dasar) => {
    const ke = (nomorUrut.get(dasar) || 0) + 1;
    nomorUrut.set(dasar, ke);
    return ke === 1 ? dasar : `${dasar}~${ke}`;
  };

  const susun = (x, st) => {
    const r = x ? x.r : [];
    const a = (i) => (x ? isi(ambil(r, i)) : "");
    const b = (i) => (st ? isi(ambil(st.r, i)) : "");
    const alamat = a(k.alamat);

    const luasKib = x ? angka(a(k.luas)) : null;
    const luasUkur = x ? luasTerbaru(angka(a(k.luasBaru)), luasKib) : null;
    const luasStatus = st ? st.luas : null;
    const luas = luasStatus ?? luasUkur ?? luasKib;

    const berkas = (st && st.nb) || (x && (x.nb2 || x.nb)) || "";
    const nomor = berkas || (st ? nomorDariCatatan(b(s.bpn), b(s.proses), b(s.ket)) : "");
    const pos = st ? tahapDariPosisi(b(s.posisi), b(s.ket), Boolean(st.nb)) : tahapDariKib(a(k.status), a(k.detail));
    // KIB sudah bersertipikat tidak boleh turun gara-gara baris kertas kerja kosong
    if (st && x && x.selesai && pos.tahap === "kib_a") { pos.tahap = "sertipikat"; pos.rincian = "Terbit sebelum 2026"; }

    const gunaAsli = a(k.gunaRapi) || a(k.guna) || b(s.guna);
    const gunaKib = rapikanPeruntukan(gunaAsli, alamat);
    const gunaStatus = b(s.guna);
    const peruntukan = gunaStatus && !POLOS.test(gunaStatus) ? rapikanPeruntukan(gunaStatus, "") : gunaKib;
    const wil = st && PETA_KEL.has(st.kel) ? wilayah(b(s.kel), b(s.kec), "") : wilayah(a(k.kel) || b(s.kel), a(k.kec) || b(s.kec), alamat);

    const kibId = x ? (ID_SAH.test(x.kib) || /^\d/.test(x.kib) ? x.kib : "") : st.kib;
    const dasar = kibId || (berkas ? `b-${berkas}` : `x-${sidik([alamat, gunaAsli, b(s.guna), String(luas), b(s.kel)].join("|"))}`);
    const id = kunciUnik(dasar);
    const nosert = a(k.sertipikat);

    const rinci = {
      alamat, peruntukan_asli: gunaAsli || gunaStatus,
      luas_kib: luasKib, luas_ukur: luasUkur, luas_berkas: luasStatus,
      skpd: a(k.skpd).replace(/^[\d.]+\s*-\s*/, ""), harga: x ? angka(a(k.harga)) : null, tahun_perolehan: a(k.tahun),
      asal_usul: a(k.asal), nama_barang: a(k.barang), kode_barang: a(k.kode), no_reg: a(k.reg), nibar: a(k.nibar), status_tanah: a(k.hak),
      batas_utara: a(k.utara), batas_timur: a(k.timur), batas_selatan: a(k.selatan), batas_barat: a(k.barat),
      link_maps: url(a(k.maps)), pic: a(k.pic), respati: [a(k.respati), a(k.respatiKet)].filter(Boolean).join(" - "), verif_bkad: a(k.verif),
      status_kib: [a(k.status), a(k.detail)].filter(Boolean).join(" - "),
      posisi_berkas: b(s.posisi), keterangan_proses: b(s.proses), catatan_bpn: b(s.bpn), berkas_tahun: b(s.tahun),
    };
    const cek = [];
    if (kibId && (perId.get(kibId) || []).length > 1) cek.push(`KIB ID ini tercatat ${perId.get(kibId).length} kali di KIBs A 2026`);
    if (!kibId) cek.push(x && x.kib ? `KIB ID di spreadsheet tertulis "${x.kib}"` : "KIB ID belum diisi di spreadsheet");
    else if (!x) cek.push("KIB ID ini tidak ada di KIBs A 2026");
    if (/\./.test(kibId) && rinci.harga) cek.push("KIB pecahan: harga masih harga induk, belum dipecah");
    if (cek.length) rinci.cek = cek;
    for (const key of Object.keys(rinci)) if (rinci[key] === "" || rinci[key] === null || rinci[key] === undefined) delete rinci[key];

    const kartu = {
      id, kib_id: kibId || null, peruntukan, jenis: jenisBidang(gunaStatus && !POLOS.test(gunaStatus) ? gunaStatus : `${gunaAsli} ${gunaAsli ? "" : alamat}`.trim(), a(k.kode)),
      luas: luas === null ? null : bulat2(luas), kelurahan: wil.kelurahan || null, kecamatan: wil.kecamatan || null,
      tahap: pos.tahap, rincian: pos.rincian, nomor_berkas: nomor || null,
      no_sertipikat: pos.tahap === "sertipikat" && /\d/.test(nosert) ? nosert : null, rinci,
    };
    kartu.sidik = sidik(JSON.stringify(kartu));
    hasil.push(kartu);
  };

  for (const x of kib) susun(x, x.st || null);
  for (const st of status) if (!st.x) susun(null, st);

  return { kartu: hasil, jumlah: { kib: kib.length, status: status.length, tanpaPasangan: status.filter((t) => !t.x).length } };
}
