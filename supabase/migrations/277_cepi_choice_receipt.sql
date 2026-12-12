begin;

create or replace function public.cepi_choice_submit(p_token text,p_class_id uuid,p_name text,p_tutor_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
  v_student_id uuid;
  v_link public.cepi_tutor_choice_links%rowtype;
  v_assignment_id uuid;
  v_assigned_at timestamptz;
  v_receipt jsonb;
begin
  v_student_id:=public.cepi_choice_student_id(p_token,p_class_id,p_name);
  if v_student_id is null then return jsonb_build_object('status','unavailable'); end if;
  select * into v_link from public.cepi_tutor_choice_links where token=p_token and active for share;
  if not found or not exists (
    select 1 from public.cepi_tutors t join public.school_members sm on sm.id=t.member_id
    where t.id=p_tutor_id and t.school_id=v_link.school_id and t.active and t.tutor_type='internal'
      and t.member_id=any(v_link.member_ids) and sm.status='active' and sm.school_id=v_link.school_id
  ) then return jsonb_build_object('status','unavailable'); end if;
  if exists(select 1 from public.cepi_tutor_students a where a.school_id=v_link.school_id and a.student_id=v_student_id and a.active) then
    return jsonb_build_object('status','already_chosen');
  end if;
  insert into public.cepi_tutor_students(school_id,tutor_id,student_id,assigned_by,choice_link_id)
  values(v_link.school_id,p_tutor_id,v_student_id,null,v_link.id)
  returning id,assigned_at into v_assignment_id,v_assigned_at;
  select jsonb_build_object(
    'id',v_assignment_id,'chosen_at',v_assigned_at,
    'school',sc.name,'student',s.full_name,'class',c.name,
    'tutor',t.display_name,
    'photo_path',coalesce(p.avatar_path,t.photo_path),
    'photo_bucket',case when p.avatar_path is not null then 'profile-photos' else 'cepi-tutor-photos' end
  ) into v_receipt
  from public.students s
  join public.classes c on c.id=s.class_id and c.school_id=s.school_id
  join public.schools sc on sc.id=s.school_id
  join public.cepi_tutors t on t.id=p_tutor_id and t.school_id=s.school_id
  left join public.school_members sm on sm.id=t.member_id
  left join public.profiles p on p.id=sm.user_id
  where s.id=v_student_id and s.school_id=v_link.school_id;
  return jsonb_build_object('status','chosen','receipt',v_receipt);
exception when unique_violation then
  return jsonb_build_object('status','already_chosen');
end;
$function$;

commit;
