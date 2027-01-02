-- 007_ngaji_halaqah.sql
-- Fitur Halaqah Mengaji 3D: jadwal terpisah dari olahraga, gender peserta (satir sutra),
-- target bacaan, bookmark ayat, serta antrean giliran baca + auto-mic.

-- 1. Kolom khusus Mengaji pada public.sessions
alter table public.sessions
  add column if not exists ngaji_session_type text,
  add column if not exists ngaji_target text,
  add column if not exists ngaji_ustadz_name text,
  add column if not exists ngaji_bookmark text,
  add column if not exists ngaji_current_ticket_code text,
  add column if not exists ngaji_turn_started_at timestamptz,
  add column if not exists ngaji_round integer not null default 1;

alter table public.sessions
  drop constraint if exists sessions_ngaji_session_type_check;
alter table public.sessions
  add constraint sessions_ngaji_session_type_check
  check (
    ngaji_session_type is null
    or ngaji_session_type in ('tadarus', 'tahsin', 'setoran', 'kajian')
  );

-- Izinkan hingga 40 jamaah khusus Mengaji; olahraga tetap 2-14
do $$
declare
  r record;
begin
  for r in
    select c.conname
    from pg_constraint c
    join pg_attribute a
      on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.conrelid = 'public.sessions'::regclass
      and c.contype = 'c'
      and a.attname = 'max_slots'
  loop
    execute format('alter table public.sessions drop constraint %I', r.conname);
  end loop;
end
$$;

alter table public.sessions
  add constraint sessions_max_slots_check
  check (
    (game_id = 'ngaji' and max_slots between 2 and 40)
    or (game_id <> 'ngaji' and max_slots between 2 and 14)
  );

-- 2. Kolom khusus Mengaji pada public.tickets
alter table public.tickets
  add column if not exists participant_gender text not null default 'L',
  add column if not exists ngaji_turn_order integer,
  add column if not exists ngaji_turn_done boolean not null default false;

alter table public.tickets
  drop constraint if exists tickets_participant_gender_check;
alter table public.tickets
  add constraint tickets_participant_gender_check
  check (participant_gender in ('L', 'P'));

alter table public.tickets
  drop constraint if exists tickets_ngaji_turn_order_check;
alter table public.tickets
  add constraint tickets_ngaji_turn_order_check
  check (ngaji_turn_order is null or ngaji_turn_order >= 1);

create index if not exists idx_tickets_ngaji_queue
  on public.tickets (session_id, ngaji_turn_order, created_at)
  where status = 'approved';

-- 3. Trigger insert tiket adaptif (Mengaji bebas cutoff 04:00 & limit 6 slot)
create or replace function public.prepare_ticket_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_game_id text;
  v_room_code text;
  v_base_price integer;
  v_status text;
  v_kickoff_at timestamptz;
begin
  select game_id, room_code, base_price, status, kickoff_at
  into v_game_id, v_room_code, v_base_price, v_status, v_kickoff_at
  from public.sessions
  where id = new.session_id;

  if not found then
    raise exception 'Sesi tidak ditemukan: %', new.session_id;
  end if;

  if new.participant_gender not in ('L', 'P') then
    new.participant_gender := 'L';
  end if;

  if v_game_id = 'ngaji' then
    new.preferred_slot := null;
    new.preferred_role := 'inti';
    new.preferred_team := case when new.participant_gender = 'P' then 'B' else 'A' end;
  end if;

  if not public.is_admin()
     and coalesce((select auth.jwt() ->> 'role'), '') <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin') then
    if v_status = 'unscheduled' then
      raise exception 'Pendaftaran belum dibuka untuk sesi ini.';
    end if;

    if v_game_id = 'ngaji' then
      if v_status = 'finished' then
        raise exception 'Sesi mengaji ini sudah selesai.';
      end if;
      new.ngaji_turn_order := null;
      new.ngaji_turn_done := false;
    else
      if v_status in ('playing', 'finished') then
        raise exception 'Pendaftaran sudah ditutup karena pertandingan sedang berlangsung atau sudah selesai.';
      end if;
      if v_status = 'checkin_10m' and v_kickoff_at is not null and v_kickoff_at <= now() + interval '4 minutes' then
        raise exception 'Batas pendaftaran & Check-In sudah ditutup otomatis (sisa waktu <= 04:00).';
      end if;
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

