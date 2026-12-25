-- KIB A menjadi daftar tersendiri, papan hanya berisi berkas per tahun (2026, 2027, dan seterusnya).
-- Spreadsheet tidak mengenal "rencana". Untuk bidang yang masuk rencana, posisi "kib_a" di spreadsheet dibaca sebagai "rencana",
-- supaya bidangnya tetap di papan tahun itu sampai nomor berkas atau posisinya muncul di spreadsheet.
create function privat.tahap_acuan(p_sumber text, p_rencana smallint) returns text
language sql immutable set search_path = '' as $$
  select case when p_rencana is not null and p_sumber = 'kib_a' then 'rencana' else p_sumber end
$$;
revoke execute on function privat.tahap_acuan(text, smallint) from public, anon, authenticated;

-- tahun rencana ikut dicatat di riwayat, supaya kalimatnya tetap benar saat tahun rencananya berganti
alter table public.riwayat add column tahun smallint;
update public.riwayat set tahun = 2027 where 'rencana' in (dari, ke);

-- p_rencana: kosong = biarkan aturan biasa, 0 = bukan bidang rencana, selain itu tahun rencananya (dipakai saat mengurungkan)
drop function public.pindah(text[], text);
create function public.pindah(p_ids text[], p_ke text, p_rencana int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_nama text := privat.pelaku(array['admin', 'petugas']);
  v_tahun smallint := (select (g.nilai ->> 'tahun')::smallint from public.pengaturan g where g.kunci = 'rencana');
  v_rombongan uuid := gen_random_uuid();
  v_jumlah int;
begin
  if p_ke is null or p_ke not in ('kib_a', 'rencana', 'loket', 'pengukuran', 'php', 'sertipikat') then
    raise exception 'Kolom tujuan tidak dikenal' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_ids), 0) not between 1 and 1000 then
    raise exception 'Pilih 1 sampai 1000 bidang' using errcode = '22023';
  end if;
  if p_rencana is not null and p_rencana <> 0 and p_rencana not between 2027 and 2100 then
    raise exception 'Tahun rencana tidak dikenal' using errcode = '22023';
  end if;
  perform 1 from public.denyut where id = 1 for update;  -- satu penulis pada satu waktu, supaya nomor versi berurutan

  with lama as (
    select b.id, b.tahap, b.rencana_tahun,
           (case when p_ke = 'kib_a' then null
                 when p_ke = 'rencana' then coalesce(nullif(p_rencana, 0), v_tahun)
                 when p_rencana is null then b.rencana_tahun
                 else nullif(p_rencana, 0) end)::smallint as rencana_baru
    from public.bidang b
    where b.id in (select unnest(p_ids)) and b.aktif
  ), ubah as (
    update public.bidang b
       set tahap = p_ke, rencana_tahun = lama.rencana_baru,
           digeser = (p_ke <> privat.tahap_acuan(b.tahap_sumber, lama.rencana_baru)), digeser_pada = now(), digeser_oleh = v_nama
      from lama
     where b.id = lama.id and (lama.tahap <> p_ke or lama.rencana_tahun is distinct from lama.rencana_baru)
    returning b.id, lama.tahap as dari, coalesce(lama.rencana_baru, lama.rencana_tahun) as tahun
  )
  insert into public.riwayat (bidang_id, jenis, dari, ke, oleh, oleh_nama, rombongan, tahun)
  select u.id, 'geser', u.dari, p_ke, auth.uid(), v_nama, v_rombongan, u.tahun from ubah u;
  get diagnostics v_jumlah = row_count;

  return jsonb_build_object('jumlah', v_jumlah);
end $$;
revoke execute on function public.pindah(text[], text, int) from public, anon;
grant execute on function public.pindah(text[], text, int) to authenticated;

create or replace function public.detail_bidang(p_id text) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'bidang', to_jsonb(b) - 'sidik' - 'versi',
    'riwayat', coalesce((
      select jsonb_agg(jsonb_build_object('jenis', r.jenis, 'dari', r.dari, 'ke', r.ke, 'isi', r.isi, 'nama', r.oleh_nama, 'tahun', r.tahun, 'pada', r.pada) order by r.pada desc, r.id desc)
      from (select * from public.riwayat r0 where r0.bidang_id = p_id order by r0.pada desc, r0.id desc limit 50) r), '[]'::jsonb))
  from public.bidang b where b.id = p_id
