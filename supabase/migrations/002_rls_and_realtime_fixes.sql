-- ============================================================================
-- Sahabat Mabar - Perbaikan RLS, Sinkronisasi Realtime & Seed Awal (Idempotent)
-- Jalankan SETELAH 001_initial_schema.sql di:
-- Supabase Dashboard -> SQL Editor -> New query -> Run
-- ============================================================================

-- 1. Admin boleh INSERT tiket langsung (termasuk status 'approved' untuk sesi GRATIS / simulasi)
drop policy if exists "tickets_insert_admin" on public.tickets;
create policy "tickets_insert_admin"
  on public.tickets for insert
  to authenticated
  with check (public.is_admin());

-- 2. Sentuh sessions.updated_at saat lineup approved berubah (tim/posisi/nomor/check-in)
--    agar klien non-admin yang mendengar Realtime public.sessions ikut memuat ulang public_approved_lineup
create or replace function public.notify_session_lineup_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'approved' or old.status = 'approved' then
    update public.sessions
    set updated_at = now()
    where id = new.session_id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_04_notify_lineup_changed on public.tickets;
create trigger trg_04_notify_lineup_changed
  after update of player_name, jersey_number, preferred_team, preferred_role, checked_in_at
  on public.tickets
  for each row execute function public.notify_session_lineup_changed();

-- 3. Sinkronkan tickets.room_code ketika admin mengganti room_code sesi
create or replace function public.sync_tickets_room_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.room_code is distinct from old.room_code then
    update public.tickets
    set room_code = new.room_code
    where session_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sessions_sync_ticket_room on public.sessions;
create trigger trg_sessions_sync_ticket_room
  after update of room_code on public.sessions
  for each row execute function public.sync_tickets_room_code();

-- 4. Catat pesan sistem Check-In dari trigger DB (aman RLS: pemain tidak bisa spoofing sender_role='system')
create or replace function public.log_ticket_checkin_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.checked_in_at is null and new.checked_in_at is not null then
    insert into public.lobby_chat_messages (
      room_code, user_id, sender_name, sender_role, ticket_code, text
    )
    values (
      new.room_code,
      new.user_id,
      'Sistem',
      'system',
      new.ticket_code,
      left(new.player_name || ' (#' || new.jersey_number || ') sudah Check-In & siap bermain!', 400)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_05_log_ticket_checkin on public.tickets;
create trigger trg_05_log_ticket_checkin
  after update of checked_in_at on public.tickets
  for each row execute function public.log_ticket_checkin_message();

-- 5. Seed 1 sesi awal hanya jika tabel public.sessions masih kosong
insert into public.sessions (
  id, game_id, title, room_code, scheduled_label, kickoff_at,
  base_price, max_slots, paid_slots, team_a_name, team_b_name,
  status, score_a, score_b, referee_note
)
select
  'demo-session-01',
  'sepak-bola',
  'Sepak Bola Kampung',
  'KMP47',
  'Jadwal Pembukaan — Daftar Sekarang',
  now() + interval '2 hours',
  10000,
  24,
  0,
  'Garuda RT 01',
  'Elang RT 02',
  'open_registration',
  0,
  0,
  'Wajib fair play & hadir 10 menit sebelum kick-off.'
where not exists (select 1 from public.sessions);