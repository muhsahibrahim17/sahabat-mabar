-- 008_ngaji_mushaf_ustadz.sql
-- Kolom Mushaf live (hal. 1-604), mode per halaman, timer oleh Ustadz, dan Ustadz tunjukan (moderator halaqah).

alter table public.sessions
  add column if not exists ngaji_ustadz_ticket_code text,
  add column if not exists ngaji_current_page integer not null default 1,
  add column if not exists ngaji_turn_mode text not null default 'per_halaman',
  add column if not exists ngaji_auto_advance_page boolean not null default true,
  add column if not exists ngaji_duration_minutes integer,
  add column if not exists ngaji_timer_status text not null default 'idle',
  add column if not exists ngaji_timer_started_at timestamptz,
  add column if not exists ngaji_timer_remaining_sec integer;

alter table public.sessions
  drop constraint if exists sessions_ngaji_current_page_check;
alter table public.sessions
  add constraint sessions_ngaji_current_page_check
  check (ngaji_current_page between 1 and 604);

alter table public.sessions
  drop constraint if exists sessions_ngaji_turn_mode_check;
alter table public.sessions
  add constraint sessions_ngaji_turn_mode_check
  check (ngaji_turn_mode in ('per_halaman', 'per_ayat', 'per_juz', 'bebas'));

alter table public.sessions
  drop constraint if exists sessions_ngaji_duration_minutes_check;
alter table public.sessions
  add constraint sessions_ngaji_duration_minutes_check
  check (ngaji_duration_minutes is null or (ngaji_duration_minutes between 5 and 360));

alter table public.sessions
  drop constraint if exists sessions_ngaji_timer_status_check;
alter table public.sessions
  add constraint sessions_ngaji_timer_status_check
  check (ngaji_timer_status in ('idle', 'running', 'paused', 'finished'));

alter table public.sessions
  drop constraint if exists sessions_ngaji_timer_remaining_sec_check;
alter table public.sessions
  add constraint sessions_ngaji_timer_remaining_sec_check
  check (ngaji_timer_remaining_sec is null or ngaji_timer_remaining_sec >= 0);

-- Helper: true jika caller adalah Admin atau jamaah yang ditunjuk Admin sebagai Ustadz sesi mengaji
create or replace function public.is_ngaji_moderator(p_session_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
    )
    or exists (
      select 1
      from public.sessions s
      join public.tickets t
        on t.session_id = s.id
       and t.ticket_code = s.ngaji_ustadz_ticket_code
      where s.id = p_session_id
        and s.game_id = 'ngaji'
        and s.ngaji_ustadz_ticket_code is not null
        and t.user_id = auth.uid()
        and t.status = 'approved'
    );
$$;

revoke all on function public.is_ngaji_moderator(text) from public, anon;
grant execute on function public.is_ngaji_moderator(text) to authenticated;

