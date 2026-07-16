# RoomCraft — Technical Specification

**Version:** 0.4.0 (Phase 2 In Progress)
**Last Updated:** 2025-06

---

## 1. Product Overview

RoomCraft is a cloud-based browser 3D workspace and room planning application inspired by SketchUp.

**Phase 1 Goal:** Deliver a lightweight SaaS MVP focused on simple room design, basic 3D modeling, cloud project storage, public sharing, and free-tier onboarding.

**This is NOT a full CAD system — it is becoming one.**

### Core Priorities

1. Simplicity
2. Performance
3. Fast onboarding
4. Collaboration readiness
5. Scalable SaaS architecture
6. Tablet/touch support

---

## 2. Architectural Principle — Ownership Boundary

**This is the most important design decision.**

### Frontend Owns (Scene Logic)

- Objects, transforms, geometry
- Materials, textures
- Snapping, selection
- Undo/redo
- Camera control
- Editor tools (19 tools)
- Three.js scene graph
- CSG boolean operations
- Endpoint snapping
- Perpendicular constraints

### Supabase Owns (Persistence)

- Authentication (email, OAuth, magic link)
- Save/load (scene as JSONB)
- Row Level Security (access control)
- File storage (S3-compatible)
- Metadata

**Supabase does NOT parse, validate, or transform scene data.**
It stores and retrieves it as an opaque JSONB document.

---

## 3. System Architecture

```
┌─────────────────────────────────────────────────────┐
│                    Browser Client                     │
│      Next.js 16 + React Three Fiber + Zustand        │
│      + lucide-react (icons) + touch support          │
└──────────────────────────┬──────────────────────────┘
                           │ Supabase Client SDK
                           ▼
┌─────────────────────────────────────────────────────┐
│                     Supabase                         │
│                                                     │
│  ┌──────────┐  ┌──────────────┐  ┌──────────────┐  │
│  │   Auth   │  │  PostgreSQL  │  │   Storage    │  │
│  │          │  │   (JSONB)    │  │  (S3-compat) │  │
│  └──────────┘  └──────────────┘  └──────────────┘  │
│                                                     │
│  ┌──────────────────────────────────────────────┐   │
│  │         Row Level Security (RLS)              │   │
│  └──────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────┘
```

### Future Expansion

```
+ Spring Boot (enterprise APIs, batch jobs, AI features)
```

---

## 4. Frontend Stack

| Dependency | Purpose |
|---|---|
| Next.js 16 | App Router, SSR, routing |
| React 19 | UI framework |
| Three.js | 3D rendering engine |
| @react-three/fiber | React renderer for Three.js |
| @react-three/drei | Three.js helpers/abstractions |
| @supabase/supabase-js | Auth, DB, Storage client |
| Zustand | Client state management |
| Immer | Immutable state updates |
| uuid | Object ID generation |
| Tailwind CSS 4 | Styling |
| TypeScript 5 | Type safety |
| lucide-react | SVG icons for toolbar/UI |

---

## 5. Frontend Directory Structure

```
frontend/src/
├── app/                # Pages & routing
│   ├── layout.tsx      # Root layout (viewport meta, touch-none)
│   ├── page.tsx        # Main editor page
│   └── globals.css     # Tailwind styles
├── components/         # UI components
│   ├── Toolbar.tsx     # Tool buttons with icons + tooltips
│   ├── ViewControls.tsx # Camera view presets
│   ├── DimensionPanel.tsx # Manual dimension input
│   └── TouchActions.tsx # Tablet touch action bar
├── workspace/          # Three.js 3D editor
│   ├── Workspace.tsx   # Canvas, camera, grid, axis helper
│   ├── SceneObjects.tsx # Object renderer dispatcher
│   ├── SceneLights.tsx # Ambient + directional lights
│   ├── objects/        # Mesh renderers per object type
│   │   ├── WallMesh.tsx
│   │   ├── FloorMesh.tsx
│   │   ├── PrimitiveMesh.tsx
│   │   ├── ProfileMesh.tsx
│   │   └── CSGMesh.tsx
│   └── tools/          # Interactive editor tools
│       ├── ToolHandler.tsx
│       ├── SelectTool.tsx
│       ├── MoveTool.tsx
│       ├── RotateTool.tsx
│       ├── WallTool.tsx
│       ├── TrimTool.tsx
│       ├── SimpleLineTool.tsx
│       ├── LineTool.tsx
│       ├── ArcTool.tsx
│       ├── CircleTool.tsx
│       ├── RectangleTool.tsx
│       ├── ExtrudeTool.tsx
│       ├── BooleanTool.tsx
│       ├── FloorTool.tsx
│       ├── ObjectTool.tsx
│       ├── MeasureTool.tsx
│       ├── FaceTool.tsx
│       └── CreateShapeTool.tsx
├── engine/             # Geometry & computation
│   ├── snap.ts         # Surface/corner/edge/face snapping
│   ├── endpointSnap.ts # Snap to existing geometry endpoints
│   ├── csg.ts          # BSP-tree CSG (union, subtract, intersect)
│   └── faceFinder.ts   # Face detection utility
├── services/           # Supabase client modules
│   ├── supabase.ts     # Client init
│   ├── auth.service.ts # signUp, signIn, signOut, getSession
│   ├── project.service.ts # CRUD, share, list
│   └── storage.service.ts # Upload, download, delete
├── store/              # State management
│   └── editor.store.ts # Zustand + Immer (scene, selection, tools, undo/redo)
├── hooks/
│   └── useKeyboardShortcuts.ts # All keyboard shortcuts
├── constants/
│   ├── editor.ts       # Grid, snap, camera, wall defaults
│   ├── toolbar.ts      # TOOLS enum + ToolType
│   ├── shortcuts.ts    # Shortcut definitions
│   └── units.ts        # Unit system
├── types/
│   ├── object.types.ts # Wall, Floor, Primitive, Profile, CSG, Furniture
│   ├── camera.types.ts # CameraState, ViewPreset
│   ├── scene.types.ts  # Scene interface
│   ├── material.types.ts # MaterialDef
│   └── database.types.ts # Supabase DB types
├── auth/
├── middleware/
└── utils/
```

