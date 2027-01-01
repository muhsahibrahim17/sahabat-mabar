-- Migrasi 005: Kunci pendaftaran saat <= 04:00 / Live / Selesai,
--              simpan rekap pencetak gol, dan konfigurasi Space Iklan Admin.

alter table public.sessions
  add column if not exists goal_scorers jsonb not null default '[]'::jsonb,
  add column if not exists ad_banner_main text,
  add column if not exists ad_banner_sub text,
  add column if not exists ad_banner_logo_url text;

-- Blokir insert tiket baru untuk non-admin jika pendaftaran sudah tutup (<= 04:00) atau laga Live/Selesai
create or replace function public.prepare_ticket_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_room_code text;
  v_base_price integer;
  v_status text;
  v_kickoff_at timestamptz;
begin
  select room_code, base_price, status, kickoff_at
  into v_room_code, v_base_price, v_status, v_kickoff_at
  from public.sessions
  where id = new.session_id;

  if not found then
    raise exception 'Sesi mabar tidak ditemukan: %', new.session_id;
  end if;

  if not public.is_admin()
     and coalesce((select auth.jwt() ->> 'role'), '') <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin') then
    if v_status = 'unscheduled' then
      raise exception 'Pendaftaran belum dibuka untuk sesi ini.';
    end if;
    if v_status in ('playing', 'finished') then
      raise exception 'Pendaftaran sudah ditutup karena pertandingan sedang berlangsung atau sudah selesai.';
    end if;
    if v_status = 'checkin_10m' and v_kickoff_at is not null and v_kickoff_at <= now() + interval '4 minutes' then
      raise exception 'Batas pendaftaran & Check-In sudah ditutup otomatis (sisa waktu <= 04:00).';
    end if;

    new.user_id := (select auth.uid());
    new.room_code := v_room_code;
    new.base_price := v_base_price;
    if v_base_price > 0 then
      if new.unique_code < 1 or new.unique_code > 999 then
        new.unique_code := (100 + floor(random() * 899))::integer;
      end if;
      new.total_amount := v_base_price + new.unique_code;
    else
      new.unique_code := 0;
      new.total_amount := 0;
    end if;
    new.status := 'pending_acc';
    new.checked_in_at := null;
  end if;

  return new;
end;
$$;