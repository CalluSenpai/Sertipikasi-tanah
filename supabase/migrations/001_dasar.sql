-- SI-KIB: papan kerja sertipikasi tanah Pemerintah Kota Bogor
-- Semua akses lewat fungsi (RPC). Tabel hanya bisa dibaca oleh akun yang sudah disetujui.

create schema if not exists privat;
revoke all on schema privat from public;
grant usage on schema privat to authenticated, service_role;

-- ------------------------------------------------------------ tabel

create table public.profil (
  id            uuid primary key references auth.users (id) on delete cascade,
  nama          text not null check (char_length(nama) between 2 and 80),
  email         text not null,
  peran         text not null default 'lihat' check (peran in ('admin', 'petugas', 'lihat')),
  status        text not null default 'menunggu' check (status in ('menunggu', 'aktif', 'nonaktif')),
  dibuat_pada   timestamptz not null default now(),
  diputus_pada  timestamptz,
  diputus_oleh  text
);

create table public.bidang (
  id             text primary key,
  kib_id         text,
  peruntukan     text not null,
  jenis          text not null,
  luas           numeric(14, 2),
  kelurahan      text,
  kecamatan      text,
  tahap          text not null check (tahap in ('kib_a', 'rencana', 'loket', 'pengukuran', 'php', 'sertipikat')),
  tahap_sumber   text not null check (tahap_sumber in ('kib_a', 'rencana', 'loket', 'pengukuran', 'php', 'sertipikat')),
  rincian        text,
  nomor_berkas   text,
  no_sertipikat  text,
  rinci          jsonb not null default '{}'::jsonb,
  catatan        text check (char_length(catatan) <= 2000),
  digeser        boolean not null default false,
  digeser_pada   timestamptz,
  digeser_oleh   text,
  sidik          text,
  aktif          boolean not null default true,
  hilang         boolean not null default false,
  versi          bigint not null default 0,
  diubah_pada    timestamptz not null default now()
);
create index bidang_versi_idx on public.bidang (versi);

create table public.riwayat (
  id          bigint generated always as identity primary key,
  bidang_id   text not null references public.bidang (id) on delete cascade,
  jenis       text not null check (jenis in ('geser', 'sinkron', 'catatan')),
  dari        text,
  ke          text,
  isi         text,
  oleh        uuid,
  oleh_nama   text not null,
  rombongan   uuid not null default gen_random_uuid(),
  pada        timestamptz not null default now()
);
create index riwayat_bidang_idx on public.riwayat (bidang_id, pada desc);
create index riwayat_pada_idx on public.riwayat (pada desc);

create table public.pengaturan (
  kunci  text primary key,
  nilai  jsonb not null
);
insert into public.pengaturan (kunci, nilai) values
  ('target', '{"2026": 872}'::jsonb),
  ('sinkron', '{"status": "belum"}'::jsonb);

-- Satu baris penanda: tiap perubahan papan menaikkan versinya. Peramban berlangganan ke baris ini.
create table public.denyut (
  id     smallint primary key default 1 check (id = 1),
  versi  bigint not null default 0,
  pada   timestamptz not null default now()
);
insert into public.denyut default values;

create table privat.undangan (
  sidik          text primary key,
  peran          text not null check (peran in ('admin', 'petugas', 'lihat')),
  kedaluwarsa    timestamptz not null,
  dipakai_pada   timestamptz,
  dipakai_email  text
);
create table privat.kunci (
  nama   text primary key,
  sidik  text not null
);

-- ------------------------------------------------------------ penomoran versi

create function privat.naikkan_versi() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.denyut set versi = versi + 1, pada = now() where id = 1;
  return null;
end $$;

create function privat.isi_versi() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.versi := (select d.versi from public.denyut d where d.id = 1);
  new.diubah_pada := now();
  return new;
end $$;

create trigger bidang_naikkan_versi before insert or update on public.bidang
  for each statement execute function privat.naikkan_versi();
create trigger bidang_isi_versi before insert or update on public.bidang
  for each row execute function privat.isi_versi();

-- ------------------------------------------------------------ hak akses

create function privat.peran_saya() returns text
language sql stable security definer set search_path = '' as $$
  select p.peran from public.profil p where p.id = (select auth.uid()) and p.status = 'aktif'
$$;

alter table public.profil     enable row level security;
alter table public.bidang     enable row level security;
alter table public.riwayat    enable row level security;
alter table public.pengaturan enable row level security;
alter table public.denyut     enable row level security;
alter table privat.undangan   enable row level security;
alter table privat.kunci      enable row level security;

