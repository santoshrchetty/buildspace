# RoomCraft Architecture

**Last Updated:** 2025-06
**Version:** 0.4.0

---

## 1. Architectural Philosophy

RoomCraft follows a **parametric BIM-style architecture** where the source of truth is always the parametric object, never the mesh.

```
Architectural Layer    — Walls, Rooms, Doors, Windows, Furniture
        ↓
Relationship Layer     — WallJunctions, Constraints, Connections
        ↓
Geometry Layer         — Vertices, Edges, Faces, Mesh Generation
        ↓
Rendering Layer        — Three.js scene graph (derived, not owned)
```

**Core rule:** Geometry is generated from parametric objects. Parametric objects are never derived from geometry.

---

## 2. System Overview

```
┌────────────────────────────────────────────────────────────┐
│                        Browser / Tablet                      │
│                                                              │
│  ┌──────────────────────────────────────────────────────┐   │
│  │              Next.js Frontend (:3000)                  │   │
│  │                                                        │   │
│  │  ┌──────────┐  ┌───────────┐  ┌──────────────────┐   │   │
│  │  │  Pages   │  │  Zustand  │  │  Three.js Engine  │   │   │
│  │  │  (app/)  │  │  (store/) │  │  (workspace/)     │   │   │
│  │  └────┬─────┘  └─────┬─────┘  └────────┬──────────┘   │   │
│  │       │               │                  │              │   │
│  │  ┌────▼───────────────▼──────────────────▼───────────┐ │   │
│  │  │                  Engine Layer                       │ │   │
│  │  │  snap · endpointSnap · wallJunctions · faceFinder  │ │   │
│  │  │  csg · bvhCsg · inferenceLines · profile2d         │ │   │
│  │  └───────────────────────────────────────────────────┘ │   │
│  │                                                         │   │
│  │  ┌─────────────────────────────────────────────────┐   │   │
│  │  │              UI Layer                            │   │   │
│  │  │  Toolbar · ViewControls · DimensionPanel · Touch │   │   │
│  │  │  OutlinerPanel · SecondaryToolbar · PlanePicker  │   │   │
│  │  └─────────────────────────────────────────────────┘   │   │
│  └────────────────────────────────────────────────────────┘   │
└──────────────────────────────┬─────────────────────────────────┘
                               │ Supabase Client SDK
                               ▼
┌─────────────────────────────────────────────────────────────┐
│                         Supabase                             │
│  ┌──────────┐  ┌──────────────┐  ┌───────────────┐         │
│  │   Auth   │  │  PostgreSQL  │  │    Storage    │         │
│  │          │  │    (JSONB)   │  │  (S3-compat)  │         │
│  └──────────┘  └──────────────┘  └───────────────┘         │
└─────────────────────────────────────────────────────────────┘
```

---

## 3. Frontend Modules

| Directory | Responsibility |
|-----------|---------------|
| `app/` | Next.js pages and routing |
| `components/` | UI: Toolbar, ViewControls, DimensionPanel, OutlinerPanel, TouchActions |
| `workspace/` | Three.js 3D editor canvas, tools, object renderers |
| `engine/` | Geometry computation: snap, CSG, junctions, inference, face detection |
| `services/` | Supabase client (auth, DB, storage) |
| `store/` | Zustand + Immer state management |
| `hooks/` | useKeyboardShortcuts |
| `constants/` | Editor settings, tool definitions, units |
| `types/` | TypeScript interfaces for all data |
| `modes/` | Mode system (Pro, Student, School, Preschool) |

---

## 4. Parametric Object Model

### Object Types

| Type | Interface | Description |
|------|-----------|-------------|
| `wall` | `WallObject` | Centerline (start/end) + height + thickness + junctionIds |
| `floor` | `FloorObject` | Polygon points array |
| `box/cylinder/sphere/plane` | `PrimitiveObject` | Parametric dimensions |
| `profile` | `ProfileObject` | Polygon/circle/arc/rectangle, open/closed, extrudable |
| `csg` | `CSGObject` | Raw vertices/normals from boolean operations |
| `door/window/sliding-door` | `OpeningObject` | wallId + t (0-1 along wall) + width/height/sillHeight |
| `furniture` | `FurnitureObject` | Model URL + category |

