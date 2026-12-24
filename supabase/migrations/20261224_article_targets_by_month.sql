-- Article targets are now stored per month: {"2026-12": {"on_page": 8, ...}}.
-- Existing flat targets were all set in December 2026.
update public.social_projects
set article_targets = jsonb_build_object('2026-12', article_targets)
where article_targets <> '{}'::jsonb
  and article_targets ?| array['on_page', 'linkedin', 'gmb', 'pr'];
