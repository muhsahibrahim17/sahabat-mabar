-- ============================================================================
-- Sahabat Mabar - Skema Awal Supabase Auth + Postgres + RLS + Realtime
-- Disesuaikan 100% dengan src/types/mabar.ts (aman dijalankan ulang / idempotent)
-- Jalankan di: Supabase Dashboard -> SQL Editor -> New query -> Run
-- (JANGAN dijalankan di terminal PowerShell)
-- ============================================================================

-- 1. Profil pengguna & role (sumber kebenaran otorisasi admin)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  role text not null default 'player' check (role in ('player', 'admin')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  );
$$;

grant execute on function public.is_admin() to anon, authenticated;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, role)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''), 'player')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- SECURITY INVOKER agar current_user mencerminkan pemanggil asli (bukan owner postgres)
create or replace function public.guard_profile_role()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.role is distinct from old.role
     and coalesce((select auth.jwt() ->> 'role'), '') <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin')
     and not public.is_admin() then
    raise exception 'Forbidden: tidak boleh mengubah role sendiri';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_profile_role on public.profiles;
create trigger trg_guard_profile_role
  before update on public.profiles
  for each row execute function public.guard_profile_role();

drop policy if exists "profiles_select_self_or_admin" on public.profiles;
create policy "profiles_select_self_or_admin"
  on public.profiles for select
  to authenticated
  using (id = (select auth.uid()) or public.is_admin());

drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- 2. Sesi / Room Mabar (selaras dengan MabarSession)
create table if not exists public.sessions (
  id text primary key default gen_random_uuid()::text,
  game_id text not null check (
    game_id in (
      'sepak-bola', 'mini-soccer', 'futsal', 'bulutangkis', 'voli',
      'pickleball', 'tenis-meja', 'ngaji', 'monopoli', 'petanque'
    )
  ),
  title text not null,
  room_code text not null unique,
  scheduled_label text not null default '',
  kickoff_at timestamptz,
  base_price integer not null default 0 check (base_price >= 0),
  max_slots integer not null default 14 check (max_slots between 2 and 60),
  paid_slots integer not null default 0 check (paid_slots >= 0),
  team_a_name text not null default 'Tim A',
  team_b_name text not null default 'Tim B',
  status text not null default 'unscheduled' check (
    status in ('unscheduled', 'open_registration', 'checkin_10m', 'playing', 'finished')
  ),
  score_a integer check (score_a is null or score_a >= 0),
  score_b integer check (score_b is null or score_b >= 0),
  referee_note text,
  updated_at timestamptz not null default now()
);

alter table public.sessions enable row level security;

drop trigger if exists trg_sessions_updated_at on public.sessions;
create trigger trg_sessions_updated_at
  before update on public.sessions
  for each row execute function public.set_updated_at();

drop policy if exists "sessions_select_public" on public.sessions;
create policy "sessions_select_public"
  on public.sessions for select
  to anon, authenticated
  using (true);

drop policy if exists "sessions_admin_write" on public.sessions;
create policy "sessions_admin_write"
  on public.sessions for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 3. Tiket Pendaftaran (selaras dengan ParticipantTicket)