create policy "baca profil sendiri" on public.profil     for select to authenticated using (id = (select auth.uid()));
create policy "baca bidang"         on public.bidang     for select to authenticated using ((select privat.peran_saya()) is not null);
create policy "baca riwayat"        on public.riwayat    for select to authenticated using ((select privat.peran_saya()) is not null);
create policy "baca pengaturan"     on public.pengaturan for select to authenticated using ((select privat.peran_saya()) is not null);
create policy "baca denyut"         on public.denyut     for select to authenticated using ((select privat.peran_saya()) is not null);

revoke all on public.profil, public.bidang, public.riwayat, public.pengaturan, public.denyut from anon, authenticated;
grant select on public.profil, public.bidang, public.riwayat, public.pengaturan, public.denyut to authenticated;
revoke all on all tables in schema privat from public, anon, authenticated;

-- ------------------------------------------------------------ fungsi untuk halaman web

create function public.saya() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'nama', p.nama, 'email', p.email, 'peran', p.peran, 'status', p.status)
  from public.profil p where p.id = (select auth.uid())
$$;

-- p_sejak = 0: seluruh kartu. Selain itu: hanya kartu yang berubah sejak versi tersebut.
create function public.papan(p_sejak bigint default 0) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select case when (select privat.peran_saya()) is null then null else jsonb_build_object(
    'versi',   (select d.versi from public.denyut d where d.id = 1),
    'sinkron', (select g.nilai from public.pengaturan g where g.kunci = 'sinkron'),
    'target',  (select g.nilai from public.pengaturan g where g.kunci = 'target'),
    'baris',   coalesce((
      select jsonb_agg(jsonb_build_array(
        b.id, b.kib_id, b.peruntukan, b.jenis, b.luas, b.kelurahan, b.kecamatan, b.tahap, b.rincian,
        b.nomor_berkas, b.digeser, b.tahap_sumber, b.aktif, extract(epoch from b.digeser_pada)::bigint))
      from public.bidang b
      where b.versi > p_sejak and (p_sejak > 0 or b.aktif)), '[]'::jsonb)
  ) end
$$;

create function public.detail_bidang(p_id text) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'bidang', to_jsonb(b) - 'sidik' - 'versi',
    'riwayat', coalesce((
      select jsonb_agg(jsonb_build_object('jenis', r.jenis, 'dari', r.dari, 'ke', r.ke, 'isi', r.isi, 'nama', r.oleh_nama, 'pada', r.pada) order by r.pada desc, r.id desc)
      from (select * from public.riwayat r0 where r0.bidang_id = p_id order by r0.pada desc, r0.id desc limit 50) r), '[]'::jsonb))
  from public.bidang b where b.id = p_id
$$;

-- Satu baris per geseran; geseran banyak kartu sekaligus diringkas jadi satu.
create function public.aktivitas(p_batas int default 12) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'jenis', x.jenis, 'nama', x.nama, 'pada', x.pada, 'jumlah', x.jumlah, 'dari', x.dari, 'ke', x.ke,
    'id', x.bidang_id, 'kib_id', b.kib_id, 'peruntukan', b.peruntukan) order by x.pada desc), '[]'::jsonb)
  from (
    select r.rombongan, r.jenis, min(r.oleh_nama) as nama, max(r.pada) as pada, count(*) as jumlah,
           case when min(r.dari) = max(r.dari) then min(r.dari) end as dari,
           case when min(r.ke) = max(r.ke) then min(r.ke) end as ke,
           min(r.bidang_id) as bidang_id
    from (select * from public.riwayat r0 order by r0.pada desc limit 3000) r
    group by r.rombongan, r.jenis
    order by max(r.pada) desc
    limit least(greatest(p_batas, 1), 100)
  ) x join public.bidang b on b.id = x.bidang_id
$$;

create function privat.pelaku(p_boleh text[]) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_nama text;
  v_peran text;
begin
  select p.nama, p.peran into v_nama, v_peran from public.profil p where p.id = auth.uid() and p.status = 'aktif';
  if v_peran is null then
    raise exception 'Akun belum aktif' using errcode = '42501';
  elsif v_peran <> all (p_boleh) then
    raise exception 'Akun ini tidak punya hak untuk tindakan tersebut' using errcode = '42501';
  end if;
  return v_nama;
end $$;

