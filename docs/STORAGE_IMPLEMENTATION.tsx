// storage/types.ts
export interface ProjectData {
  id: string;
  name: string;
  version: string;
  createdAt: number;
  updatedAt: number;
  thumbnail?: string;
  
  scene: {
    objects: any[];
    camera: any;
    settings: any;
  };
  
  metadata: {
    author?: string;
    description?: string;
    tags?: string[];
  };
}

export interface ProjectMetadata {
  id: string;
  name: string;
  thumbnail?: string;
  createdAt: number;
  updatedAt: number;
  size: number;
}

export interface AssetData {
  id: string;
  type: 'texture' | 'model' | 'material';
  name: string;
  data: Blob | ArrayBuffer;
  metadata: Record<string, any>;
}

export interface StorageInfo {
  used: number;
  available: number;
  total: number;
  platform: 'web' | 'desktop' | 'cloud';
}

// storage/StorageAdapter.ts
export interface StorageAdapter {
  // Project operations
  saveProject(project: ProjectData): Promise<void>;
  loadProject(id: string): Promise<ProjectData>;
  listProjects(): Promise<ProjectMetadata[]>;
  deleteProject(id: string): Promise<void>;
  exportProject(id: string): Promise<Blob>;
  importProject(file: File): Promise<ProjectData>;

  // Asset operations
  saveAsset(asset: AssetData): Promise<string>;
  loadAsset(id: string): Promise<AssetData>;
  deleteAsset(id: string): Promise<void>;

  // Capabilities
  supportsOffline(): boolean;
  supportsCloud(): boolean;
  getStorageInfo(): Promise<StorageInfo>;
  
  // Cleanup
  clear(): Promise<void>;
}

// storage/adapters/IndexedDBAdapter.ts
import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { StorageAdapter, ProjectData, ProjectMetadata, AssetData, StorageInfo } from '../types';

interface OmegaDB extends DBSchema {
  projects: {
    key: string;
    value: ProjectData;
    indexes: { 'by-date': number };
  };
  assets: {
    key: string;
    value: AssetData;
  };
}

export class IndexedDBAdapter implements StorageAdapter {
  private db: IDBPDatabase<OmegaDB> | null = null;
  const DB_NAME = 'buildspace';
  private readonly DB_VERSION = 1;

  async init(): Promise<void> {
    this.db = await openDB<OmegaDB>(this.DB_NAME, this.DB_VERSION, {
      upgrade(db) {
        // Projects store
        const projectStore = db.createObjectStore('projects', { keyPath: 'id' });
        projectStore.createIndex('by-date', 'updatedAt');

        // Assets store
        db.createObjectStore('assets', { keyPath: 'id' });
      },
    });
  }

  async saveProject(project: ProjectData): Promise<void> {
    if (!this.db) await this.init();
    
    project.updatedAt = Date.now();
    await this.db!.put('projects', project);
  }

  async loadProject(id: string): Promise<ProjectData> {
    if (!this.db) await this.init();
    
    const project = await this.db!.get('projects', id);
    if (!project) {
      throw new Error(`Project ${id} not found`);
    }
    return project;
  }

  async listProjects(): Promise<ProjectMetadata[]> {
    if (!this.db) await this.init();
    
    const projects = await this.db!.getAllFromIndex('projects', 'by-date');
    
    return projects.map(p => ({
      id: p.id,
      name: p.name,
      thumbnail: p.thumbnail,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      size: JSON.stringify(p).length,
    }));
  }

  async deleteProject(id: string): Promise<void> {
    if (!this.db) await this.init();
    await this.db!.delete('projects', id);
  }

  async exportProject(id: string): Promise<Blob> {
    const project = await this.loadProject(id);
    const json = JSON.stringify(project, null, 2);
    return new Blob([json], { type: 'application/json' });
  }

  async importProject(file: File): Promise<ProjectData> {
    const text = await file.text();
    const project = JSON.parse(text) as ProjectData;
    
    // Generate new ID to avoid conflicts
    project.id = crypto.randomUUID();
    project.updatedAt = Date.now();
    
    await this.saveProject(project);
    return project;
  }

  async saveAsset(asset: AssetData): Promise<string> {
    if (!this.db) await this.init();
    
    asset.id = asset.id || crypto.randomUUID();
    await this.db!.put('assets', asset);
    return asset.id;
  }

  async loadAsset(id: string): Promise<AssetData> {
    if (!this.db) await this.init();
    
    const asset = await this.db!.get('assets', id);
    if (!asset) {
      throw new Error(`Asset ${id} not found`);
    }
    return asset;
  }

  async deleteAsset(id: string): Promise<void> {
    if (!this.db) await this.init();
    await this.db!.delete('assets', id);
  }

  supportsOffline(): boolean {
    return true;
  }

  supportsCloud(): boolean {
    return false;
  }

  async getStorageInfo(): Promise<StorageInfo> {
    if ('storage' in navigator && 'estimate' in navigator.storage) {
      const estimate = await navigator.storage.estimate();
      return {
        used: estimate.usage || 0,
        available: (estimate.quota || 0) - (estimate.usage || 0),
        total: estimate.quota || 0,
        platform: 'web',
      };
    }
    
    return {
      used: 0,
      available: 0,
      total: 0,
      platform: 'web',
    };
  }

  async clear(): Promise<void> {
    if (!this.db) await this.init();
    
    await this.db!.clear('projects');
    await this.db!.clear('assets');
  }
}

