-- =============================================================================
-- Video test: adds ONE of LU's existing videos as a lesson, so you can test
-- playback, resume and auto-completion on a phone before the course builder
-- (Phase 5) exists.
--
-- STEP 1 · Get your organization id:
--     select id from public.organizations where slug = 'lus';
--
-- STEP 2 · Supabase → Storage → bucket "media":
--     create folder  <organization id>
--     inside it, create folder  7f1c2a4e-5b6d-4e8f-9a0b-1c2d3e4f5a6b
--     upload the video into that folder (MP4, H.264, 720p recommended)
--
-- STEP 3 · Edit the two values marked ✏️ below, then run this script.
--
-- To remove the test course later:
--     update public.courses set archived_at = now()
--     where id = (select course_id from public.course_versions
--                 where title->>'en' = 'Video test (remove after testing)');
-- =============================================================================
do $$
declare
  v_file     text    := 'my-video.mp4';   -- ✏️ exact file name you uploaded
  v_seconds  numeric := 420;              -- ✏️ video length in seconds (7 min = 420)
  v_asset    uuid    := '7f1c2a4e-5b6d-4e8f-9a0b-1c2d3e4f5a6b';
  v_org      uuid    := (select id from public.organizations where slug = 'lus');
  v_owner    uuid    := (select user_id from public.memberships
                         where organization_id = v_org and role = 'owner' and status = 'active'
                         order by created_at limit 1);
  v_path     text;
  v_course   uuid;
  v_version  uuid;
  v_module   uuid;
begin
  v_path := v_org::text || '/' || v_asset::text || '/' || v_file;
  if not exists (select 1 from storage.objects where bucket_id = 'media' and name = v_path) then
    raise exception 'No file at media/%. Check STEP 2 and the file name.', v_path;
  end if;

  insert into public.media_assets (id, organization_id, kind, storage_path, mime_type, duration_seconds, uploaded_by)
  values (v_asset, v_org, 'video', v_path, 'video/mp4', v_seconds, v_owner);

  insert into public.courses (organization_id, category, is_required, created_by)
  values (v_org, 'test', false, v_owner)
  returning id into v_course;

  insert into public.course_versions (organization_id, course_id, version, title, description, estimated_minutes, created_by)
  values (v_org, v_course, 1,
    '{"en":"Video test (remove after testing)"}',
    '{"en":"Checks video playback, resume and completion."}',
    greatest(1, ceil(v_seconds / 60))::int, v_owner)
  returning id into v_version;

  insert into public.modules (organization_id, course_version_id, position, title)
  values (v_org, v_version, 0, '{"en":"Test"}')
  returning id into v_module;

  insert into public.lessons (organization_id, course_version_id, module_id, position, kind, title, media_asset_id)
  values (v_org, v_version, v_module, 0, 'video', '{"en":"Test video"}', v_asset);

  update public.course_versions
     set status = 'published', approved_by = v_owner, published_by = v_owner, published_at = now()
   where id = v_version;

  raise notice 'Video test course created: %', v_course;
end $$;
