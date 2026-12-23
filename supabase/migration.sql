create type public.app_role as enum (
  'super_administrator','administrator','executive','regional_manager','engineer','technical_officer',
  'field_technician','customer_service','customer'
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  email text not null unique,
  staff_id text unique,
  role public.app_role not null default 'customer',
  active boolean not null default true,
  temp_password boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create table public.incidents (
  id text primary key,
  customer_id uuid not null references public.profiles(id),
  category text not null,
  location text not null,
  latitude double precision,
  longitude double precision,
  details text not null,
  contact text not null,
  status text not null default 'Open',
  priority text not null default 'Medium',
  assigned_team text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.incidents enable row level security;

create table public.incident_attachments (
  id uuid primary key default gen_random_uuid(),
  incident_id text not null references public.incidents(id) on delete cascade,
  storage_path text not null,
  file_name text not null,
  created_at timestamptz not null default now()
);

alter table public.incident_attachments enable row level security;

create table public.work_orders (
  id text primary key,
  incident_id text references public.incidents(id),
  title text not null,
  description text not null,
  assigned_to uuid references public.profiles(id),
  status text not null default 'Open',
  priority text not null default 'Medium',
  due_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.work_orders enable row level security;

create table public.field_inspections (
  id uuid primary key default gen_random_uuid(),
  work_order_id text not null references public.work_orders(id) on delete cascade,
  technician_id uuid not null references public.profiles(id),
  findings text,
  repair_notes text,
  status text not null,
  captured_at timestamptz not null default now()
);

alter table public.field_inspections enable row level security;

create table public.published_updates (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('announcement','maintenance')),
  title text not null,
  message text not null,
  service_area text not null default '',
  starts_at timestamptz,
  ends_at timestamptz,
  published_at timestamptz not null default now(),
  published_by uuid not null references public.profiles(id),
  active boolean not null default true
);

alter table public.published_updates enable row level security;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  incident_id text references public.incidents(id),
  title text not null,
  message text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.notifications enable row level security;

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id),
  action text not null,
  entity_type text not null,
  entity_id text,
  created_at timestamptz not null default now()
);

alter table public.audit_logs enable row level security;

create or replace function public.is_staff()
returns boolean language sql stable security definer as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role <> 'customer' and active
  );
$$;

create or replace function public.has_staff_role(roles public.app_role[])
returns boolean language sql stable security definer as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and active and role = any(roles)
  );
$$;

create policy "profiles_read_own" on public.profiles
for select using (id = auth.uid() or public.is_staff());

create policy "profiles_update_own" on public.profiles
for update using (id = auth.uid()) with check (id = auth.uid());

create policy "customers_read_own_incidents" on public.incidents
for select using (customer_id = auth.uid());

create policy "customers_create_incidents" on public.incidents
for insert with check (customer_id = auth.uid());

create policy "staff_read_incidents" on public.incidents
for select using (
  public.has_staff_role(array[
    'super_administrator','administrator','executive','regional_manager',
    'engineer','technical_officer','customer_service'
  ]::public.app_role[])
  or (
    public.has_staff_role(array['field_technician']::public.app_role[])
    and exists (
      select 1 from public.work_orders w
      where w.incident_id = incidents.id and w.assigned_to = auth.uid()
    )
  )
);

create policy "staff_update_incidents" on public.incidents
for update using (
  public.has_staff_role(array[
    'super_administrator','administrator','regional_manager',
    'engineer','technical_officer','customer_service','field_technician'
  ]::public.app_role[])
) with check (
  public.has_staff_role(array[
    'super_administrator','administrator','regional_manager',
    'engineer','technical_officer','customer_service'
  ]::public.app_role[])
  or (
    public.has_staff_role(array['field_technician']::public.app_role[])
    and exists (
      select 1 from public.work_orders w
      where w.incident_id = incidents.id and w.assigned_to = auth.uid()
    )
  )
);

create policy "staff_assign_incidents" on public.incidents
for update using (
  public.has_staff_role(array[
    'super_administrator','administrator','regional_manager','engineer','technical_officer'
  ]::public.app_role[])
) with check (
  public.has_staff_role(array[
    'super_administrator','administrator','regional_manager','engineer','technical_officer'
  ]::public.app_role[])
);

create policy "customer_attachment_owner" on public.incident_attachments
for all using (
  exists (select 1 from public.incidents i where i.id = incident_id and i.customer_id = auth.uid())
) with check (
  exists (select 1 from public.incidents i where i.id = incident_id and i.customer_id = auth.uid())
);

create policy "staff_manage_attachments" on public.incident_attachments
for all using (
  public.has_staff_role(array[
    'super_administrator','administrator','regional_manager','engineer','technical_officer','customer_service'
  ]::public.app_role[])
  or (
    public.has_staff_role(array['field_technician']::public.app_role[])
    and exists (
      select 1 from public.incidents i
      join public.work_orders w on w.incident_id=i.id
      where i.id=incident_attachments.incident_id and w.assigned_to=auth.uid()
    )
  )
) with check (
  public.has_staff_role(array[
    'super_administrator','administrator','regional_manager','engineer','technical_officer','customer_service'
  ]::public.app_role[])
  or (
    public.has_staff_role(array['field_technician']::public.app_role[])
    and exists (
      select 1 from public.incidents i
      join public.work_orders w on w.incident_id=i.id
      where i.id=incident_attachments.incident_id and w.assigned_to=auth.uid()
    )
  )
);

create policy "staff_read_work_orders" on public.work_orders
for select using (
  public.has_staff_role(array[
    'super_administrator','administrator','executive','regional_manager',
    'engineer','technical_officer'
  ]::public.app_role[])
  or (public.has_staff_role(array['field_technician']::public.app_role[]) and assigned_to = auth.uid())
);

create policy "staff_create_work_orders" on public.work_orders
for insert with check (
  public.has_staff_role(array[
    'super_administrator','administrator','regional_manager','engineer','technical_officer'
  ]::public.app_role[])
);

create policy "staff_update_work_orders" on public.work_orders
for update using (
  public.has_staff_role(array[
    'super_administrator','administrator','regional_manager','engineer','technical_officer'
  ]::public.app_role[])
  or (public.has_staff_role(array['field_technician']::public.app_role[]) and assigned_to = auth.uid())
) with check (
  public.has_staff_role(array[
    'super_administrator','administrator','regional_manager','engineer','technical_officer'
  ]::public.app_role[])
  or (public.has_staff_role(array['field_technician']::public.app_role[]) and assigned_to = auth.uid())
);

create policy "technician_manage_assigned_inspections" on public.field_inspections
for all using (
  technician_id = auth.uid()
  or public.has_staff_role(array[
    'super_administrator','administrator','regional_manager','engineer','technical_officer'
  ]::public.app_role[])
)
with check (
  technician_id = auth.uid()
  or public.has_staff_role(array[
    'super_administrator','administrator','regional_manager','engineer','technical_officer'
  ]::public.app_role[])
);

create policy "notifications_owner" on public.notifications
for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "public_read_published_updates" on public.published_updates
for select using (
  active
  and (starts_at is null or starts_at <= now())
  and (ends_at is null or ends_at >= now())
);

create policy "administrators_manage_published_updates" on public.published_updates
for all using (
  public.has_staff_role(array[
    'super_administrator','administrator'
  ]::public.app_role[])
) with check (
  public.has_staff_role(array[
    'super_administrator','administrator'
  ]::public.app_role[])
);

create policy "audit_staff_read" on public.audit_logs
for select using (public.is_staff());