// storage/adapters/FileSystemAdapter.ts
import { invoke } from '@tauri-apps/api/tauri';
import { StorageAdapter, ProjectData, ProjectMetadata, AssetData, StorageInfo } from '../types';

export class FileSystemAdapter implements StorageAdapter {
  private readonly projectsDir = 'projects';
  private readonly assetsDir = 'assets';

  async saveProject(project: ProjectData): Promise<void> {
    project.updatedAt = Date.now();
    const json = JSON.stringify(project, null, 2);
    
    await invoke('save_project', {
      id: project.id,
      content: json,
    });
  }

  async loadProject(id: string): Promise<ProjectData> {
    const content = await invoke<string>('load_project', { id });
    return JSON.parse(content);
  }

  async listProjects(): Promise<ProjectMetadata[]> {
    const projects = await invoke<ProjectMetadata[]>('list_projects');
    return projects;
  }

  async deleteProject(id: string): Promise<void> {
    await invoke('delete_project', { id });
  }

  async exportProject(id: string): Promise<Blob> {
    const project = await this.loadProject(id);
    const json = JSON.stringify(project, null, 2);
    return new Blob([json], { type: 'application/json' });
  }

  async importProject(file: File): Promise<ProjectData> {
    const text = await file.text();
    const project = JSON.parse(text) as ProjectData;
    
    project.id = crypto.randomUUID();
    project.updatedAt = Date.now();
    
    await this.saveProject(project);
    return project;
  }

  async saveAsset(asset: AssetData): Promise<string> {
    asset.id = asset.id || crypto.randomUUID();
    
    await invoke('save_asset', {
      id: asset.id,
      type: asset.type,
      name: asset.name,
      data: Array.from(new Uint8Array(await this.assetToArrayBuffer(asset.data))),
    });
    
    return asset.id;
  }

  async loadAsset(id: string): Promise<AssetData> {
    const asset = await invoke<AssetData>('load_asset', { id });
    return asset;
  }

  async deleteAsset(id: string): Promise<void> {
    await invoke('delete_asset', { id });
  }

  supportsOffline(): boolean {
    return true;
  }

  supportsCloud(): boolean {
    return false;
  }

  async getStorageInfo(): Promise<StorageInfo> {
    const info = await invoke<StorageInfo>('get_storage_info');
    return info;
  }

  async clear(): Promise<void> {
    await invoke('clear_storage');
  }

  private async assetToArrayBuffer(data: Blob | ArrayBuffer): Promise<ArrayBuffer> {
    if (data instanceof ArrayBuffer) {
      return data;
    }
    return await data.arrayBuffer();
  }
}

// storage/StorageManager.ts
import { StorageAdapter } from './StorageAdapter';
import { IndexedDBAdapter } from './adapters/IndexedDBAdapter';
import { FileSystemAdapter } from './adapters/FileSystemAdapter';

export class StorageManager {
  private adapter: StorageAdapter;

  constructor() {
    this.adapter = this.detectAdapter();
  }

  private detectAdapter(): StorageAdapter {
    // Check if running in Tauri
    if (window.__TAURI__) {
      return new FileSystemAdapter();
    }
    
    // Default to IndexedDB for web/PWA
    return new IndexedDBAdapter();
  }

  getAdapter(): StorageAdapter {
    return this.adapter;
  }

  setAdapter(adapter: StorageAdapter): void {
    this.adapter = adapter;
  }
}

// Create singleton instance
export const storageManager = new StorageManager();

// hooks/useStorage.ts
import { useCallback } from 'react';
import { storageManager } from '@/storage/StorageManager';
import { ProjectData, ProjectMetadata } from '@/storage/types';

export function useStorage() {
  const adapter = storageManager.getAdapter();

  const saveProject = useCallback(async (project: ProjectData) => {
    await adapter.saveProject(project);
  }, [adapter]);

  const loadProject = useCallback(async (id: string) => {
    return await adapter.loadProject(id);
  }, [adapter]);

  const listProjects = useCallback(async () => {
    return await adapter.listProjects();
  }, [adapter]);

  const deleteProject = useCallback(async (id: string) => {
    await adapter.deleteProject(id);
  }, [adapter]);

  const exportProject = useCallback(async (id: string) => {
    const blob = await adapter.exportProject(id);
    
    // Trigger download
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `project-${id}.omega`;
    a.click();
    URL.revokeObjectURL(url);
  }, [adapter]);

  const importProject = useCallback(async (file: File) => {
    return await adapter.importProject(file);
  }, [adapter]);

  const getStorageInfo = useCallback(async () => {
    return await adapter.getStorageInfo();
  }, [adapter]);

  return {
    saveProject,
    loadProject,
    listProjects,
    deleteProject,
    exportProject,
    importProject,
    getStorageInfo,
    supportsOffline: adapter.supportsOffline(),
    supportsCloud: adapter.supportsCloud(),
  };
}

// Example usage:
/*
import { useStorage } from '@/hooks/useStorage';

function SaveButton() {
  const { saveProject } = useStorage();
  const scene = useEditorStore(s => s.scene);

  const handleSave = async () => {
    const project: ProjectData = {
      id: crypto.randomUUID(),
      name: 'My Project',
      version: '1.0.0',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      scene: {
        objects: scene.objects,
        camera: scene.camera,
        settings: scene.settings,
      },
      metadata: {
        author: 'Student Name',
        description: 'My 3D design',
      },
    };

    await saveProject(project);
    alert('Project saved!');
  };

  return <button onClick={handleSave}>Save Project</button>;
}
*/