create table if not exists public.tickets (
  ticket_code text primary key,
  session_id text not null references public.sessions(id) on delete cascade,
  room_code text not null,
  user_id uuid references auth.users(id) on delete set null default auth.uid(),
  player_name text not null check (char_length(player_name) between 1 and 40),
  whatsapp text not null default '', -- PII: terlindungi RLS (tidak muncul di view publik)
  jersey_number integer not null check (jersey_number between 1 and 99),
  preferred_team text not null check (preferred_team in ('A', 'B')),
  preferred_role text not null default 'inti' check (preferred_role in ('inti', 'kiper', 'cadangan')),
  base_price integer not null default 0 check (base_price >= 0),
  unique_code integer not null default 0 check (unique_code between 0 and 999),
  total_amount integer not null default 0 check (total_amount >= 0),
  status text not null default 'pending_acc' check (status in ('pending_acc', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  checked_in_at timestamptz
);

create index if not exists idx_tickets_session_status on public.tickets (session_id, status);
create index if not exists idx_tickets_room_status on public.tickets (room_code, status);
create index if not exists idx_tickets_user_id on public.tickets (user_id);

alter table public.tickets enable row level security;

-- Kunci harga & status tiket baru langsung dari tabel sessions (anti manipulasi client)
create or replace function public.prepare_ticket_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_room_code text;
  v_base_price integer;
begin
  select room_code, base_price
  into v_room_code, v_base_price
  from public.sessions
  where id = new.session_id;

  if not found then
    raise exception 'Sesi mabar tidak ditemukan: %', new.session_id;
  end if;

  if not public.is_admin()
     and coalesce((select auth.jwt() ->> 'role'), '') <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin') then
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

drop trigger if exists trg_01_prepare_ticket_insert on public.tickets;
create trigger trg_01_prepare_ticket_insert
  before insert on public.tickets
  for each row execute function public.prepare_ticket_insert();

-- Cegah peserta meng-approve tiket sendiri atau mengubah nominal/kepemilikan
create or replace function public.guard_ticket_update()
returns trigger
language plpgsql
set search_path = ''
as $$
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

    -- Pemilik hanya boleh check-in jika tiket sudah approved dan belum pernah check-in
    if new.checked_in_at is distinct from old.checked_in_at then
      if old.status <> 'approved' or old.checked_in_at is not null or new.checked_in_at is null then
        raise exception 'Forbidden: check-in tidak diizinkan untuk status tiket ini';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_01_guard_ticket_update on public.tickets;
create trigger trg_01_guard_ticket_update
  before update on public.tickets
  for each row execute function public.guard_ticket_update();

drop trigger if exists trg_02_tickets_updated_at on public.tickets;
create trigger trg_02_tickets_updated_at
  before update on public.tickets
  for each row execute function public.set_updated_at();

-- Sinkronisasi otomatis sessions.paid_slots dari jumlah tiket 'approved'
create or replace function public.sync_session_paid_slots()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.session_id is distinct from new.session_id then
    update public.sessions
    set paid_slots = (
      select count(*)::integer
      from public.tickets
      where session_id = old.session_id and status = 'approved'
    )
    where id = old.session_id;
  end if;

  update public.sessions
  set paid_slots = (
    select count(*)::integer
    from public.tickets
    where session_id = coalesce(new.session_id, old.session_id) and status = 'approved'
  )
  where id = coalesce(new.session_id, old.session_id);

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_03_sync_paid_slots on public.tickets;
create trigger trg_03_sync_paid_slots
  after insert or update of status, session_id or delete on public.tickets
  for each row execute function public.sync_session_paid_slots();

drop policy if exists "tickets_select_own_or_admin" on public.tickets;
create policy "tickets_select_own_or_admin"
  on public.tickets for select
  to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

drop policy if exists "tickets_insert_own_pending" on public.tickets;
create policy "tickets_insert_own_pending"
  on public.tickets for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending_acc'
    and checked_in_at is null
  );

drop policy if exists "tickets_update_own_or_admin" on public.tickets;
create policy "tickets_update_own_or_admin"
  on public.tickets for update
  to authenticated
  using (user_id = (select auth.uid()) or public.is_admin())
  with check (user_id = (select auth.uid()) or public.is_admin());

drop policy if exists "tickets_delete_admin" on public.tickets;
create policy "tickets_delete_admin"
  on public.tickets for delete
  to authenticated
  using (public.is_admin());

-- View publik aman untuk Arena 3D & LobbySquadList (tanpa WhatsApp / nominal / user_id)
drop view if exists public.public_approved_lineup;
create view public.public_approved_lineup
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
    checked_in_at
  from public.tickets
  where status = 'approved';

grant select on public.public_approved_lineup to anon, authenticated;

-- 4. Chat Lobby (selaras dengan LobbyChatMessage)
create table if not exists public.lobby_chat_messages (
  id uuid primary key default gen_random_uuid(),
  room_code text not null references public.sessions(room_code) on delete cascade on update cascade,
  user_id uuid references auth.users(id) on delete set null default auth.uid(),
  sender_name text not null check (char_length(sender_name) between 1 and 40),
  sender_role text not null default 'player' check (sender_role in ('player', 'admin', 'system')),
  ticket_code text references public.tickets(ticket_code) on delete set null,
  text text not null check (char_length(text) between 1 and 400),
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_room_created on public.lobby_chat_messages (room_code, created_at desc);

alter table public.lobby_chat_messages enable row level security;

drop policy if exists "chat_select_public" on public.lobby_chat_messages;
create policy "chat_select_public"
  on public.lobby_chat_messages for select
  to anon, authenticated
  using (true);

drop policy if exists "chat_insert_player_or_admin" on public.lobby_chat_messages;
create policy "chat_insert_player_or_admin"
  on public.lobby_chat_messages for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and (
      public.is_admin()
      or (
        sender_role = 'player'
        and (
          ticket_code is null
          or exists (
            select 1
            from public.tickets t
            where t.ticket_code = lobby_chat_messages.ticket_code
              and t.user_id = (select auth.uid())
          )
        )
      )
    )
  );

drop policy if exists "chat_delete_own_or_admin" on public.lobby_chat_messages;
create policy "chat_delete_own_or_admin"
  on public.lobby_chat_messages for delete
  to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

-- 5. Publikasi Realtime (idempotent; Supabase Realtime tetap mematuhi RLS)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'sessions'
  ) then
    alter publication supabase_realtime add table public.sessions;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tickets'
  ) then
    alter publication supabase_realtime add table public.tickets;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'lobby_chat_messages'
  ) then
    alter publication supabase_realtime add table public.lobby_chat_messages;
  end if;
end;
$$;

-- ============================================================================
-- Opsional: angkat user admin pertama setelah membuat akun di Auth -> Users
-- update public.profiles set role = 'admin' where id = '<UUID_USER_ADMIN>';
-- ============================================================================
