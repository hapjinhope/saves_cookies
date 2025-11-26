-- Simplified table: cookies (jsonb) and blocked flag.
create extension if not exists "uuid-ossp";

create table if not exists public.avito_cookies (
  id uuid primary key default uuid_generate_v4(),
  name text not null default 'catalog',
  cookies jsonb not null,          -- array from Playwright/Puppeteer context.cookies()
  blocked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Keep updated_at in sync.
create or replace function public.touch_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists avito_cookies_touch on public.avito_cookies;
create trigger avito_cookies_touch
before update on public.avito_cookies
for each row execute procedure public.touch_updated_at();

create index if not exists avito_cookies_name_idx on public.avito_cookies (name);

-- RLS: allow service role full access.
alter table public.avito_cookies enable row level security;

drop policy if exists avito_cookies_service_policy on public.avito_cookies;
create policy avito_cookies_service_policy
  on public.avito_cookies
  for all
  using (true)
  with check (true);
