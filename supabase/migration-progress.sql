-- Progress tracking: records student activity
create table if not exists public.activity_log (
  id uuid primary key default extensions.uuid_generate_v4(),
  user_id uuid not null references auth.users on delete cascade,
  activity_type text not null check (activity_type in ('chat', 'quiz', 'guide', 'exam')),
  subject_id uuid references public.subjects on delete set null,
  title text,
  metadata jsonb default '{}',
  created_at timestamptz not null default now()
);

-- Subject progress: tracks completion per subject
create table if not exists public.subject_progress (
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

-- RLS
alter table public.activity_log enable row level security;
alter table public.subject_progress enable row level security;

create policy "Users can manage own activity" on activity_log for all using (auth.uid() = user_id);
create policy "Users can manage own progress" on subject_progress for all using (auth.uid() = user_id);

-- Allow inserts for the app
create policy "Allow public insert activity" on activity_log for insert with check (true);
create policy "Allow public insert progress" on subject_progress for insert with check (true);
create policy "Allow public select progress" on subject_progress for select using (true);