---

## 6. Object Types

| Type | Interface | Description |
|------|-----------|-------------|
| `wall` | WallObject | 2D start/end + height + thickness |
| `floor` | FloorObject | Polygon points array |
| `box/cylinder/sphere/plane` | PrimitiveObject | Parametric dimensions |
| `profile` | ProfileObject | Polygon/circle/arc/rectangle, open/closed, extrudable |
| `csg` | CSGObject | Raw vertices/normals from boolean operations |
| `furniture` | FurnitureObject | Model URL + category (future) |

### ProfileObject Shapes

| Shape | Properties |
|-------|-----------|
| `polygon` | points[], closed?, extrudeHeight |
| `circle` | radius, segments, extrudeHeight |
| `arc` | radius, arcAngle, segments, startAngle |
| `rectangle` | points[] (4 corners), closed=true, extrudeHeight |

---

## 7. Tools (19 total)

| Tool | Shortcut | Description |
|------|----------|-------------|
| Select | V | Click to select objects |
| Move | G | Face arrows (axis drag) + surface-to-surface snap |
| Rotate | R | Rotate selected object |
| Pan | H | Left-click pans viewport |
| Wall | W | Draw perpendicular walls |
| Trim | T | Proximity-based trim at intersections (all shapes) |
| 2-Line | N | Chaining 2-point lines, perpendicular, endpoint snap |
| Polyline | L | Multi-point polyline/polygon (Enter/double-click to finish) |
| Arc | A | Center → radius → sweep angle |
| Circle | C | Center → radius |
| Rectangle | B | Two-corner rectangle |
| Extrude | E | Click shape + drag up (auto-closes open lines) |
| Join | J | CSG union of two objects |
| Cut | X | CSG subtract |
| Floor | F | Draw floor area |
| Object | O | Place primitives (Box/Cylinder/Sphere/Plane picker) |
| Measure | M | Measure distances |
| Face | P | Create face from closed region |
| Shape | S | Pick edges to form a closed shape |

---

## 8. Camera & Views

| View | Position | Mode |
|------|----------|------|
| Isometric (default) | [10, 10, 10] | Orthographic |
| Top | [0, 15, 0] | Orthographic |
| Front | [0, 0, 15] | Orthographic |
| Back | [0, 0, -15] | Orthographic |
| Left | [-15, 0, 0] | Orthographic |
| Right | [15, 0, 0] | Orthographic |
| Bottom | [0, -15, 0] | Orthographic |
| 3D | [0, 5, 10] | Perspective |

---

## 9. Engine Modules

