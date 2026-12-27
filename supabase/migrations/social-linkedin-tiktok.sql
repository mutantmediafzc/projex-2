-- LinkedIn company pages and TikTok accounts join Facebook and Instagram as auto-publish connections.
alter table social_connections drop constraint if exists social_connections_provider_check;
alter table social_connections add constraint social_connections_provider_check check (provider in ('meta', 'linkedin', 'tiktok'));

-- The account a LinkedIn or TikTok connection publishes to (LinkedIn organisation id / TikTok open_id) and its label.
alter table social_connections add column if not exists account_id text;
alter table social_connections add column if not exists account_label text;
-- Refresh tokens: TikTok access tokens last a day and LinkedIn's two months, so both are renewed before publishing.
alter table social_connections add column if not exists refresh_token text;
alter table social_connections add column if not exists refresh_expires_at timestamptz;
