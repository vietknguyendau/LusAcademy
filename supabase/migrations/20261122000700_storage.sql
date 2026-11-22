-- =============================================================================
-- LU's Academy · 0700 Private media storage
-- One private bucket. Object path: {organization_id}/{asset_id}/{filename}
-- Playback uses short-lived signed URLs created with the *viewer's* session,
-- so these policies decide who can watch what.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'media', 'media', false,
  2147483648,  -- 2 GB per file; transcode raw phone video to 720p before upload
  array['video/mp4', 'video/quicktime', 'video/webm',
        'image/jpeg', 'image/png', 'image/webp',
        'text/vtt', 'application/pdf']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "media: read if allowed to view the asset"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'media'
    and private.can_view_media(private.asset_id_from_path(name))
  );

create policy "media: owners upload into their org folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'media'
    and private.is_owner(private.org_id_from_path(name))
  );

create policy "media: owners replace files in their org folder"
  on storage.objects for update to authenticated
  using (bucket_id = 'media' and private.is_owner(private.org_id_from_path(name)))
  with check (bucket_id = 'media' and private.is_owner(private.org_id_from_path(name)));

create policy "media: owners delete files in their org folder"
  on storage.objects for delete to authenticated
  using (bucket_id = 'media' and private.is_owner(private.org_id_from_path(name)));
