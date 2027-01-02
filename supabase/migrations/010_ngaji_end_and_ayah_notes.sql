-- 010_ngaji_end_and_ayah_notes.sql
-- 1) Catatan tajwid/tahsin warna merah/hijau langsung di atas ayat (terbuka umum untuk semua santri sesi tsb).
-- 2) RPC aman agar Admin maupun Ustadz tunjukan bisa mengakhiri sesi mengaji.

create table if not exists public.ngaji_ayah_annotations (
  id uuid primary key default gen_random_uuid(),
  session_id text not null references public.sessions(id) on delete cascade,
  room_code text not null,
  page_number integer not null check (page_number between 1 and 604),
  surah_number integer not null check (surah_number between 1 and 114),
  ayah_number integer not null check (ayah_number between 1 and 286),
  surah_name text not null default '',
  color text not null check (color in ('red', 'green')),
  tags text[] not null default '{}',
  note text not null default '' check (char_length(note) <= 400),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, surah_number, ayah_number)
);

create index if not exists idx_ngaji_ayah_annotations_session_page
  on public.ngaji_ayah_annotations (session_id, page_number, surah_number, ayah_number);

alter table public.ngaji_ayah_annotations enable row level security;

revoke all on table public.ngaji_ayah_annotations from public, anon;
grant select on table public.ngaji_ayah_annotations to authenticated;

drop policy if exists ngaji_ayah_annotations_select_policy on public.ngaji_ayah_annotations;
create policy ngaji_ayah_annotations_select_policy
  on public.ngaji_ayah_annotations
  for select
  to authenticated
  using (
    public.is_ngaji_moderator(session_id)
    or exists (
      select 1
      from public.tickets t
      where t.session_id = ngaji_ayah_annotations.session_id
        and t.user_id = auth.uid()
        and t.status = 'approved'
    )
  );

create or replace function public.ngaji_upsert_ayah_annotation(
  p_session_id text,
  p_page_number integer,
  p_surah_number integer,
  p_ayah_number integer,
  p_surah_name text default '',
  p_color text default 'red',
  p_tags text[] default '{}',
  p_note text default ''
)
returns public.ngaji_ayah_annotations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room_code text;
  v_clean_note text;
  v_clean_tags text[];
  v_row public.ngaji_ayah_annotations;
begin
  if not public.is_ngaji_moderator(p_session_id) then
    raise exception 'Hanya Admin atau Ustadz yang ditunjuk yang dapat memberi catatan ayat.';
  end if;

  select s.room_code
    into v_room_code
  from public.sessions s
  where s.id = p_session_id
    and s.game_id = 'ngaji';

  if v_room_code is null then
    raise exception 'Sesi mengaji tidak ditemukan.';
  end if;

  if p_color not in ('red', 'green') then
    raise exception 'Warna catatan harus red atau green.';
  end if;

  if p_page_number not between 1 and 604
     or p_surah_number not between 1 and 114
     or p_ayah_number not between 1 and 286 then
    raise exception 'Nomor halaman/surah/ayat tidak valid.';
  end if;

  v_clean_note := trim(coalesce(p_note, ''));
  v_clean_tags := coalesce(p_tags, '{}');
  if char_length(v_clean_note) > 400 then
    raise exception 'Catatan maksimal 400 karakter.';
  end if;
  if v_clean_note = '' and coalesce(array_length(v_clean_tags, 1), 0) = 0 then
    raise exception 'Pilih minimal 1 tag atau tulis catatan singkat.';
  end if;

  insert into public.ngaji_ayah_annotations (
    session_id,
    room_code,
    page_number,
    surah_number,
    ayah_number,
    surah_name,
    color,
    tags,
    note,
    created_by,
    updated_at
  )
  values (
    p_session_id,
    v_room_code,
    p_page_number,
    p_surah_number,
    p_ayah_number,
    left(trim(coalesce(p_surah_name, '')), 80),
    p_color,
    v_clean_tags,
    v_clean_note,
    auth.uid(),
    now()
  )
  on conflict (session_id, surah_number, ayah_number) do update
  set
    page_number = excluded.page_number,
    surah_name = excluded.surah_name,
    color = excluded.color,
    tags = excluded.tags,
    note = excluded.note,
    created_by = auth.uid(),
    updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.ngaji_upsert_ayah_annotation(
  text, integer, integer, integer, text, text, text[], text
) from public, anon;
grant execute on function public.ngaji_upsert_ayah_annotation(
  text, integer, integer, integer, text, text, text[], text
) to authenticated;

create or replace function public.ngaji_delete_ayah_annotation(p_annotation_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session_id text;
begin
  select a.session_id
    into v_session_id
  from public.ngaji_ayah_annotations a
  where a.id = p_annotation_id;

  if v_session_id is null then
    return false;
  end if;

  if not public.is_ngaji_moderator(v_session_id) then
    raise exception 'Hanya Admin atau Ustadz yang ditunjuk yang dapat menghapus catatan ayat.';
  end if;

  delete from public.ngaji_ayah_annotations where id = p_annotation_id;
  return true;
end;
$$;

revoke all on function public.ngaji_delete_ayah_annotation(uuid) from public, anon;
grant execute on function public.ngaji_delete_ayah_annotation(uuid) to authenticated;

-- RPC aman agar Admin maupun Ustadz tunjukan bisa mengakhiri sesi mengaji
create or replace function public.ngaji_moderator_end_session(
  p_session_id text,
  p_current_page integer default null,
  p_bookmark text default null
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
    raise exception 'Hanya Admin atau Ustadz yang ditunjuk yang dapat mengakhiri sesi.';
  end if;

  update public.sessions s
  set
    status = 'finished',
    ngaji_current_ticket_code = null,
    ngaji_turn_started_at = null,
    ngaji_timer_status = 'finished',
    ngaji_timer_started_at = null,
    ngaji_timer_remaining_sec = 0,
    ngaji_current_page = case
      when p_current_page between 1 and 604 then p_current_page
      else s.ngaji_current_page
    end,
    ngaji_bookmark = case
      when p_bookmark is not null and trim(p_bookmark) <> '' then left(trim(p_bookmark), 120)
      else s.ngaji_bookmark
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

revoke all on function public.ngaji_moderator_end_session(text, integer, text) from public, anon;
grant execute on function public.ngaji_moderator_end_session(text, integer, text) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'ngaji_ayah_annotations'
     ) then
    alter publication supabase_realtime add table public.ngaji_ayah_annotations;
  end if;
end $$;