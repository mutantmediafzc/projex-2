-- Client Approval (Team Management): Mutant team members who may approve social posts and SEO & GEO
-- articles and press releases on the client's behalf. Copied from the project's team like the other roles.
alter table social_projects add column if not exists client_approver_ids uuid[];
