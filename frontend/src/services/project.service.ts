import { supabase } from './supabase';
import type { Scene } from '@/types';
import type { Database } from '@/types/database.types';

export type Project = Database['public']['Tables']['projects']['Row'] & {
  scene_data: Scene | null;
};

export async function listProjects(): Promise<Project[]> {
  const { data, error } = await supabase
    .from('projects')
    .select('*')
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return data as unknown as Project[];
}

export async function getProject(id: string): Promise<Project> {
  const { data, error } = await supabase
    .from('projects')
    .select('*')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data as unknown as Project;
}

export async function createProject(name: string, sceneData?: Scene): Promise<Project> {
  const { data, error } = await supabase
    .from('projects')
    .insert({ name, scene_data: sceneData as unknown as Record<string, unknown> ?? null })
    .select()
    .single();
  if (error) throw error;
  return data as unknown as Project;
}

export async function updateProject(id: string, updates: { name?: string; scene_data?: Scene }): Promise<Project> {
  const { data, error } = await supabase
    .from('projects')
    .update({
      ...(updates.name !== undefined && { name: updates.name }),
      ...(updates.scene_data !== undefined && { scene_data: updates.scene_data as unknown as Record<string, unknown> }),
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data as unknown as Project;
}

export async function deleteProject(id: string): Promise<void> {
  const { error } = await supabase
    .from('projects')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

export async function toggleShare(id: string, currentSlug: string | null): Promise<Project> {
  const slug = currentSlug ? null : crypto.randomUUID().substring(0, 8);
  const { data, error } = await supabase
    .from('projects')
    .update({ share_slug: slug })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data as unknown as Project;
}

export async function getSharedProject(slug: string): Promise<Project> {
  const { data, error } = await supabase
    .from('projects')
    .select('*')
    .eq('share_slug', slug)
    .single();
  if (error) throw error;
  return data as unknown as Project;
}