-- RPC aman agar Admin maupun Ustadz tunjukan bisa mengatur giliran, halaman Mushaf, bookmark, dan timer sesi
create or replace function public.ngaji_moderator_update_session(
  p_session_id text,
  p_set_current_ticket boolean default false,
  p_current_ticket_code text default null,
  p_round integer default null,
  p_current_page integer default null,
  p_set_bookmark boolean default false,
  p_bookmark text default null,
  p_turn_mode text default null,
  p_auto_advance_page boolean default null,
  p_set_duration boolean default false,
  p_duration_minutes integer default null,
  p_timer_status text default null,
  p_set_timer_started_at boolean default false,
  p_timer_started_at timestamptz default null,
  p_set_timer_remaining boolean default false,
  p_timer_remaining_sec integer default null
)
returns public.sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.sessions;
begin
  if not public.is_ngaji_moderator(p_session_id) then
    raise exception 'Hanya Admin atau Ustadz yang ditunjuk yang dapat mengontrol sesi mengaji.';
  end if;

  if p_set_current_ticket and p_current_ticket_code is not null then
    if not exists (
      select 1
      from public.tickets t
      where t.session_id = p_session_id
        and t.ticket_code = p_current_ticket_code
        and t.status = 'approved'
    ) then
      raise exception 'Tiket pembaca tidak ditemukan atau belum disetujui.';
    end if;
  end if;

  update public.sessions s
  set
    ngaji_current_ticket_code = case
      when p_set_current_ticket then p_current_ticket_code
      else s.ngaji_current_ticket_code
    end,
    ngaji_turn_started_at = case
      when p_set_current_ticket then case when p_current_ticket_code is null then null else now() end
      else s.ngaji_turn_started_at
    end,
    ngaji_round = coalesce(greatest(1, p_round), s.ngaji_round),
    ngaji_current_page = coalesce(least(604, greatest(1, p_current_page)), s.ngaji_current_page),
    ngaji_bookmark = case when p_set_bookmark then p_bookmark else s.ngaji_bookmark end,
    ngaji_turn_mode = case
      when p_turn_mode in ('per_halaman', 'per_ayat', 'per_juz', 'bebas') then p_turn_mode
      else s.ngaji_turn_mode
    end,
    ngaji_auto_advance_page = coalesce(p_auto_advance_page, s.ngaji_auto_advance_page),
    ngaji_duration_minutes = case
      when p_set_duration then case
        when p_duration_minutes is null then null
        else least(360, greatest(5, p_duration_minutes))
      end
      else s.ngaji_duration_minutes
    end,
    ngaji_timer_status = case
      when p_timer_status in ('idle', 'running', 'paused', 'finished') then p_timer_status
      else s.ngaji_timer_status
    end,
    ngaji_timer_started_at = case
      when p_set_timer_started_at then p_timer_started_at
      else s.ngaji_timer_started_at
    end,
    ngaji_timer_remaining_sec = case
      when p_set_timer_remaining then case
        when p_timer_remaining_sec is null then null
        else greatest(0, p_timer_remaining_sec)
      end
      else s.ngaji_timer_remaining_sec
    end,
    updated_at = now()
  where s.id = p_session_id
    and s.game_id = 'ngaji'
  returning * into v_row;

  if not found then
    raise exception 'Sesi mengaji tidak ditemukan.';
  end if;

  return v_row;
end;
$$;

revoke all on function public.ngaji_moderator_update_session(
  text, boolean, text, integer, integer, boolean, text, text, boolean, boolean, integer, text, boolean, timestamptz, boolean, integer
) from public, anon;
grant execute on function public.ngaji_moderator_update_session(
  text, boolean, text, integer, integer, boolean, text, text, boolean, boolean, integer, text, boolean, timestamptz, boolean, integer
) to authenticated;

-- RPC khusus Admin untuk menunjuk atau mencabut Ustadz (jamaah yang bisa koreksi & kontrol surau)
create or replace function public.ngaji_admin_set_ustadz(
  p_session_id text,
  p_ticket_code text default null
)
returns public.sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.sessions;
begin
  if not exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'admin'
  ) then
    raise exception 'Hanya Admin yang dapat menunjuk Ustadz.';
  end if;

  if p_ticket_code is not null then
    if not exists (
      select 1
      from public.tickets t
      where t.session_id = p_session_id
        and t.ticket_code = p_ticket_code
        and t.status = 'approved'
        and t.user_id is not null
    ) then
      raise exception 'Pilih jamaah asli (bukan simulasi) yang sudah di-ACC.';
    end if;
  end if;

  update public.sessions s
  set
    ngaji_ustadz_ticket_code = p_ticket_code,
    updated_at = now()
  where s.id = p_session_id
    and s.game_id = 'ngaji'
  returning * into v_row;

  if not found then
    raise exception 'Sesi mengaji tidak ditemukan.';
  end if;

  return v_row;
end;
$$;

revoke all on function public.ngaji_admin_set_ustadz(text, text) from public, anon;
grant execute on function public.ngaji_admin_set_ustadz(text, text) to authenticated;