| Module | Purpose |
|--------|---------|
| `snap.ts` | Raycast-based 3D snapping: surface, corner, edge, face anchors with normals |
| `endpointSnap.ts` | 2D snap system: intersection > endpoint > midpoint > on-edge (priority chain) |
| `inferenceLines.ts` | Axis-aligned dotted guide lines when cursor aligns with existing vertices |
| `csg.ts` | BSP-tree CSG: union, subtract, intersect on BufferGeometry |
| `bvhCsg.ts` | BVH-accelerated CSG subtract for fillet/chamfer operations |
| `faceFinder.ts` | Planar graph face detection + auto-face creation on polygon close |
| `wallJunctions.ts` | Wall intersection detection, junction classification, geometry trimming |
| `profile2d.ts` | Edge-based 2D profile: line, arc, circle, chamfer, fillet edges + tessellation |
| `boolean2d.ts` | 2D polygon boolean ops (union, difference, intersection) via polygon-clipping |
| `edgeOps.ts` | 3D edge detection, chamfer/fillet application via BVH CSG |
| `faceGroups.ts` | Build FaceGroup[] from flat triangle soup — normal clustering |
| `profileConvert.ts` | Convert Profile2D ↔ ProfileObject |

### 2D Snap Priority Chain

| Priority | Type | Radius | Visual | Color |
|---|---|---|---|---|
| 0 | Intersection | 0.45m | Rotated square | Red `#e11d48` |
| 1 | Endpoint | 0.40m | Circle | Green `#22c55e` |
| 2 | Midpoint | 0.35m | Diamond | Amber `#f59e0b` |
| 3 | On-edge | 0.25m | Triangle | Blue `#3b82f6` |

### Wall Junction Types

| Type | Description | Geometry effect |
|------|-------------|----------------|
| `CORNER` | Two wall endpoints meet | Both walls trimmed by half the other's thickness |
| `T` | One endpoint meets another wall's body | Connecting wall trimmed, host wall unmodified |
| `CROSS` | Two walls cross through each other | No trim — walls pass through (future: CSG cut) |
| `OVERLAP` | Walls share a collinear segment | Flagged for cleanup |
| `END` | Isolated wall endpoint | No trim |

---

## 10. UI Components

| Component | Location | Purpose |
|-----------|----------|---------|
| Toolbar | Left sidebar (desktop) / bottom (mobile) | All tool buttons with icons, tooltips, shortcuts |
| SecondaryToolbar | Top bar | Tool groups as dropdowns (Draw, Modify, Boolean, Build, Tools) |
| ViewControls | Right panel top | Camera view preset buttons (8 presets) |
| OutlinerPanel | Right panel | Scene object list: visibility toggle, lock toggle, rename, delete, multi-select |
| DimensionPanel | Right panel | Manual input: position, rotation, scale, type-specific dimensions |
| ToolOptions | Right panel | Context-sensitive tool options (wall height/thickness, radius, etc.) |
| PlanePicker | Floating | Active drawing plane selector (XZ/XY/YZ) + offset |
| TouchActions | Bottom center | Tablet action bar: Done, Cancel, Undo, Redo, Delete |
| ModeSwitcher | Top bar center | Switch between Pro/Student/School/Preschool modes |
| FirstPointPrompt | Overlay | Coordinate input for first point of drawing tools |
| Gimbal | Top-right 3D | Orientation cube (GizmoHelper) |

---

## 11. Tablet/Touch Support

| Feature | Implementation |
|---------|---------------|
| Viewport meta | `maximum-scale=1, user-scalable=no` |
| Touch targets | 48×48px minimum on all buttons |
| Touch gestures | 1-finger: orbit/tool, 2-finger: dolly+pan |
| Action bar | Bottom TouchActions replaces keyboard shortcuts |
| Custom events | `touch-action` events (finish, cancel, toggle-perpendicular) |
| Body class | `touch-none` prevents browser gesture interference |

---

## 12. Scene Data Format

Stored as `JSONB` in Supabase PostgreSQL:

```json
{
  "camera": {
    "position": [10, 10, 10],
    "target": [0, 0, 0],
    "fov": 60,
    "mode": "orthographic",
    "view": "isometric"
  },
  "objects": [
    {
      "id": "uuid",
      "type": "wall",
      "name": "Wall 1",
      "position": [0, 0, 0],
      "rotation": [0, 0, 0],
      "scale": [1, 1, 1],
      "start": [0, 0],
      "end": [4, 0],
      "height": 2.7,
      "thickness": 0.15,
      "visible": true,
      "locked": false
    },
    {
      "id": "uuid",
      "type": "profile",
      "shape": "circle",
      "name": "Circle",
      "position": [2, 0, 3],
      "rotation": [0, 0, 0],
      "scale": [1, 1, 1],
      "radius": 1.5,
      "segments": 32,
      "closed": true,
      "extrudeHeight": 2,
      "visible": true,
      "locked": false
    },
    {
      "id": "uuid",
      "type": "csg",
      "name": "Joined",
      "position": [0, 0, 0],
      "rotation": [0, 0, 0],
      "scale": [1, 1, 1],
      "vertices": [0.0, 1.0, 2.0, ...],
      "normals": [0.0, 1.0, 0.0, ...],
      "visible": true,
      "locked": false
    }
  ],
  "materials": [],
  "lights": [
    { "id": "uuid", "type": "ambient", "color": "#ffffff", "intensity": 0.5 },
    { "id": "uuid", "type": "directional", "color": "#ffffff", "intensity": 0.8, "position": [5, 10, 5] }
  ],
  "settings": {
    "gridVisible": true,
    "snapEnabled": true,
    "unit": "metric",
    "backgroundColor": "#f0f0f0"
  }
}
```