### WallObject (extended)

```typescript
interface WallObject extends BaseObject {
  type: 'wall';
  start: [number, number];      // XZ centerline start
  end: [number, number];        // XZ centerline end
  height: number;
  thickness: number;
  junctionIds?: string[];       // IDs of WallJunction nodes along this wall
}
```

### WallJunction (relationship entity)

```typescript
interface WallJunction {
  id: string;
  position: [number, number];   // XZ world position of the junction
  type: 'T' | 'CORNER' | 'CROSS' | 'OVERLAP' | 'END';
  wallIds: string[];            // walls meeting at this junction
  tolerance: number;            // snap tolerance used during resolution
  resolved: boolean;            // geometry generation status
}
```

**Junction types:**

```
CORNER:              T junction:           CROSS:
────────             ────────────          ────|────
        |                  |               ────+────
        |                  |                   |
```

---

## 5. Wall Junction System

### Architecture

The junction system follows the **detect relationship → store relationship → generate geometry** pattern. Walls are never permanently split.

```
Wall A + Wall B added to scene
          ↓
resolveWallJunctions(walls)
          ↓
Detect: endpoint–endpoint → CORNER
        endpoint on body  → T
        body crossing     → CROSS
        collinear bodies  → OVERLAP
          ↓
Merge spatially coincident junctions
          ↓
Store WallJunction[] in scene.junctions
Write junctionIds[] back to each WallObject
          ↓
WallMesh reads junctions → computeWallTrim()
          ↓
BoxGeometry shortened + midpoint offset
```

### Engine: `engine/wallJunctions.ts`

```typescript
resolveWallJunctions(walls: WallObject[], tolerance?: number): JunctionResolution
computeWallTrim(wall, junction, allWalls): { trimStart: number, trimEnd: number }
computeTrimmedWallSegment(wall, junctions): { start: Pt, end: Pt }
```

### Auto-update lifecycle

Triggered automatically via store hooks:

```
addObject(wall)      → recomputeJunctions()
updateObject(wall)   → recomputeJunctions()
deleteObject(wall)   → recomputeJunctions()
undo/redo            → restore junctions from history snapshot
setProject()         → recomputeJunctions() on load
```

### Junction-aware WallMesh

`WallMesh` reads `junctions` from the store, computes per-wall trim amounts at CORNER/T junctions, shortens the `BoxGeometry` length, and shifts the mesh midpoint. Walls no longer visually overlap at connections.

---

## 6. Snap System

### 2D Snap (`engine/endpointSnap.ts`)

Priority chain — highest priority wins:

| Priority | Type | Radius | Visual | Color |
|---|---|---|---|---|
| 0 | Intersection | 0.45m | Rotated square | Red `#e11d48` |
| 1 | Endpoint | 0.40m | Circle | Green `#22c55e` |
| 2 | Midpoint | 0.35m | Diamond (4-sided ring) | Amber `#f59e0b` |
| 3 | On-edge | 0.25m | Triangle | Blue `#3b82f6` |

```typescript
snapTo2D(point, objects, excludeIds?): Snap2DResult | null
// Returns { point: [x,z], type: 'intersection'|'endpoint'|'midpoint'|'edge' }
```

Edge collection is plane-aware — works on XZ, XY, and YZ drawing planes.

### 3D Snap (`engine/snap.ts`)

Raycast-based: surface → corner → edge (bounding box). Used by Move tool and 3D placement.

### Inference Lines (`engine/inferenceLines.ts`)

Dotted axis-aligned guide lines when cursor aligns with existing scene vertices:

| Axis | Condition | Color |
|---|---|---|
| X (horizontal) | `|nz| < sin(5°)` | Red |
| Z (vertical) | `|nx| < sin(5°)` | Green |
| 45° diagonal | `dot > cos(5°)` | Blue |

```typescript
computeInferenceLines(cursor, objects, fromPoint): InferenceLine[]
```

Rendered via `workspace/InferenceLines.tsx`. Shown in LineTool, SimpleLineTool, WallTool when not snapping.

---

## 7. Face Detection System (`engine/faceFinder.ts`)

