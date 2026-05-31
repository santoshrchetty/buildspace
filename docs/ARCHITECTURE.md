# RoomCraft Architecture

## Overview

Frontend-only application with Supabase as the backend-as-a-service. Tablet/touch compatible.

```
┌────────────────────────────────────────────────────────────┐
│                        Browser / Tablet                      │
│                                                            │
│  ┌──────────────────────────────────────────────────────┐  │
│  │              Next.js Frontend (:3000)                 │  │
│  │                                                      │  │
│  │  ┌─────────┐  ┌───────────┐  ┌──────────────────┐   │  │
│  │  │  Pages  │  │  Zustand   │  │  Three.js Engine │   │  │
│  │  │  (app/) │  │  (store/)  │  │  (workspace/)    │   │  │
│  │  └────┬────┘  └─────┬─────┘  └────────┬─────────┘   │  │
│  │       │              │                 │              │  │
│  │       └──────────────┼─────────────────┘              │  │
│  │                      │                                │  │
│  │  ┌───────────────────┼────────────────────────────┐   │  │
│  │  │              UI Layer                           │   │  │
│  │  │  Toolbar │ ViewControls │ DimensionPanel │ Touch│   │  │
│  │  └───────────────────┼────────────────────────────┘   │  │
│  │                      │                                │  │
│  │              ┌───────▼───────┐                        │  │
│  │              │   Services    │                        │  │
│  │              │  (Supabase)   │                        │  │
│  │              └───────┬───────┘                        │  │
│  └──────────────────────┼────────────────────────────────┘  │
└─────────────────────────┼───────────────────────────────────┘
                          │ Supabase Client SDK
                          ▼
┌─────────────────────────────────────────────────────────────┐
│                       Supabase                               │
│                                                              │
│  ┌──────────┐    ┌──────────────┐    ┌───────────────┐      │
│  │   Auth   │    │  PostgreSQL  │    │    Storage    │      │
│  │          │    │    (JSONB)   │    │  (S3-compat)  │      │
│  └──────────┘    └──────────────┘    └───────────────┘      │
│                                                              │
│  ┌──────────────────────────────────────────────────────┐   │
│  │              Row Level Security (RLS)                  │   │
│  └──────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────┘
```

## Frontend Modules

| Directory | Responsibility |
|-----------|---------------|
| `app/` | Next.js pages and routing |
| `components/` | UI: Toolbar, ViewControls, DimensionPanel, TouchActions |
| `workspace/` | Three.js 3D editor canvas, tools, object renderers |
| `engine/` | Geometry computation: snap, CSG, endpoint detection |
| `services/` | Supabase client (auth, DB, storage) |
| `store/` | Zustand + Immer state management |
| `hooks/` | useKeyboardShortcuts |
| `constants/` | Editor settings, tool definitions, units |
| `types/` | TypeScript interfaces for all data |
| `auth/` | Auth state and guards |

## Tool Architecture

```
ToolHandler (switch on activeTool)
    │
    ├── Drawing Tools (create objects)
    │   ├── WallTool        → WallObject
    │   ├── SimpleLineTool  → ProfileObject (open, 2-point, chaining)
    │   ├── LineTool        → ProfileObject (multi-point, open/closed)
    │   ├── ArcTool         → ProfileObject (arc shape)
    │   ├── CircleTool      → ProfileObject (circle shape)
    │   ├── RectangleTool   → ProfileObject (rectangle shape)
    │   ├── FloorTool       → FloorObject
    │   └── ObjectTool      → PrimitiveObject (box/cylinder/sphere/plane)
    │
    ├── Modification Tools (edit objects)
    │   ├── MoveTool        → Face arrows + surface-to-surface snap
    │   ├── RotateTool      → Rotation
    │   ├── TrimTool        → Proximity-based edge trimming
    │   ├── ExtrudeTool     → Set extrudeHeight (auto-closes open lines)
    │   ├── BooleanTool     → CSG union/subtract → CSGObject
    │   ├── FaceTool        → Face from closed region
    │   └── CreateShapeTool → Shape from edges
    │
    ├── Navigation Tools
    │   ├── SelectTool      → Selection
    │   └── Pan (via OrbitControls mouseButtons remap)
    │
    └── Measurement Tools
        └── MeasureTool     → Distance display
```

## Object Rendering Pipeline

```
SceneObjects.tsx
    │
    ├── obj.type === 'wall'     → WallMesh (box geometry from start/end/height/thickness)
    ├── obj.type === 'floor'    → FloorMesh (shape geometry from polygon points)
    ├── obj.type === 'box/...'  → PrimitiveMesh (parametric geometry)
    ├── obj.type === 'profile'  → ProfileMesh
    │   ├── open + no extrude   → TubeGeometry (visible clickable line)
    │   ├── closed + no extrude → ShapeGeometry (flat filled shape)
    │   └── extrudeHeight > 0   → ExtrudeGeometry (3D solid)
    └── obj.type === 'csg'      → CSGMesh (raw vertex/normal buffers)
```

## Interaction Model

### Desktop
- Left-click: tool action
- Middle-click: pan
- Right-click: pan
- Scroll: zoom
- Keyboard shortcuts for all tools

### Tablet/Touch
- Single tap: tool action
- One-finger drag: orbit (or pan in Pan mode)
- Two-finger: pinch-zoom + pan
- TouchActions bar: Done, Cancel, Perp toggle, Undo, Redo, Delete

### Custom Event System (Touch)
```
TouchActions component → dispatches CustomEvent('touch-action', { detail: action })
Tools → listen via window.addEventListener('touch-action', handler)
Actions: 'finish', 'cancel', 'toggle-perpendicular'
```

## Snap System

| Type | Module | Trigger |
|------|--------|---------|
| Grid snap | snap.ts | Always (when snapEnabled) |
| Surface snap | snap.ts | Raycast hit on mesh |
| Corner snap | snap.ts | Near bounding box corner |
| Edge snap | snap.ts | Near bounding box edge midpoint |
| Face snap | snap.ts | Face center with outward normal |
| Endpoint snap | endpointSnap.ts | Near existing geometry endpoints |
| Perpendicular | Tool-level | Constrain to nearest axis |

## CSG Engine

Built-in BSP-tree implementation (`engine/csg.ts`):

```
csgUnion(geomA, matrixA, geomB, matrixB) → BufferGeometry
csgSubtract(geomA, matrixA, geomB, matrixB) → BufferGeometry
csgIntersect(geomA, matrixA, geomB, matrixB) → BufferGeometry
```

- Converts BufferGeometry → CSG polygons (BSP tree)
- Performs boolean operation
- Converts back to BufferGeometry (positions + normals)
- Result stored as CSGObject (flat vertex/normal arrays)

## Data Flow

1. User interacts with 3D workspace (click/touch)
2. Tool processes interaction → calls store action
3. Zustand store updates scene state (Immer draft)
4. History snapshot pushed (undo/redo)
5. React re-renders affected mesh components
6. On save → serialize store.scene to JSON → Supabase JSONB

## Security Model

- Supabase Auth handles sessions/JWT
- RLS policies enforce row-level access
- No custom backend security code needed
- Public sharing via `share_slug IS NOT NULL` policy

## Future Expansion

When enterprise features are needed:

```
Frontend → Supabase (auth, storage, realtime)
         → Spring Boot (batch jobs, AI, billing, integrations)
```

Add Spring Boot only for logic that Supabase edge functions can't handle.