create function public.pindah(p_ids text[], p_ke text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_nama text := privat.pelaku(array['admin', 'petugas']);
  v_rombongan uuid := gen_random_uuid();
  v_jumlah int;
begin
  if p_ke is null or p_ke not in ('kib_a', 'rencana', 'loket', 'pengukuran', 'php', 'sertipikat') then
    raise exception 'Kolom tujuan tidak dikenal' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_ids), 0) not between 1 and 1000 then
    raise exception 'Pilih 1 sampai 1000 bidang' using errcode = '22023';
  end if;
  perform 1 from public.denyut where id = 1 for update;  -- satu penulis pada satu waktu, supaya nomor versi berurutan

  with lama as (
    select b.id, b.tahap from public.bidang b
    where b.id in (select unnest(p_ids)) and b.aktif and b.tahap <> p_ke
  ), ubah as (
    update public.bidang b
       set tahap = p_ke, digeser = (p_ke <> b.tahap_sumber), digeser_pada = now(), digeser_oleh = v_nama
      from lama where b.id = lama.id
    returning b.id, lama.tahap as dari
  )
  insert into public.riwayat (bidang_id, jenis, dari, ke, oleh, oleh_nama, rombongan)
  select u.id, 'geser', u.dari, p_ke, auth.uid(), v_nama, v_rombongan from ubah u;
  get diagnostics v_jumlah = row_count;

  return jsonb_build_object('jumlah', v_jumlah);
end $$;

create function public.simpan_catatan(p_id text, p_catatan text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_nama text := privat.pelaku(array['admin', 'petugas']);
  v_catatan text := nullif(btrim(p_catatan), '');
begin
  if char_length(v_catatan) > 2000 then
    raise exception 'Catatan paling panjang 2000 huruf' using errcode = '22023';
  end if;
  perform 1 from public.denyut where id = 1 for update;
  update public.bidang set catatan = v_catatan where id = p_id and catatan is distinct from v_catatan;
  if found then
    insert into public.riwayat (bidang_id, jenis, isi, oleh, oleh_nama) values (p_id, 'catatan', v_catatan, auth.uid(), v_nama);
  end if;
end $$;

create function public.simpan_target(p_tahun int, p_target int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform privat.pelaku(array['admin']);
  if p_tahun not between 2020 and 2100 or p_target not between 0 and 100000 then
    raise exception 'Target tidak masuk akal' using errcode = '22023';
  end if;
  update public.pengaturan set nilai = case when p_target = 0 then nilai - p_tahun::text else nilai || jsonb_build_object(p_tahun::text, p_target) end
  where kunci = 'target';
  update public.denyut set versi = versi + 1, pada = now() where id = 1;
end $$;

-- ------------------------------------------------------------ akun (admin)

create function public.daftar_akun() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform privat.pelaku(array['admin']);
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'nama', p.nama, 'email', p.email, 'peran', p.peran, 'status', p.status,
      'dibuat_pada', p.dibuat_pada, 'terakhir_masuk', u.last_sign_in_at)
      order by (p.status = 'menunggu') desc, (p.status = 'aktif') desc, lower(p.nama)), '[]'::jsonb)
    from public.profil p join auth.users u on u.id = p.id);
end $$;

create function public.atur_akun(p_id uuid, p_peran text, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_nama text := privat.pelaku(array['admin']);
begin
  if p_id = auth.uid() then
    raise exception 'Peran dan status akun sendiri tidak bisa diubah dari sini' using errcode = '22023';
  end if;
  if p_peran not in ('admin', 'petugas', 'lihat') or p_status not in ('aktif', 'nonaktif') then
    raise exception 'Peran atau status tidak dikenal' using errcode = '22023';
  end if;
  update public.profil set peran = p_peran, status = p_status, diputus_pada = now(), diputus_oleh = v_nama where id = p_id;
  if not found then raise exception 'Akun tidak ditemukan' using errcode = 'P0002'; end if;
end $$;

-- ------------------------------------------------------------ hanya untuk fungsi server (service_role)

create function public.cek_kunci(p_nama text, p_sidik text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from privat.kunci k where k.nama = p_nama and k.sidik = p_sidik)
$$;

create function public.pakai_undangan(p_sidik text, p_email text) returns text
language sql security definer set search_path = '' as $$
  update privat.undangan set dipakai_pada = now(), dipakai_email = p_email
  where sidik = p_sidik and dipakai_pada is null and kedaluwarsa > now()
  returning peran
$$;

create function public.batal_undangan(p_sidik text) returns void
language sql security definer set search_path = '' as $$
  update privat.undangan set dipakai_pada = null, dipakai_email = null where sidik = p_sidik
$$;

create function public.sidik_sumber() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(b.id, b.sidik), '{}'::jsonb) from public.bidang b where not b.hilang
$$;

create function public.catat_sinkron(p_nilai jsonb) returns void
language sql security definer set search_path = '' as $$
  update public.pengaturan set nilai = p_nilai where kunci = 'sinkron'
$$;

