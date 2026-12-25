-- Penanda bidang yang masuk rencana pengajuan, supaya progresnya tetap terbaca setelah kartunya pindah ke Loket dan seterusnya
alter table public.bidang add column rencana_tahun smallint;
insert into public.pengaturan (kunci, nilai) values ('rencana', '{"tahun": 2027}'::jsonb);

create or replace function public.papan(p_sejak bigint default 0) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select case when (select privat.peran_saya()) is null then null else jsonb_build_object(
    'versi',   (select d.versi from public.denyut d where d.id = 1),
    'sinkron', (select g.nilai from public.pengaturan g where g.kunci = 'sinkron'),
    'target',  (select g.nilai from public.pengaturan g where g.kunci = 'target'),
    'rencana', (select g.nilai from public.pengaturan g where g.kunci = 'rencana'),
    'baris',   coalesce((
      select jsonb_agg(jsonb_build_array(
        b.id, b.kib_id, b.peruntukan, b.jenis, b.luas, b.kelurahan, b.kecamatan, b.tahap, b.rincian,
        b.nomor_berkas, b.digeser, b.tahap_sumber, b.aktif, extract(epoch from b.digeser_pada)::bigint,
        b.rencana_tahun, b.rinci ->> 'berkas_tahun'))
      from public.bidang b
      where b.versi > p_sejak and (p_sejak > 0 or b.aktif)), '[]'::jsonb)
  ) end
$$;

create or replace function public.pindah(p_ids text[], p_ke text) returns jsonb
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
  perform 1 from public.denyut where id = 1 for update;  -- satu penulis pada satu waktu, supaya nomor versi berurutan

  with lama as (
    select b.id, b.tahap from public.bidang b
    where b.id in (select unnest(p_ids)) and b.aktif and b.tahap <> p_ke
  ), ubah as (
    update public.bidang b
       set tahap = p_ke, digeser = (p_ke <> b.tahap_sumber), digeser_pada = now(), digeser_oleh = v_nama,
           rencana_tahun = case p_ke when 'rencana' then v_tahun when 'kib_a' then null else b.rencana_tahun end
      from lama where b.id = lama.id
    returning b.id, lama.tahap as dari
  )
  insert into public.riwayat (bidang_id, jenis, dari, ke, oleh, oleh_nama, rombongan)
  select u.id, 'geser', u.dari, p_ke, auth.uid(), v_nama, v_rombongan from ubah u;
  get diagnostics v_jumlah = row_count;

  return jsonb_build_object('jumlah', v_jumlah);
end $$;

-- dipakai fungsi server "akun" dan "sinkron"
create function public.buat_profil(p_id uuid, p_nama text, p_email text, p_peran text, p_status text) returns void
language sql security definer set search_path = '' as $$
  insert into public.profil (id, nama, email, peran, status, diputus_pada)
  values (p_id, p_nama, p_email, p_peran, p_status, case when p_status = 'aktif' then now() end)
$$;

create function public.jumlah_menunggu() returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.profil where status = 'menunggu'
$$;

create function public.profil_akun(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('nama', p.nama, 'email', p.email, 'peran', p.peran, 'status', p.status) from public.profil p where p.id = p_id
$$;

create function public.status_sinkron() returns jsonb
language sql stable security definer set search_path = '' as $$
  select g.nilai from public.pengaturan g where g.kunci = 'sinkron'
$$;

revoke execute on function public.buat_profil(uuid, text, text, text, text), public.jumlah_menunggu(), public.profil_akun(uuid), public.status_sinkron() from public, anon, authenticated;
grant execute on function public.buat_profil(uuid, text, text, text, text), public.jumlah_menunggu(), public.profil_akun(uuid), public.status_sinkron() to service_role;
