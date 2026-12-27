-- YouTube channels join Facebook, Instagram, LinkedIn and TikTok as auto-publish connections.
alter table social_connections drop constraint if exists social_connections_provider_check;
alter table social_connections add constraint social_connections_provider_check check (provider in ('meta', 'linkedin', 'tiktok', 'youtube'));