Detects closed regions formed by intersecting 2D geometry using a planar graph traversal:

```
Collect all 2D edges from scene objects
        ↓
Split edges at all intersection points
        ↓
Build planar graph (nodes + directed half-edges)
        ↓
From seed point: trace minimal enclosing cycle
using "always turn CW" traversal
        ↓
Verify seed is inside polygon → return face polygon
```

### Auto-face creation

`tryAutoFace(objects, newPoints, closed)` — called from `LineTool.finishProfile()` and `RectangleTool.createRectangle()`:

- Generates extra edges from the newly drawn polygon
- Tests multiple seed points (centroid + edge midpoints)
- Deduplicates against existing closed profiles using rotation-invariant polygon key
- Returns `Pt[][]` — array of face polygons to create as `ProfileObject`

---

## 8. CSG Engine

### BSP-tree (`engine/csg.ts`)

```
csgUnion(geomA, matA, geomB, matB)     → BufferGeometry
csgSubtract(geomA, matA, geomB, matB)  → BufferGeometry
csgIntersect(geomA, matA, geomB, matB) → BufferGeometry
```

### BVH-accelerated (`engine/bvhCsg.ts`)

Used for chamfer/fillet operations — faster for complex geometry.

### 2D Boolean (`engine/boolean2d.ts`)

```
boolean2DUnion(subject, clip)        → Boolean2DResult[]
boolean2DDifference(subject, clip)   → Boolean2DResult[]
boolean2DIntersection(subject, clip) → Boolean2DResult[]
```

Uses `polygon-clipping` library on XZ plane profiles.

---

## 9. Object Rendering Pipeline

```
SceneObjects.tsx
    │
    ├── 'wall'          → WallMesh (junction-aware BoxGeometry trim)
    ├── 'floor'         → FloorMesh (ShapeGeometry from polygon)
    ├── 'box/...'       → PrimitiveMesh (parametric geometry)
    ├── 'profile'
    │   ├── open + flat → TubeGeometry (visible line)
    │   ├── closed flat → ShapeGeometry (filled)
    │   └── extruded    → ExtrudeGeometry (3D solid)
    ├── 'csg'           → CSGMesh (raw vertex/normal buffers)
    └── 'door/window'   → OpeningMesh (host wall + opening geometry)
```

---

## 10. Store Architecture

```
EditorState {
  // Project metadata
  projectId, projectName, isDirty

  // Scene (serializable JSONB)
  scene: {
    camera, objects[], materials[], lights[], settings, junctions[]
  }

  // Junction cache (derived from walls, kept in sync)
  junctions: WallJunction[]
  resolveJunctions: () => void

  // Selection & tools
  selectedIds[], selectedId, activeTool

  // Undo/redo (50-entry cap)
  history[], historyIndex
  // Each HistoryEntry includes junctions[]

  // Actions
  addObject, updateObject, updateObjectSilent, commitHistory
  deleteObject, addMaterial, addLight
  updateSettings, updateCamera
  select, selectMultiple, selectAll, setTool
  undo, redo
  setProject, setDirty, getSceneData, resolveJunctions
}
```

**Key rules:**
- Store ONLY serializable plain data — no Three.js instances
- `recomputeJunctions()` called internally on every wall lifecycle event
- History snapshots include `junctions[]` for correct undo/redo
- `scene.junctions` and `state.junctions` are always kept in sync

---

## 11. Tool Architecture

