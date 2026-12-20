-- Super Admin role: same access as Admin. Leave policies that check for admin also accept super_admin.
alter policy "Admins can update leaves" on public.leaves using (exists (select 1 from public.users where users.id = auth.uid() and users.role = any (array['admin','super_admin','hr'])));
alter policy "Admins can view all leaves" on public.leaves using (exists (select 1 from public.users where users.id = auth.uid() and users.role = any (array['admin','super_admin','hr'])));
