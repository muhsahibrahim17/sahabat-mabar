-- ============================================================================
-- Sahabat Mabar - Formasi 7 vs 7 (1-3-2-1), Slot Posisi (0..6) & Okupansi Publik
-- Jalankan SETELAH 001, 002, dan 003
-- ============================================================================

-- 1. Tambah kolom preferred_slot (0=GK, 1=LB, 2=CB, 3=RB, 4=LM, 5=RM, 6=ST)
alter table public.tickets
  add column if not exists preferred_slot integer;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.tickets'::regclass
      and conname = 'tickets_preferred_slot_check'
  ) then
    alter table public.tickets
      add constraint tickets_preferred_slot_check
      check (preferred_slot is null or preferred_slot between 0 and 6);
  end if;
end
$$;

-- 2. Backfill slot untuk tiket lama yang belum memiliki preferred_slot
--    Kiper diprioritaskan ke slot 0 (tengah gawang), sisanya mengisi 1..6.
--    Kelebihan > 7 tiket per tim dibiarkan NULL agar migrasi tidak gagal.
with ranked as (
  select
    ticket_code,
    row_number() over (
      partition by session_id, preferred_team
      order by
        case when status = 'approved' then 0 else 1 end,
        case when preferred_role = 'kiper' then 0 else 1 end,
        created_at asc,
        ticket_code asc
    ) - 1 as rn
  from public.tickets
  where preferred_slot is null
    and status in ('approved', 'pending_acc')
)
update public.tickets t
set
  preferred_slot = r.rn,
  preferred_role = case when r.rn = 0 then 'kiper' else 'inti' end
from ranked r
where t.ticket_code = r.ticket_code
  and r.rn between 0 and 6;

-- 3. Cegah dua tiket approved menempati slot formasi yang sama di satu tim
create unique index if not exists idx_tickets_unique_approved_slot
  on public.tickets (session_id, preferred_team, preferred_slot)
  where status = 'approved' and preferred_slot is not null;

-- 4. Sinkronisasi slot <-> role otomatis tanpa membocorkan select RLS
create or replace function public.sync_ticket_slot_and_role()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.preferred_slot is not null then
    new.preferred_role := case when new.preferred_slot = 0 then 'kiper' else 'inti' end;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_00_sync_ticket_slot_and_role on public.tickets;
create trigger trg_00_sync_ticket_slot_and_role
  before insert or update of preferred_slot on public.tickets
  for each row execute function public.sync_ticket_slot_and_role();

-- 5. Perbarui guard_ticket_update() agar preferred_slot ikut dikunci pasca sisa 04:00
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

  return new;
end;
$$;

-- 6. Tambahkan preferred_slot di akhir view publik public_approved_lineup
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
    preferred_slot
  from public.tickets
  where status = 'approved';

grant select on public.public_approved_lineup to anon, authenticated;

-- 7. RPC publik ringan: okupansi slot formasi (tiket pending_acc tanpa nama/WA)
create or replace function public.get_session_slot_occupancy(p_session_id text)
returns table (
  preferred_team text,
  preferred_slot integer,
  preferred_role text,
  occupancy_status text,
  player_label text,
  jersey_number integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    t.preferred_team,
    t.preferred_slot,
    t.preferred_role,
    t.status as occupancy_status,
    case
      when t.status = 'approved' then left(split_part(t.player_name, ' ', 1), 16)
      else 'Dipesan'
    end as player_label,
    case
      when t.status = 'approved' then t.jersey_number
      else null
    end as jersey_number
  from public.tickets t
  where t.session_id = p_session_id
    and t.preferred_slot is not null
    and t.status in ('approved', 'pending_acc')
  order by
    t.preferred_team asc,
    t.preferred_slot asc,
    case when t.status = 'approved' then 0 else 1 end asc;
$$;

grant execute on function public.get_session_slot_occupancy(text) to anon, authenticated;