-- p_kartu: kartu yang isinya berubah. p_ids: seluruh id yang ada di spreadsheet saat ini.
create function public.terapkan_sinkron(p_kartu jsonb, p_ids text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_ada int; v_pindah int; v_baru int; v_ubah int; v_hilang int;
  v_rombongan uuid := gen_random_uuid();
begin
  perform 1 from public.denyut where id = 1 for update;

  drop table if exists pg_temp.masuk;
  create temp table masuk on commit drop as
  select * from jsonb_to_recordset(p_kartu) as x (
    id text, kib_id text, peruntukan text, jenis text, luas numeric, kelurahan text, kecamatan text,
    tahap text, rincian text, nomor_berkas text, no_sertipikat text, rinci jsonb, sidik text);

  -- pengaman: spreadsheet rusak atau terhapus sebagian tidak boleh mengacak papan
  select count(*) into v_ada from public.bidang where not hilang;
  if v_ada > 500 and cardinality(p_ids) < v_ada * 0.85 then
    raise exception 'Isi spreadsheet tinggal % baris dari %, sinkron dihentikan', cardinality(p_ids), v_ada;
  end if;
  select count(*) into v_pindah from pg_temp.masuk m join public.bidang b on b.id = m.id where b.tahap_sumber <> m.tahap;
  if v_ada > 500 and v_pindah > v_ada * 0.15 then
    raise exception '% posisi berubah sekaligus di spreadsheet, sinkron dihentikan', v_pindah;
  end if;

  -- posisi di spreadsheet berubah: kartunya ikut
  insert into public.riwayat (bidang_id, jenis, dari, ke, oleh_nama, rombongan)
  select b.id, 'sinkron', b.tahap, m.tahap, 'Spreadsheet', v_rombongan
  from pg_temp.masuk m join public.bidang b on b.id = m.id
  where b.tahap_sumber <> m.tahap and b.tahap <> m.tahap;

  update public.bidang b set
    kib_id = m.kib_id, peruntukan = m.peruntukan, jenis = m.jenis, luas = m.luas, kelurahan = m.kelurahan, kecamatan = m.kecamatan,
    rincian = m.rincian, nomor_berkas = m.nomor_berkas, no_sertipikat = m.no_sertipikat, rinci = m.rinci, sidik = m.sidik,
    tahap = case when b.tahap_sumber <> m.tahap then m.tahap else b.tahap end,
    digeser = case when b.tahap_sumber <> m.tahap then false else b.digeser end,
    tahap_sumber = m.tahap, aktif = true, hilang = false
  from pg_temp.masuk m where b.id = m.id;
  get diagnostics v_ubah = row_count;

  insert into public.bidang (id, kib_id, peruntukan, jenis, luas, kelurahan, kecamatan, tahap, tahap_sumber, rincian, nomor_berkas, no_sertipikat, rinci, sidik)
  select m.id, m.kib_id, m.peruntukan, m.jenis, m.luas, m.kelurahan, m.kecamatan, m.tahap, m.tahap, m.rincian, m.nomor_berkas, m.no_sertipikat, m.rinci, m.sidik
  from pg_temp.masuk m where not exists (select 1 from public.bidang b where b.id = m.id);
  get diagnostics v_baru = row_count;

  -- sudah tidak ada di spreadsheet: disembunyikan, kecuali yang sudah digeser di papan
  update public.bidang b set hilang = true, aktif = b.digeser
  where not b.hilang and not exists (select 1 from unnest(p_ids) u (id) where u.id = b.id);
  get diagnostics v_hilang = row_count;

  return jsonb_build_object('baru', v_baru, 'berubah', v_ubah, 'pindah', v_pindah, 'hilang', v_hilang);
end $$;

-- ------------------------------------------------------------ siapa boleh memanggil apa

revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema privat from public, anon, authenticated;
grant execute on function privat.peran_saya() to authenticated;
grant execute on function
  public.saya(), public.papan(bigint), public.detail_bidang(text), public.aktivitas(int), public.pindah(text[], text),
  public.simpan_catatan(text, text), public.simpan_target(int, int), public.daftar_akun(), public.atur_akun(uuid, text, text)
to authenticated;
grant execute on function
  public.cek_kunci(text, text), public.pakai_undangan(text, text), public.batal_undangan(text),
  public.sidik_sumber(), public.catat_sinkron(jsonb), public.terapkan_sinkron(jsonb, text[])
to service_role;
grant select, insert, update, delete on public.profil to service_role;

-- fungsi baru di kemudian hari juga tertutup sampai dibuka satu per satu
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- siaran langsung ke peramban
alter publication supabase_realtime add table public.denyut;
