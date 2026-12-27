-- A caption per platform: { linkedin: "...", tiktok: "..." }. A platform with no entry uses the main caption.
alter table social_posts add column if not exists platform_captions jsonb not null default '{}'::jsonb;
