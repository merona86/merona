-- Supabase > SQL Editor 에 통째로 붙여넣고 Run 하세요 (한 번만).
create table if not exists public.docs (
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  name       text not null,
  data       jsonb not null,
  writer     text,
  updated_at timestamptz not null default now(),
  primary key (user_id, name)
);
alter table public.docs enable row level security;
-- 본인 기록만 읽고 쓸 수 있게
drop policy if exists "own docs" on public.docs;
create policy "own docs" on public.docs for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
-- 폰·PC 실시간 연동
alter publication supabase_realtime add table public.docs;