---

## 13. Database Schema

### Projects Table

| Column | Type | Notes |
|---|---|---|
| id | UUID | PK, auto-generated |
| owner_id | UUID | FK → auth.users, auto-set via auth.uid() |
| name | VARCHAR(255) | Not null |
| scene_data | JSONB | Opaque scene blob (frontend-owned) |
| thumbnail_url | VARCHAR(1024) | Storage URL |
| share_slug | VARCHAR(32) | Unique, nullable |
| created_at | TIMESTAMPTZ | Auto |
| updated_at | TIMESTAMPTZ | Auto |

### Row Level Security Policies

| Policy | Action | Rule |
|---|---|---|
| Users can read own projects | SELECT | owner_id = auth.uid() |
| Users can create projects | INSERT | owner_id = auth.uid() |
| Users can update own projects | UPDATE | owner_id = auth.uid() |
| Users can delete own projects | DELETE | owner_id = auth.uid() |
| Anyone can read shared projects | SELECT | share_slug IS NOT NULL |

---

## 14. Store Architecture

```
EditorState {
  // Project
  projectId, projectName, isDirty

  // Scene (serializable JSONB)
  scene: { camera, objects[], materials[], lights[], settings }

  // Selection & tools
  selectedId, activeTool

  // Undo/redo (50-entry cap)
  history[], historyIndex

  // Actions
  addObject, updateObject, deleteObject
  addMaterial, addLight
  updateSettings, updateCamera
  select, setTool
  undo, redo
  setProject, setDirty, getSceneData
}
```

**Key rules:**
- Store ONLY serializable data (no THREE.js instances)
- Selection preserved for Select + Move tools
- History snapshots objects, materials, lights

---

## 15. Phase 1 Scope

### Completed ✅

- [x] Zustand + Immer store (undo/redo, 50-cap)
- [x] 3D workspace (R3F Canvas, ortho/perspective)
- [x] Camera presets (7 orthographic + 1 perspective)
- [x] XYZ axis helper
- [x] Grid (infinite)
- [x] 19 editor tools
- [x] 5 object renderers (Wall, Floor, Primitive, Profile, CSG)
- [x] CSG boolean engine (BSP-tree)
- [x] Endpoint snapping
- [x] Surface/corner/edge/face snapping
- [x] Perpendicular constraints
- [x] Toolbar with icons + tooltips
- [x] View controls
- [x] Dimension panel (manual input)
- [x] Touch/tablet support
- [x] Keyboard shortcuts
- [x] Supabase schema + RLS
- [x] Auth service (signUp, signIn, signOut)
- [x] Project service (CRUD, share)
- [x] Storage service

### Not Yet Done ❌

- [ ] Auth UI (login/signup pages)
- [ ] Save/Load wired to UI (auto-save, project list)
- [ ] Material/color picker
- [ ] Copy/paste/duplicate
- [ ] Export (STL/OBJ/image)
- [ ] Public share viewer page
- [ ] Runtime testing & bug fixes

### Out of Scope (Future Phases)

- [ ] Spring Boot enterprise APIs
- [ ] Real-time collaboration (Supabase Realtime)
- [ ] Pro tier billing (Stripe)
- [ ] Team workspaces
- [ ] Version history
- [ ] Asset marketplace
- [ ] Export to CAD formats
- [ ] Mobile native app
- [ ] OAuth providers (Google, GitHub)
- [ ] Admin dashboard

---

## 16. Design Principles

1. **Frontend owns the scene** — Supabase stores JSONB blob, never parses it
2. **Keep it simple** — no backend code until needed
3. **RLS over middleware** — security at the database level
4. **Metadata in DB, files in Storage** — correct cloud architecture
5. **Supabase handles auth** — no manual JWT/session management
6. **Ship fast, iterate** — MVP first, Spring Boot later if needed
7. **Type everything** — full TypeScript coverage
8. **Scene state is frontend state** — Zustand + Immer
9. **One service per concern** — auth, projects, storage
10. **Touch-first** — all interactions work on tablet
11. **No visible={false}** — use transparent materials for interaction planes
12. **Custom events for touch** — `touch-action` dispatched from UI, listened by tools
