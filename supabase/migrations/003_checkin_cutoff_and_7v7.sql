-- ============================================================================
-- Sahabat Mabar - Formalisasi GRANT Tabel, Format 7 vs 7 & Tutup Check-In 04:00
-- Jalankan SETELAH 001_initial_schema.sql dan 002_rls_and_realtime_fixes.sql
-- ============================================================================

-- 1. Pastikan GRANT level tabel & fungsi terpasang (sejalan dengan kebijakan RLS)
grant usage on schema public to anon, authenticated;

grant select, update on table public.profiles to authenticated;
revoke all on table public.profiles from anon;

do $$
begin
  if to_regprocedure('public.is_admin()') is not null then
    execute 'grant execute on function public.is_admin() to anon, authenticated';
  end if;

  if to_regclass('public.sessions') is not null then
    execute 'grant select on table public.sessions to anon, authenticated';
    execute 'grant insert, update, delete on table public.sessions to authenticated';
  end if;

  if to_regclass('public.tickets') is not null then
    execute 'grant select, insert, update, delete on table public.tickets to authenticated';
  end if;

  if to_regclass('public.lobby_chat_messages') is not null then
    execute 'grant select on table public.lobby_chat_messages to anon, authenticated';
    execute 'grant insert, update, delete on table public.lobby_chat_messages to authenticated';
  end if;

  if to_regclass('public.public_approved_lineup') is not null then
    execute 'grant select on table public.public_approved_lineup to anon, authenticated';
  end if;
end
$$;

-- 2. Standarisasi format 7 vs 7 (maks 14 slot, tanpa peran 'cadangan')
update public.tickets
set preferred_role = 'inti'
where preferred_role = 'cadangan';

update public.sessions
set max_slots = 14
where max_slots > 14;

alter table public.sessions
  alter column max_slots set default 14;

-- Hapus CHECK constraint tunggal lama secara dinamis agar aman dijalankan ulang
do $$
declare
  r record;
begin
  for r in
    select c.conname
    from pg_constraint c
    join pg_attribute a
      on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.conrelid = 'public.tickets'::regclass
      and c.contype = 'c'
      and array_length(c.conkey, 1) = 1
      and a.attname = 'preferred_role'
  loop
    execute format('alter table public.tickets drop constraint %I', r.conname);
  end loop;

  for r in
    select c.conname
    from pg_constraint c
    join pg_attribute a
      on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.conrelid = 'public.sessions'::regclass
      and c.contype = 'c'
      and array_length(c.conkey, 1) = 1
      and a.attname = 'max_slots'
  loop
    execute format('alter table public.sessions drop constraint %I', r.conname);
  end loop;
end
$$;

alter table public.tickets
  add constraint tickets_preferred_role_check
  check (preferred_role in ('inti', 'kiper'));

alter table public.sessions
  add constraint sessions_max_slots_check
  check (max_slots between 2 and 14);

-- 3. Perbarui guard_ticket_update() dengan batas tutup Check-In otomatis 04:00 (Opsi A)
--    Sengaja TANPA security definer agar pengecekan current_user tetap berlaku.
create or replace function public.guard_ticket_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_session_status text;
  v_kickoff_at timestamptz;
  v_checkin_closed boolean := false;
begin
  if not public.is_admin()
     and coalesce((select auth.jwt() ->> 'role'), '') <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin') then

    if new.ticket_code is distinct from old.ticket_code
       or new.session_id is distinct from old.session_id
       or new.room_code is distinct from old.room_code
       or new.user_id is distinct from old.user_id
       or new.base_price is distinct from old.base_price
       or new.unique_code is distinct from old.unique_code
       or new.total_amount is distinct from old.total_amount
       or new.status is distinct from old.status then
      raise exception 'Forbidden: perubahan tiket ini hanya untuk admin';
    end if;

    select s.status, s.kickoff_at
      into v_session_status, v_kickoff_at
    from public.sessions s
    where s.id = old.session_id;

    v_checkin_closed := (
      v_session_status in ('playing', 'finished')
      or (
        v_session_status = 'checkin_10m'
        and v_kickoff_at is not null
        and now() >= (v_kickoff_at - interval '4 minutes')
      )
    );

    -- Kunci perubahan identitas & posisi setelah Check-In ditutup (sisa <= 04:00)
    if v_checkin_closed and (
      new.preferred_team is distinct from old.preferred_team
      or new.preferred_role is distinct from old.preferred_role
      or new.jersey_number is distinct from old.jersey_number
      or new.player_name is distinct from old.player_name
    ) then
      raise exception 'Skuad sudah dikunci: Check-In ditutup pada sisa 04:00 sebelum kick-off';
    end if;

    -- Pemilik hanya boleh check-in jika tiket approved, belum pernah check-in, dan batas belum lewat
    if new.checked_in_at is distinct from old.checked_in_at then
      if old.status <> 'approved' or old.checked_in_at is not null or new.checked_in_at is null then
        raise exception 'Forbidden: check-in tidak diizinkan untuk status tiket ini';
      end if;

      if v_checkin_closed then
        raise exception 'Check-In sudah ditutup otomatis (sisa <= 04:00). Slot kamu diisi Bot AI';
      end if;

      -- Paksa waktu server agar tidak bisa dimanipulasi jam perangkat
      new.checked_in_at := now();
    end if;
  end if;

  return new;
end;
$$;