```
ToolHandler (switch on activeTool)
    │
    ├── Drawing Tools
    │   ├── WallTool          → WallObject + inference lines + snap
    │   ├── SimpleLineTool    → ProfileObject (2-point, chaining)
    │   ├── LineTool          → ProfileObject (multi-point) + auto-face
    │   ├── ArcTool           → ProfileObject (arc)
    │   ├── CircleTool        → ProfileObject (circle)
    │   ├── RectangleTool     → ProfileObject (rectangle) + auto-face
    │   ├── FloorTool         → FloorObject
    │   └── ObjectTool        → PrimitiveObject
    │
    ├── Modification Tools
    │   ├── MoveTool          → Axis arrows + surface-to-surface snap
    │   ├── RotateTool        → Y-axis rotation drag
    │   ├── TrimTool          → Proximity edge trimming (walls + profiles)
    │   ├── ExtrudeTool       → Set extrudeHeight (auto-closes open lines)
    │   ├── PushPullTool      → Face hover → drag → extrude/pocket CSGObject
    │   ├── BooleanTool       → CSG union/subtract → CSGObject
    │   ├── FilletChamferTool → Edge fillet/chamfer via BVH CSG
    │   ├── OffsetTool        → Parallel offset of profiles
    │   └── ExtendTool        → Extend line to boundary
    │
    ├── Architectural Tools
    │   ├── DoorWindowTool    → OpeningObject on WallObject
    │   ├── RoomTool          → Closed wall loop
    │   ├── WallTrimTool      → Wall-specific trim at intersections
    │   └── KitchenTool       → Cabinet placement
    │
    └── Utility Tools
        ├── SelectTool        → Click + drag-box selection + paste
        ├── CopyTool          → Duplicate + array
        ├── MeasureTool       → Distance display
        ├── FaceTool          → Face from closed region
        ├── FaceJoinTool      → Merge coplanar CSG faces
        ├── CreateShapeTool   → Shape from edges
        └── ImportImageTool   → Reference image placement
```

---

## 12. Interaction Model

### Desktop
- Left-click: tool action
- Middle-click: orbit
- Right-click: orbit
- Scroll: zoom
- Keyboard shortcuts for all tools

### Tablet/Touch
- Single tap: tool action
- One-finger drag: orbit (or pan in Pan mode)
- Two-finger: pinch-zoom + pan
- TouchActions bar: Done, Cancel, Undo, Redo, Delete

### Touch Event System
```
TouchActions component
    → dispatches CustomEvent('touch-action', { detail: action })
Tools
    → listen via window.addEventListener('touch-action', handler)
Actions: 'finish', 'cancel', 'toggle-perpendicular'
```

---

## 13. Data Flow

```
User interaction (click/touch/keyboard)
        ↓
Tool processes event → computes geometry
        ↓
store.addObject() / store.updateObject()
        ↓
[if wall] recomputeJunctions(state)
        ↓
pushHistory(state) — snapshot including junctions
        ↓
Zustand notifies React subscribers
        ↓
WallMesh / ProfileMesh / CSGMesh re-renders
        ↓
On save → JSON.stringify(scene) → Supabase JSONB
```

---

## 14. Mode System (`modes/`)

| Mode | Target User | Features |
|------|-------------|---------|
| Pro | Architects/designers | All tools, all features |
| Student | Students | Core tools, educational hints |
| School | Classroom | Simplified toolset |
| Preschool | Children | Drag-and-drop objects, auto-rotate camera |

Mode gates tools via `ToolGuard` component and `config.ui.*` flags.

---

## 15. Security Model

- Supabase Auth handles sessions/JWT
- RLS policies enforce row-level access per `owner_id`
- Scene JSONB is opaque to Supabase — never parsed server-side
- Public sharing via `share_slug IS NOT NULL` RLS policy

---

## 16. Next Steps — Implementation Roadmap

See `SPEC.md` Section 17 for full detail. Summary:

### Phase 2A — Geometry Quality (next)
1. **WallMeshGenerator** — proper miter corner geometry using polygon outline + ExtrudeGeometry, replacing BoxGeometry approach
2. **Edge splitting service** — `splitEdge(edge, position)` for door/window placement, vertex editing, boolean cleanup
3. **RoomObject** — derived from closed wall loops via `faceFinder`, stores `boundaryWallIds[]` + area

### Phase 2B — UI Completeness
4. **Material assignment UI** — color picker + material slot in DimensionPanel
5. **Auto-save** — debounced save to Supabase when `isDirty`
6. **Auth UI** — login/signup pages wired to auth.service.ts

### Phase 2C — Advanced Modeling
7. **Vertex editing tool** — grab/move individual profile vertices
8. **Scale tool** — interactive drag-to-scale gizmo
9. **Event bus** — `WallMoved → JunctionResolver → RoomUpdater → EstimatorUpdater`
10. **Spatial indexing** — QuadTree for snap/trim/face-find at scale
