create extension if not exists pgcrypto;

create table if not exists public.farm_admins (
    email text primary key
);

create table if not exists public.fryer_listings (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    description text not null default '',
    price_ugx integer check (price_ugx is null or price_ugx >= 0),
    image_path text not null,
    created_at timestamptz not null default now()
);

create table if not exists public.gallery_media (
    id uuid primary key default gen_random_uuid(),
    title text not null,
    media_type text not null check (media_type in ('image', 'video')),
    storage_path text,
    video_url text,
    show_on_home boolean not null default false,
    created_at timestamptz not null default now(),
    constraint gallery_media_source_check check (
        (media_type = 'image' and storage_path is not null and video_url is null)
        or (media_type = 'video' and storage_path is null and video_url is not null)
    )
);

alter table public.farm_admins enable row level security;
alter table public.fryer_listings enable row level security;
alter table public.gallery_media enable row level security;

grant select on public.farm_admins to authenticated;
grant select on public.fryer_listings, public.gallery_media to anon, authenticated;
grant insert, update, delete on public.fryer_listings, public.gallery_media to authenticated;
revoke insert, update, delete on public.farm_admins from anon, authenticated;

drop policy if exists "Admins can read their own email" on public.farm_admins;
create policy "Admins can read their own email"
    on public.farm_admins for select to authenticated
    using (lower(email) = lower((select auth.jwt() ->> 'email')));

drop policy if exists "Public can read fryer listings" on public.fryer_listings;
create policy "Public can read fryer listings"
    on public.fryer_listings for select to anon, authenticated
    using (true);

drop policy if exists "Admins can manage fryer listings" on public.fryer_listings;
create policy "Admins can manage fryer listings"
    on public.fryer_listings for all to authenticated
    using (exists (
        select 1 from public.farm_admins
        where lower(email) = lower((select auth.jwt() ->> 'email'))
    ))
    with check (exists (
        select 1 from public.farm_admins
        where lower(email) = lower((select auth.jwt() ->> 'email'))
    ));

drop policy if exists "Public can read gallery media" on public.gallery_media;
create policy "Public can read gallery media"
    on public.gallery_media for select to anon, authenticated
    using (true);

drop policy if exists "Admins can manage gallery media" on public.gallery_media;
create policy "Admins can manage gallery media"
    on public.gallery_media for all to authenticated
    using (exists (
        select 1 from public.farm_admins
        where lower(email) = lower((select auth.jwt() ->> 'email'))
    ))
    with check (exists (
        select 1 from public.farm_admins
        where lower(email) = lower((select auth.jwt() ->> 'email'))
    ));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'farm-media',
    'farm-media',
    true,
    8388608,
    array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can view farm media" on storage.objects;
create policy "Public can view farm media"
    on storage.objects for select to anon, authenticated
    using (bucket_id = 'farm-media');

drop policy if exists "Admins can upload farm media" on storage.objects;
create policy "Admins can upload farm media"
    on storage.objects for insert to authenticated
    with check (
        bucket_id = 'farm-media'
        and exists (
            select 1 from public.farm_admins
            where lower(email) = lower((select auth.jwt() ->> 'email'))
        )
    );

drop policy if exists "Admins can update farm media" on storage.objects;
create policy "Admins can update farm media"
    on storage.objects for update to authenticated
    using (
        bucket_id = 'farm-media'
        and exists (
            select 1 from public.farm_admins
            where lower(email) = lower((select auth.jwt() ->> 'email'))
        )
    )
    with check (
        bucket_id = 'farm-media'
        and exists (
            select 1 from public.farm_admins
            where lower(email) = lower((select auth.jwt() ->> 'email'))
        )
    );

drop policy if exists "Admins can delete farm media" on storage.objects;
create policy "Admins can delete farm media"
    on storage.objects for delete to authenticated
    using (
        bucket_id = 'farm-media'
        and exists (
            select 1 from public.farm_admins
            where lower(email) = lower((select auth.jwt() ->> 'email'))
        )
    );