-- =============================================================================
-- Dof3a (دفعة) - Supabase Schema
-- AI Study Helper for Sudanese Year 12 Students
-- =============================================================================

-- Enable required extensions
create extension if not exists "vector" with schema "extensions";
create extension if not exists "uuid-ossp" with schema "extensions";

-- =============================================================================
-- TABLES
-- =============================================================================

-- Profiles: extends auth.users with student-specific info
create table public.profiles (
  id uuid references auth.users on delete cascade primary key,
  full_name text not null,
  academic_path text not null check (academic_path in ('sciences', 'arts')),
  selected_subjects text[] default '{}',
  language_preference text not null default 'ar' check (language_preference in ('ar', 'en')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Subjects: all Year 12 subjects
create table public.subjects (
  id uuid primary key default extensions.uuid_generate_v4(),
  name_ar text not null,
  name_en text not null,
  path text not null check (path in ('sciences', 'arts', 'common')),
  icon text,
  created_at timestamptz not null default now()
);

-- Documents: uploaded textbooks and reference materials
create table public.documents (
  id uuid primary key default extensions.uuid_generate_v4(),
  subject_id uuid not null references public.subjects on delete cascade,
  title text not null,
  source_url text,
  file_type text,
  chapter text,
  created_at timestamptz not null default now()
);

-- Chunks: text chunks with vector embeddings for RAG
create table public.chunks (
  id uuid primary key default extensions.uuid_generate_v4(),
  document_id uuid not null references public.documents on delete cascade,
  subject_id uuid not null references public.subjects on delete cascade,
  content text not null,
  chapter text,
  page_number integer,
  embedding vector(768),
  created_at timestamptz not null default now()
);

-- Index for vector similarity search (cosine distance)
create index chunks_embedding_idx on public.chunks
  using ivfflat (embedding vector_cosine_ops)
  with (lists = 100);

-- Chat sessions
create table public.chat_sessions (
  id uuid primary key default extensions.uuid_generate_v4(),
  user_id uuid not null references auth.users on delete cascade,
  subject_id uuid references public.subjects on delete set null,
  title text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Chat messages within a session
create table public.chat_messages (
  id uuid primary key default extensions.uuid_generate_v4(),
  session_id uuid not null references public.chat_sessions on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  sources jsonb default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- Quizzes
create table public.quizzes (
  id uuid primary key default extensions.uuid_generate_v4(),
  user_id uuid not null references auth.users on delete cascade,
  subject_id uuid references public.subjects on delete set null,
  chapter text,
  question_count integer not null default 0,
  score integer,
  status text not null default 'pending' check (status in ('pending', 'completed')),
  created_at timestamptz not null default now()
);

-- Quiz questions
create table public.quiz_questions (
  id uuid primary key default extensions.uuid_generate_v4(),
  quiz_id uuid not null references public.quizzes on delete cascade,
  question_text text not null,
  question_type text not null default 'mcq' check (question_type in ('mcq', 'short_answer', 'essay', 'calculation')),
  options jsonb, -- { "A": "...", "B": "...", "C": "...", "D": "..." } — nullable for non-MCQ types
  correct_answer text not null,
  user_answer text,
  explanation text,
  max_score numeric not null default 1,
  grading_feedback text,
  order_num integer not null
);

-- Study guides
create table public.study_guides (
  id uuid primary key default extensions.uuid_generate_v4(),
  user_id uuid not null references auth.users on delete cascade,
  subject_id uuid references public.subjects on delete set null,
  chapter text,
  title text not null,
  content text not null,
  created_at timestamptz not null default now()
);

-- Exam papers (past papers)
create table public.exam_papers (
  id uuid primary key default extensions.uuid_generate_v4(),
  subject_id uuid not null references public.subjects on delete cascade,
  year integer not null,
  title text not null,
  file_url text not null,
  solution_url text,
  created_at timestamptz not null default now()
);

-- Activity log: records student activity for progress tracking
create table public.activity_log (
  id uuid primary key default extensions.uuid_generate_v4(),
  user_id uuid not null references auth.users on delete cascade,
  activity_type text not null check (activity_type in ('chat', 'quiz', 'guide', 'exam')),
  subject_id uuid references public.subjects on delete set null,
  title text,
  metadata jsonb default '{}',
  created_at timestamptz not null default now()
);

-- Subject progress: tracks completion per subject
create table public.subject_progress (
  id uuid primary key default extensions.uuid_generate_v4(),
  user_id uuid not null references auth.users on delete cascade,
  subject_id uuid not null references public.subjects on delete cascade,
  total_chats integer not null default 0,
  total_quizzes integer not null default 0,
  total_guides integer not null default 0,
  avg_quiz_score float default 0,
  last_activity_at timestamptz default now(),
  unique(user_id, subject_id)
);

-- =============================================================================
-- ROW LEVEL SECURITY (RLS)
-- =============================================================================

alter table public.profiles enable row level security;
alter table public.subjects enable row level security;
alter table public.documents enable row level security;
alter table public.chunks enable row level security;
alter table public.chat_sessions enable row level security;
alter table public.chat_messages enable row level security;
alter table public.quizzes enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.study_guides enable row level security;
alter table public.exam_papers enable row level security;
alter table public.activity_log enable row level security;
alter table public.subject_progress enable row level security;

-- Profiles: users can read/update only their own profile
create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id);

-- Subjects: readable by all authenticated users
create policy "Subjects are readable by authenticated users"
  on public.subjects for select
  to authenticated
  using (true);

-- Documents: readable by all authenticated users
create policy "Documents are readable by authenticated users"
  on public.documents for select
  to authenticated
  using (true);

-- Chunks: readable by all authenticated users
create policy "Chunks are readable by authenticated users"
  on public.chunks for select
  to authenticated
  using (true);

-- Chat sessions: users can only access their own
create policy "Users can view own chat sessions"
  on public.chat_sessions for select
  using (auth.uid() = user_id);

create policy "Users can insert own chat sessions"
  on public.chat_sessions for insert
  with check (auth.uid() = user_id);

create policy "Users can update own chat sessions"
  on public.chat_sessions for update
  using (auth.uid() = user_id);

create policy "Users can delete own chat sessions"
  on public.chat_sessions for delete
  using (auth.uid() = user_id);

-- Chat messages: users can access messages in their own sessions
create policy "Users can view messages in own sessions"
  on public.chat_messages for select
  using (
    exists (
      select 1 from public.chat_sessions
      where chat_sessions.id = chat_messages.session_id
      and chat_sessions.user_id = auth.uid()
    )
  );

create policy "Users can insert messages in own sessions"
  on public.chat_messages for insert
  with check (
    exists (
      select 1 from public.chat_sessions
      where chat_sessions.id = chat_messages.session_id
      and chat_sessions.user_id = auth.uid()
    )
  );

-- Quizzes: users can only access their own
create policy "Users can view own quizzes"
  on public.quizzes for select
  using (auth.uid() = user_id);

create policy "Users can insert own quizzes"
  on public.quizzes for insert
  with check (auth.uid() = user_id);

create policy "Users can update own quizzes"
  on public.quizzes for update
  using (auth.uid() = user_id);

-- Quiz questions: users can access questions in their own quizzes
create policy "Users can view questions in own quizzes"
  on public.quiz_questions for select
  using (
    exists (
      select 1 from public.quizzes
      where quizzes.id = quiz_questions.quiz_id
      and quizzes.user_id = auth.uid()
    )
  );

create policy "Users can insert questions in own quizzes"
  on public.quiz_questions for insert
  with check (
    exists (
      select 1 from public.quizzes
      where quizzes.id = quiz_questions.quiz_id
      and quizzes.user_id = auth.uid()
    )
  );

create policy "Users can update questions in own quizzes"
  on public.quiz_questions for update
  using (
    exists (
      select 1 from public.quizzes
      where quizzes.id = quiz_questions.quiz_id
      and quizzes.user_id = auth.uid()
    )
  );

-- Study guides: users can only access their own
create policy "Users can view own study guides"
  on public.study_guides for select
  using (auth.uid() = user_id);

create policy "Users can insert own study guides"
  on public.study_guides for insert
  with check (auth.uid() = user_id);

create policy "Users can update own study guides"
  on public.study_guides for update
  using (auth.uid() = user_id);

create policy "Users can delete own study guides"
  on public.study_guides for delete
  using (auth.uid() = user_id);

-- Exam papers: readable by all authenticated users
create policy "Exam papers are readable by authenticated users"
  on public.exam_papers for select
  to authenticated
  using (true);

-- Activity log: users can read and insert their own
create policy "Users can view own activity"
  on public.activity_log for select
  using (auth.uid() = user_id);

create policy "Users can insert own activity"
  on public.activity_log for insert
  with check (auth.uid() = user_id);

-- Subject progress: users can manage their own
create policy "Users can view own progress"
  on public.subject_progress for select
  using (auth.uid() = user_id);

create policy "Users can insert own progress"
  on public.subject_progress for insert
  with check (auth.uid() = user_id);

create policy "Users can update own progress"
  on public.subject_progress for update
  using (auth.uid() = user_id);

-- =============================================================================
-- USAGE LIMITS
-- =============================================================================

-- Usage limits: tunable daily caps per AI feature
create table public.usage_limits (
  feature text primary key check (feature in ('chat', 'quiz', 'guide')),
  daily_limit integer not null default 20,
  updated_at timestamptz not null default now()
);

-- Daily usage: per-user per-feature per-day counters
create table public.daily_usage (
  id uuid primary key default extensions.uuid_generate_v4(),
  user_id uuid not null references auth.users on delete cascade,
  feature text not null check (feature in ('chat', 'quiz', 'guide')),
  usage_date date not null,
  count integer not null default 0,
  created_at timestamptz not null default now(),
  unique(user_id, feature, usage_date)
);

alter table public.usage_limits enable row level security;
alter table public.daily_usage enable row level security;

create policy "Authenticated users can read limits"
  on public.usage_limits for select to authenticated using (true);

create policy "Users can view own usage"
  on public.daily_usage for select using (auth.uid() = user_id);

-- RPC: check_and_increment_usage() defined in migrations/002_usage_limits.sql

-- =============================================================================
-- FUNCTIONS
-- =============================================================================

-- Vector similarity search function
create or replace function match_chunks(
  query_embedding vector(768),
  match_threshold float default 0.5,
  match_count int default 5,
  filter_subject_id uuid default null
)
returns table (
  id uuid,
  document_id uuid,
  subject_id uuid,
  content text,
  chapter text,
  page_number integer,
  similarity float
)
language plpgsql
as $$
begin
  return query
  select
    chunks.id,
    chunks.document_id,
    chunks.subject_id,
    chunks.content,
    chunks.chapter,
    chunks.page_number,
    1 - (chunks.embedding <=> query_embedding) as similarity
  from public.chunks
  where
    (filter_subject_id is null or chunks.subject_id = filter_subject_id)
    and 1 - (chunks.embedding <=> query_embedding) > match_threshold
  order by chunks.embedding <=> query_embedding
  limit match_count;
end;
$$;

-- Auto-update updated_at timestamp
create or replace function update_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function update_updated_at();

create trigger chat_sessions_updated_at
  before update on public.chat_sessions
  for each row execute function update_updated_at();

-- Auto-create profile on user signup
create or replace function handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, academic_path)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce(new.raw_user_meta_data->>'academic_path', 'sciences')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- =============================================================================
-- SEED DATA: Sudanese Year 12 Subjects
-- =============================================================================

insert into public.subjects (name_ar, name_en, path, icon) values
  -- Common subjects (both Sciences and Arts)
  ('اللغة العربية', 'Arabic Language', 'common', '📖'),
  ('اللغة الإنجليزية', 'English Language', 'common', '🔤'),
  ('التربية الإسلامية', 'Islamic Studies', 'common', '🕌'),

  -- Sciences path — mandatory
  ('الرياضيات المتخصصة', 'Mathematics', 'sciences', '📐'),
  ('الفيزياء', 'Physics', 'sciences', '⚡'),
  ('الكيمياء', 'Chemistry', 'sciences', '🧪'),
  -- Sciences path — electives
  ('الأحياء', 'Biology', 'sciences', '🧬'),
  ('علوم الحاسوب', 'Computer Science', 'sciences', '💻'),
  ('العلوم الهندسية', 'Engineering', 'sciences', '🔧'),

  -- Arts path — mandatory
  ('الرياضيات الأساسية', 'Basic Mathematics', 'arts', '📐'),
  ('الجغرافيا', 'Geography', 'arts', '🌍'),
  ('التاريخ', 'History', 'arts', '📜'),
  -- Arts path — electives
  ('الدراسات الإسلامية', 'Islamic Studies Advanced', 'arts', '📗'),
  ('الأدب الإنجليزي', 'English Literature', 'arts', '📚'),
  ('اللغة الفرنسية', 'French', 'arts', '🇫🇷'),
  ('العلوم الأسرية', 'Family Science', 'arts', '🏠'),
  ('الفنون والتصميم', 'Arts & Design', 'arts', '🎨');
