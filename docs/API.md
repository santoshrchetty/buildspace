# RoomCraft API Reference

## Overview

All data access is through the Supabase Client SDK. No custom REST API.

- Auth: `supabase.auth.*`
- Database: `supabase.from('projects').*`
- Storage: `supabase.storage.from('project-assets').*`

---

## Authentication

### Sign Up

```ts
await supabase.auth.signUp({ email, password });
```

### Sign In

```ts
await supabase.auth.signInWithPassword({ email, password });
```

### Sign Out

```ts
await supabase.auth.signOut();
```

### Get Session

```ts
const { data: { session } } = await supabase.auth.getSession();
```

---

## Projects

### List Projects

```ts
const { data } = await supabase
  .from('projects')
  .select('*')
  .order('updated_at', { ascending: false });
```

### Create Project

```ts
const { data } = await supabase
  .from('projects')
  .insert({ name, scene_data })
  .select()
  .single();
```

### Get Project

```ts
const { data } = await supabase
  .from('projects')
  .select('*')
  .eq('id', id)
  .single();
```

### Update Project (Save Scene)

```ts
const { data } = await supabase
  .from('projects')
  .update({ name, scene_data, updated_at: new Date().toISOString() })
  .eq('id', id)
  .select()
  .single();
```

### Delete Project

```ts
await supabase.from('projects').delete().eq('id', id);
```

### Toggle Share

```ts
const slug = currentSlug ? null : crypto.randomUUID().substring(0, 8);
const { data } = await supabase
  .from('projects')
  .update({ share_slug: slug })
  .eq('id', id)
  .select()
  .single();
```

### Get Shared Project (Public)

```ts
const { data } = await supabase
  .from('projects')
  .select('*')
  .eq('share_slug', slug)
  .single();
```

---

## Storage

### Upload File

```ts
await supabase.storage
  .from('project-assets')
  .upload(path, file, { upsert: true });
```

### Get Public URL

```ts
const { data } = supabase.storage
  .from('project-assets')
  .getPublicUrl(path);
```

### Delete File

```ts
await supabase.storage
  .from('project-assets')
  .remove([path]);
```

---

## Frontend Services (Wrapper Functions)

### auth.service.ts

```ts
signUp(email, password)    → { user, session }
signIn(email, password)    → { user, session }
signOut()                  → void
getSession()               → session | null
```

### project.service.ts

```ts
listProjects()             → Project[]
getProject(id)             → Project
createProject(name, scene) → Project
updateProject(id, updates) → Project
deleteProject(id)          → void
toggleShare(id, slug)      → Project
getSharedProject(slug)     → Project
```

### storage.service.ts

```ts
uploadFile(path, file)     → { path }
getPublicUrl(path)         → string
deleteFile(path)           → void
```

---

## Scene Data Format (JSONB)

```ts
interface Scene {
  camera: {
    position: [number, number, number];
    target: [number, number, number];
    fov: number;
    mode: 'perspective' | 'orthographic';
    view: ViewPreset;
  };
  objects: ObjectType[];
  materials: MaterialDef[];
  lights: Light[];
  settings: {
    gridVisible: boolean;
    snapEnabled: boolean;
    unit: 'metric' | 'imperial';
    backgroundColor: string;
  };
}
```

### Object Types in scene_data.objects[]

```ts
// Wall
{ type: 'wall', start: [x,z], end: [x,z], height, thickness, ... }

// Primitive
{ type: 'box'|'cylinder'|'sphere'|'plane', dimensions: { width, height, depth, radius }, ... }

// Profile (flat or extruded)
{ type: 'profile', shape: 'polygon'|'circle'|'arc'|'rectangle',
  points?, radius?, segments?, arcAngle?, closed?, extrudeHeight, ... }

// CSG result
{ type: 'csg', vertices: number[], normals: number[], ... }

// Floor
{ type: 'floor', points: [x,z][], ... }
```

---

## Access Control

All enforced via Row Level Security (RLS) at the database level:

| Rule | Effect |
|------|--------|
| `owner_id = auth.uid()` | Users can only access their own projects |
| `share_slug IS NOT NULL` | Anyone can read shared projects |
| `auth.role() = 'authenticated'` | Only logged-in users can upload files |

---

## Custom Events (Touch/Tablet)

Tools listen for custom DOM events dispatched by the TouchActions component:

```ts
// Dispatch from UI
window.dispatchEvent(new CustomEvent('touch-action', { detail: 'finish' }));

// Listen in tool
window.addEventListener('touch-action', (e: CustomEvent) => {
  switch (e.detail) {
    case 'finish': // complete current operation
    case 'cancel': // abort current operation
    case 'toggle-perpendicular': // toggle constraint
  }
});
```
