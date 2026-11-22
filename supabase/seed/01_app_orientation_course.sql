-- =============================================================================
-- Starter course: "How LU's Academy works"
--
-- This course explains the APP (where courses are, how videos resume, who signs
-- off hands-on skills). It contains no LU's recipes, procedures or policies;
-- those come only from LU's management.
--
-- Run in the Supabase SQL Editor AFTER the first owner has accepted their invite.
-- Safe to run once; running it again creates a second copy.
-- ⚠️ The Vietnamese and Spanish text needs review by a native speaker at LU's.
-- =============================================================================
do $$
declare
  v_org     uuid := (select id from public.organizations where slug = 'lus');
  v_owner   uuid := (select user_id from public.memberships
                     where organization_id = v_org and role = 'owner' and status = 'active'
                     order by created_at limit 1);
  v_course  uuid;
  v_version uuid;
  v_module  uuid;
begin
  if v_org is null or v_owner is null then
    raise exception 'Create the organization and accept the owner invite first.';
  end if;

  insert into public.courses (organization_id, category, is_required, created_by)
  values (v_org, 'orientation', true, v_owner)
  returning id into v_course;

  insert into public.course_versions (organization_id, course_id, version, title, description, estimated_minutes, created_by)
  values (
    v_org, v_course, 1,
    '{"en":"How LU''s Academy works","vi":"Cách sử dụng LU''s Academy","es":"Cómo funciona LU''s Academy"}',
    '{"en":"A 3-minute tour of the training app.","vi":"Giới thiệu ứng dụng đào tạo trong 3 phút.","es":"Un recorrido de 3 minutos por la aplicación de capacitación."}',
    3, v_owner)
  returning id into v_version;

  insert into public.modules (organization_id, course_version_id, position, title)
  values (v_org, v_version, 0, '{"en":"Getting started","vi":"Bắt đầu","es":"Primeros pasos"}')
  returning id into v_module;

  insert into public.lessons (organization_id, course_version_id, module_id, position, kind, title, body, estimated_minutes)
  values
  (v_org, v_version, v_module, 0, 'text',
   '{"en":"Welcome","vi":"Chào mừng","es":"Bienvenida"}',
   jsonb_build_object(
     'en', E'## Welcome to LU''s Academy\n\nThis is where you''ll learn how we work at LU''s.\n\n- **Home** shows your progress and a big **Continue** button.\n- **Courses** lists everything assigned to you.\n- **Me** is where you change your language or sign out.\n\nTraining time is paid work time. Do it during your shift unless your manager says otherwise.',
     'vi', E'## Chào mừng đến với LU''s Academy\n\nĐây là nơi bạn học cách làm việc tại LU''s.\n\n- **Trang chủ** hiển thị tiến độ và nút **Tiếp tục**.\n- **Khóa học** liệt kê mọi khóa học được giao cho bạn.\n- **Tôi** là nơi đổi ngôn ngữ hoặc đăng xuất.\n\nThời gian đào tạo là thời gian làm việc có trả lương. Hãy học trong ca làm, trừ khi quản lý dặn khác.',
     'es', E'## Bienvenido a LU''s Academy\n\nAquí aprenderás cómo trabajamos en LU''s.\n\n- **Inicio** muestra tu progreso y un botón grande de **Continuar**.\n- **Cursos** muestra todo lo que te asignaron.\n- **Yo** es donde cambias tu idioma o cierras sesión.\n\nEl tiempo de capacitación es tiempo de trabajo pagado. Hazlo durante tu turno, a menos que tu gerente diga otra cosa.'
   ), 1),
  (v_org, v_version, v_module, 1, 'text',
   '{"en":"How lessons work","vi":"Cách học bài","es":"Cómo funcionan las lecciones"}',
   jsonb_build_object(
     'en', E'## Four kinds of lessons\n\n1. **Videos** remember where you stopped. A video counts as done after you''ve watched most of it. Skipping ahead doesn''t count.\n2. **Readings** like this one. Tap **Mark as complete** when you''re done.\n3. **Checklists**. Check every item, then finish.\n4. **Quizzes** check what you learned.\n\n## Hands-on skills\n\nWatching a video doesn''t mean you''ve mastered a skill. For hands-on skills, your manager watches you do it and signs off in person. Then the certification appears on your Home screen.',
     'vi', E'## Bốn loại bài học\n\n1. **Video** nhớ chỗ bạn dừng lại. Video được tính là xong khi bạn đã xem gần hết. Tua nhanh không được tính.\n2. **Bài đọc** như bài này. Nhấn **Đánh dấu hoàn thành** khi xong.\n3. **Danh sách kiểm tra**. Đánh dấu mọi mục rồi hoàn thành.\n4. **Bài kiểm tra** kiểm tra những gì bạn đã học.\n\n## Kỹ năng thực hành\n\nXem video không có nghĩa là bạn đã thành thạo kỹ năng. Với kỹ năng thực hành, quản lý sẽ xem bạn làm và xác nhận trực tiếp. Sau đó chứng nhận sẽ hiện trên Trang chủ.',
     'es', E'## Cuatro tipos de lecciones\n\n1. **Videos**: recuerdan dónde te quedaste. Un video cuenta como terminado cuando ves casi todo. Adelantarlo no cuenta.\n2. **Lecturas** como esta. Toca **Marcar como completada** al terminar.\n3. **Listas de verificación**. Marca cada punto y termina.\n4. **Cuestionarios**: revisan lo que aprendiste.\n\n## Habilidades prácticas\n\nVer un video no significa que dominas una habilidad. Para las habilidades prácticas, tu gerente te observa y lo aprueba en persona. Después, la certificación aparece en tu pantalla de Inicio.'
   ), 1);

  insert into public.lessons (organization_id, course_version_id, module_id, position, kind, title, checklist, estimated_minutes)
  values (v_org, v_version, v_module, 2, 'checklist',
   '{"en":"Try it","vi":"Thử ngay","es":"Pruébalo"}',
   '[
     {"label":{"en":"I found the Courses tab","vi":"Tôi đã tìm thấy mục Khóa học","es":"Encontré la pestaña Cursos"}},
     {"label":{"en":"I know videos pick up where I left off","vi":"Tôi biết video sẽ tiếp tục từ chỗ tôi dừng","es":"Sé que los videos continúan donde los dejé"}},
     {"label":{"en":"I know my manager signs off hands-on skills in person","vi":"Tôi biết quản lý sẽ xác nhận kỹ năng thực hành trực tiếp","es":"Sé que mi gerente aprueba las habilidades prácticas en persona"}}
   ]', 1);

  update public.course_versions
     set status = 'published', approved_by = v_owner, published_by = v_owner, published_at = now()
   where id = v_version;

  raise notice 'Created course %', v_course;
end $$;
