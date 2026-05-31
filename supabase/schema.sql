-- Run this in Supabase SQL Editor

-- Projects table
CREATE TABLE projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    scene_data JSONB,
    thumbnail_url VARCHAR(1024),
    share_slug VARCHAR(32) UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_projects_owner ON projects(owner_id);
CREATE INDEX idx_projects_share_slug ON projects(share_slug);

-- Auto-set owner_id to current user on insert
ALTER TABLE projects ALTER COLUMN owner_id SET DEFAULT auth.uid();

-- Row Level Security
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;

-- Policy: Users can read their own projects
CREATE POLICY "Users can read own projects"
    ON projects FOR SELECT
    USING (owner_id = auth.uid());

-- Policy: Users can insert their own projects
CREATE POLICY "Users can create projects"
    ON projects FOR INSERT
    WITH CHECK (owner_id = auth.uid());

-- Policy: Users can update their own projects
CREATE POLICY "Users can update own projects"
    ON projects FOR UPDATE
    USING (owner_id = auth.uid());

-- Policy: Users can delete their own projects
CREATE POLICY "Users can delete own projects"
    ON projects FOR DELETE
    USING (owner_id = auth.uid());

-- Policy: Anyone can read shared projects (public sharing)
CREATE POLICY "Anyone can read shared projects"
    ON projects FOR SELECT
    USING (share_slug IS NOT NULL);

-- Storage bucket for project assets
INSERT INTO storage.buckets (id, name, public)
VALUES ('project-assets', 'project-assets', true);

-- Storage policy: authenticated users can upload
CREATE POLICY "Authenticated users can upload"
    ON storage.objects FOR INSERT
    WITH CHECK (bucket_id = 'project-assets' AND auth.role() = 'authenticated');

-- Storage policy: anyone can read public assets
CREATE POLICY "Public read access"
    ON storage.objects FOR SELECT
    USING (bucket_id = 'project-assets');

-- Storage policy: users can delete their own uploads
CREATE POLICY "Users can delete own uploads"
    ON storage.objects FOR DELETE
    USING (bucket_id = 'project-assets' AND auth.uid()::text = (storage.foldername(name))[1]);
