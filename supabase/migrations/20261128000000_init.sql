-- Lunes — esquema inicial (demo de un solo negocio, RLS permisivo)

create extension if not exists "pgcrypto";

create table if not exists businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Mi negocio',
  tone text,
  description text,
  phone text,
  created_at timestamptz not null default now()
);

create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  name text not null,
  price numeric not null default 0,
  description text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  name text not null,
  phone text,
  email text,
  last_purchase text,
  last_purchase_at timestamptz,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists drops (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  week_of date not null default current_date,
  title text,
  offer_text text,
  price numeric,
  product_ids uuid[] default '{}',
  status text not null default 'draft', -- draft | lanzado
  insight text,
  created_at timestamptz not null default now()
);

create table if not exists drop_targets (
  id uuid primary key default gen_random_uuid(),
  drop_id uuid not null references drops(id) on delete cascade,
  customer_id uuid not null references customers(id) on delete cascade,
  message text,
  sms_status text default 'pendiente',   -- pendiente | enviado | error
  call_status text default 'pendiente',  -- pendiente | llamando | terminada | error
  conversation_id text,
  outcome text,                          -- vendido | llamar_despues | no_interesa | sin_respuesta
  created_at timestamptz not null default now()
);

create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  customer_id uuid references customers(id) on delete set null,
  drop_id uuid references drops(id) on delete set null,
  items jsonb not null default '[]',
  total numeric not null default 0,
  status text not null default 'pendiente', -- pendiente | pagado
  payment_link text,
  delivery text,
  notes text,
  channel text default 'llamada',
  created_at timestamptz not null default now()
);

-- RLS permisivo para el demo
do $$
declare t text;
begin
  foreach t in array array['businesses','products','customers','drops','drop_targets','orders'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists demo_all on %I', t);
    execute format('create policy demo_all on %I for all using (true) with check (true)', t);
  end loop;
end $$;

-- Realtime para el dashboard
alter publication supabase_realtime add table orders;
alter publication supabase_realtime add table drop_targets;
