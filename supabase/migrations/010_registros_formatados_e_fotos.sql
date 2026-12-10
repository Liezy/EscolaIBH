begin;

alter table public.lesson_records add column content_format jsonb
  check (content_format is null or (
    jsonb_typeof(content_format) = 'object'
    and content_format->>'type' = 'doc'
    and pg_column_size(content_format) <= 65536
  ));
grant insert (content_format), update (content_format) on public.lesson_records to authenticated;

create function ibh_private.clear_stale_record_format() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.content is distinct from old.content and new.content_format is not distinct from old.content_format then
    new.content_format := null;
  end if;
  return new;
end $$;
create trigger clear_stale_record_format before update of content on public.lesson_records
for each row execute function ibh_private.clear_stale_record_format();

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('lesson-photos','lesson-photos',false,500000,array['image/jpeg']);

create function ibh_private.lesson_photo_access(p_name text,p_write boolean) returns boolean
language sql stable set search_path='' as $$
  select (select ibh_private.member_role()) is not null and exists (
    select 1 from public.lesson_records r
    where r.id::text=split_part(p_name,'/',1)
      and p_name in (r.id::text||'/1.jpg',r.id::text||'/2.jpg',r.id::text||'/3.jpg')
      and (not p_write or (select ibh_private.member_role())='admin'
        or r.teacher_id=(select ibh_private.current_teacher()))
  )
$$;
revoke all on function ibh_private.lesson_photo_access(text,boolean) from public,anon,authenticated;
grant execute on function ibh_private.lesson_photo_access(text,boolean) to authenticated;

create policy lesson_photos_read on storage.objects for select to authenticated
  using (bucket_id='lesson-photos' and ibh_private.lesson_photo_access(name,false));
create policy lesson_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id='lesson-photos' and ibh_private.lesson_photo_access(name,true));
create policy lesson_photos_delete on storage.objects for delete to authenticated
  using (bucket_id='lesson-photos' and ibh_private.lesson_photo_access(name,true));

create function ibh_private.protect_record_photos() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists (select 1 from storage.objects where bucket_id='lesson-photos'
      and name in (old.id::text||'/1.jpg',old.id::text||'/2.jpg',old.id::text||'/3.jpg')) then
    raise exception 'Remova as fotos antes de excluir o registro.' using errcode='P1010';
  end if;
  return old;
end $$;
revoke all on function ibh_private.protect_record_photos() from public,anon,authenticated;
create trigger protect_record_photos before delete on public.lesson_records
for each row execute function ibh_private.protect_record_photos();

commit;