$$;

create or replace function public.aktivitas(p_batas int default 12) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'jenis', x.jenis, 'nama', x.nama, 'pada', x.pada, 'jumlah', x.jumlah, 'dari', x.dari, 'ke', x.ke, 'tahun', x.tahun,
    'id', x.bidang_id, 'kib_id', b.kib_id, 'peruntukan', b.peruntukan) order by x.pada desc), '[]'::jsonb)
  from (
    select r.rombongan, r.jenis, min(r.oleh_nama) as nama, max(r.pada) as pada, count(*) as jumlah,
           case when min(r.dari) = max(r.dari) then min(r.dari) end as dari,
           case when min(r.ke) = max(r.ke) then min(r.ke) end as ke,
           max(r.tahun) as tahun, min(r.bidang_id) as bidang_id
    from (select * from public.riwayat r0 order by r0.pada desc limit 3000) r
    group by r.rombongan, r.jenis
    order by max(r.pada) desc
    limit least(greatest(p_batas, 1), 100)
  ) x join public.bidang b on b.id = x.bidang_id
$$;

create or replace function public.terapkan_sinkron(p_kartu jsonb, p_ids text[]) returns jsonb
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
  insert into public.riwayat (bidang_id, jenis, dari, ke, oleh_nama, rombongan, tahun)
  select b.id, 'sinkron', b.tahap, privat.tahap_acuan(m.tahap, b.rencana_tahun), 'Spreadsheet', v_rombongan, b.rencana_tahun
  from pg_temp.masuk m join public.bidang b on b.id = m.id
  where privat.tahap_acuan(b.tahap_sumber, b.rencana_tahun) <> privat.tahap_acuan(m.tahap, b.rencana_tahun)
    and b.tahap <> privat.tahap_acuan(m.tahap, b.rencana_tahun);

  update public.bidang b set
    kib_id = m.kib_id, peruntukan = m.peruntukan, jenis = m.jenis, luas = m.luas, kelurahan = m.kelurahan, kecamatan = m.kecamatan,
    rincian = m.rincian, nomor_berkas = m.nomor_berkas, no_sertipikat = m.no_sertipikat, rinci = m.rinci, sidik = m.sidik,
    tahap = case when b.tahap_sumber <> m.tahap then privat.tahap_acuan(m.tahap, b.rencana_tahun) else b.tahap end,
    digeser = case when b.tahap_sumber <> m.tahap then false else b.digeser end,
    tahap_sumber = m.tahap, aktif = true, hilang = false
  from pg_temp.masuk m where b.id = m.id;
  get diagnostics v_ubah = row_count;

  insert into public.bidang (id, kib_id, peruntukan, jenis, luas, kelurahan, kecamatan, tahap, tahap_sumber, rincian, nomor_berkas, no_sertipikat, rinci, sidik)
  select m.id, m.kib_id, m.peruntukan, m.jenis, m.luas, m.kelurahan, m.kecamatan, m.tahap, m.tahap, m.rincian, m.nomor_berkas, m.no_sertipikat, m.rinci, m.sidik
  from pg_temp.masuk m where not exists (select 1 from public.bidang b where b.id = m.id);
  get diagnostics v_baru = row_count;

  -- sudah tidak ada di spreadsheet: disembunyikan, kecuali yang sudah digeser atau masuk rencana
  update public.bidang b set hilang = true, aktif = (b.digeser or b.rencana_tahun is not null)
  where not b.hilang and not exists (select 1 from unnest(p_ids) u (id) where u.id = b.id);
  get diagnostics v_hilang = row_count;

  return jsonb_build_object('baru', v_baru, 'berubah', v_ubah, 'pindah', v_pindah, 'hilang', v_hilang);
end $$;

-- merapikan kartu yang sudah terlanjur digeser dengan aturan lama
update public.bidang set rencana_tahun = null where rencana_tahun is not null and tahap <> 'rencana' and tahap = tahap_sumber;
update public.bidang set digeser = (tahap <> privat.tahap_acuan(tahap_sumber, rencana_tahun))
where digeser <> (tahap <> privat.tahap_acuan(tahap_sumber, rencana_tahun));