-- 4. Guard update tiket adaptif (urutan giliran baca hanya untuk admin)
create or replace function public.guard_ticket_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_game_id text;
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
       or new.status is distinct from old.status
       or new.ngaji_turn_order is distinct from old.ngaji_turn_order
       or new.ngaji_turn_done is distinct from old.ngaji_turn_done then
      raise exception 'Forbidden: perubahan tiket ini hanya untuk admin';
    end if;

    select s.game_id, s.status, s.kickoff_at
      into v_game_id, v_session_status, v_kickoff_at
    from public.sessions s
    where s.id = old.session_id;

    if v_game_id = 'ngaji' then
      new.preferred_slot := null;
      new.preferred_role := 'inti';
      new.preferred_team := case when new.participant_gender = 'P' then 'B' else 'A' end;

      if v_session_status in ('unscheduled', 'finished') and (
        new.participant_gender is distinct from old.participant_gender
        or new.player_name is distinct from old.player_name
      ) then
        raise exception 'Sesi mengaji sudah ditutup atau belum dibuka.';
      end if;

      if new.checked_in_at is distinct from old.checked_in_at then
        if old.status <> 'approved' or old.checked_in_at is not null or new.checked_in_at is null then
          raise exception 'Forbidden: check-in tidak diizinkan untuk status tiket ini';
        end if;
        if v_session_status in ('unscheduled', 'finished') then
          raise exception 'Check-In mengaji tidak tersedia karena sesi belum dibuka atau sudah selesai.';
        end if;
        new.checked_in_at := now();
      end if;
    else
      v_checkin_closed := (
        v_session_status in ('playing', 'finished')
        or (
          v_session_status = 'checkin_10m'
          and v_kickoff_at is not null
          and now() >= (v_kickoff_at - interval '4 minutes')
        )
      );

      if v_checkin_closed and (
        new.preferred_team is distinct from old.preferred_team
        or new.preferred_role is distinct from old.preferred_role
        or new.preferred_slot is distinct from old.preferred_slot
        or new.jersey_number is distinct from old.jersey_number
        or new.player_name is distinct from old.player_name
      ) then
        raise exception 'Skuad sudah dikunci: Check-In ditutup pada sisa 04:00 sebelum kick-off';
      end if;

      if new.checked_in_at is distinct from old.checked_in_at then
        if old.status <> 'approved' or old.checked_in_at is not null or new.checked_in_at is null then
          raise exception 'Forbidden: check-in tidak diizinkan untuk status tiket ini';
        end if;
        if v_checkin_closed then
          raise exception 'Check-In sudah ditutup otomatis (sisa <= 04:00). Slot kamu diisi Bot AI';
        end if;
        new.checked_in_at := now();
      end if;
    end if;
  end if;

  return new;
end;
$$;

-- 5. Pesan sistem check-in adaptif (olahraga vs mengaji)
create or replace function public.log_ticket_checkin_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game_id text;
  v_msg text;
begin
  if old.checked_in_at is null and new.checked_in_at is not null then
    select game_id into v_game_id from public.sessions where id = new.session_id;
    if v_game_id = 'ngaji' then
      v_msg := left(
        new.player_name || ' (' || case when new.participant_gender = 'P' then 'Akhwat' else 'Ikhwan' end || ') sudah hadir di surau!',
        400
      );
    else
      v_msg := left(
        new.player_name || ' (#' || new.jersey_number || ') sudah Check-In & siap bermain!',
        400
      );
    end if;

    insert into public.lobby_chat_messages (
      room_code, user_id, sender_name, sender_role, ticket_code, text
    )
    values (
      new.room_code,
      new.user_id,
      'Sistem',
      'system',
      new.ticket_code,
      v_msg
    );
  end if;
  return new;
end;
$$;

-- 6. Trigger notifikasi realtime saat gender/urutan baca berubah
drop trigger if exists trg_04_notify_lineup_changed on public.tickets;
create trigger trg_04_notify_lineup_changed
  after update of player_name, jersey_number, preferred_team, preferred_role, checked_in_at, participant_gender, ngaji_turn_order, ngaji_turn_done
  on public.tickets
  for each row execute function public.notify_session_lineup_changed();

-- 7. Tambah kolom baru di AKHIR view public_approved_lineup
create or replace view public.public_approved_lineup
  with (security_invoker = false)
as
  select
    ticket_code,
    session_id,
    room_code,
    player_name,
    jersey_number,
    preferred_team,
    preferred_role,
    status,
    created_at,
    checked_in_at,
    preferred_slot,
    participant_gender,
    ngaji_turn_order,
    ngaji_turn_done
  from public.tickets
  where status = 'approved';

grant select on public.public_approved_lineup to anon, authenticated;

-- 8. Seed sesi Mengaji terpisah (updated_at lampau agar store lama tetap baca olahraga)
insert into public.sessions (
  id, game_id, title, room_code, scheduled_label, kickoff_at,
  base_price, max_slots, paid_slots, team_a_name, team_b_name,
  status, score_a, score_b, referee_note,
  ngaji_session_type, ngaji_target, ngaji_ustadz_name, ngaji_bookmark,
  updated_at
)
select
  'ngaji-session-01',
  'ngaji',
  'Halaqah Mengaji Bersama',
  'NGJ01',
  'Jadwal Mengaji Belum Dibuka',
  null,
  0,
  24,
  0,
  'Ikhwan',
  'Akhwat',
  'unscheduled',
  0,
  0,
  'Siapkan mushaf & pastikan suasana tenang. Mic menyala otomatis sesuai giliran.',
  'tadarus',
  'QS. Al-Mulk: 1–30',
  'Ustadz',
  '',
  '2020-01-01T00:00:00Z'::timestamptz
where not exists (
  select 1 from public.sessions where id = 'ngaji-session-01' or game_id = 'ngaji'
)
and not exists (
  select 1 from public.sessions where room_code = 'NGJ01'
);