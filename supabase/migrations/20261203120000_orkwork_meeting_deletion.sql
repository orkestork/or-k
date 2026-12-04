grant delete on public.work_meetings to authenticated;

create policy "administrators delete meetings" on public.work_meetings for delete to authenticated
  using (public.work_is_admin() and public.work_can_see_project(project_id));
