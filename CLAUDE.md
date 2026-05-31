@AGENTS.md

# RoomCraft — Session Context

## Project Summary
Lightweight browser-based SketchUp alternative for interior design. Next.js 16 + React Three Fiber + Zustand + Supabase.

## What's Implemented (Phase 1)

### Infrastructure
- Supabase client, auth service, project CRUD service, storage service
- Zustand + Immer store with undo/redo (50 entries)
- Docker setup
- Full TypeScript types (scene, objects, materials, camera, database)

### 3D Workspace
- Canvas with orthographic/perspective camera
- 8 view presets, infinite grid, axis helper, scene lights
- Object renderers: WallMesh, FloorMesh, PrimitiveMesh, ProfileMesh, CSGMesh

### Tools (25 total)
- **Selection/Transform:** Select, Move (face arrows + surface-to-surface snap), Rotate, Pan, Copy (with 1-9 array), Push/Pull
- **Drawing:** Wall (perpendicular), SimpleLine (2-point), Polyline/Polygon, Arc, Circle, Rectangle, Room (walls + floor)
- **Modification:** Trim (works on circles too — converts to polyline), Extrude (drag-to-height), Boolean Join/Cut (CSG/BSP), Offset
- **Creation:** Floor, Object (box/cylinder/sphere/plane), Face (auto-detect closed region), Create Shape (pick edges clockwise), Door, Window
- **Utility:** Measure

### Engine
- Snap system (grid, corner, edge, surface, anchors)
- Endpoint snapping (shared across line/polyline/wall tools)
- CSG engine (BSP tree — union, subtract, intersect)
- Face finder (planar graph cycle detection)

### UI
- Toolbar with 25 tools + tooltips + shortcuts
- View controls (8 presets)
- Dimension panel (position/rotation/scale + type-specific fields including door/window)
- Keyboard shortcuts

## What's NOT Done Yet
1. Auth UI (login/signup pages, guards)
2. Dashboard/Projects page (list, create, delete)
3. Save/Load wiring (store ↔ Supabase)
4. Sharing UI (toggle + public viewer)
5. Material editor (assign colors/textures)
6. File upload UI (textures/models)
7. CAD import (DXF parsing)

## Key Decisions
- Scene data is frontend-owned JSONB blob — Supabase never parses it
- Clockwise winding for Create Shape tool
- Circles convert to polylines when trimmed
- Endpoint snap radius: 0.4m
- Grid snap increment: 0.25m

## Action Plan — Interior Tools (Phase 1B)

### Priority 1 — Core Interior Drawing ✅ DONE
1. ~~Door/Window tool~~
2. ~~Room tool~~
3. ~~Copy/Array tool~~
4. ~~Offset tool~~
5. ~~Push/Pull~~

### Priority 2 — Precision & Productivity
6. **Dimension labels** — click two points to place persistent measurement annotation
7. **Midpoint snap** — extend endpoint snapping to include edge midpoints
8. **Mirror tool** — flip object across X or Z axis
9. **Guide lines** — temporary construction lines for alignment (not part of geometry)
10. **Paint bucket** — click faces to assign material from a palette

### Priority 3 — Advanced Modeling
11. **Fillet/Chamfer** — select a corner, specify radius, rounds/bevels it
12. **Follow path (Sweep)** — pick a profile + path, extrudes profile along path
13. **Section plane** — movable cutting plane to see inside model
14. **Component/Group** — group objects into reusable components
15. **2D/3D toggle** — seamless switch between flat floor plan and 3D perspective

### Priority 4 — Platform Features (Phase 1 completion)
16. Auth UI (login/signup pages, guards)
17. Dashboard/Projects page (list, create, delete)
18. Save/Load wiring (store ↔ Supabase)
19. Sharing UI (toggle + public viewer)
20. Material editor panel
21. File upload UI (textures/models)
22. CAD import (DXF parsing)

### Implementation Order
```
Week 1: Door/Window, Room tool
Week 2: Copy/Array, Offset, Push/Pull
Week 3: Dimension labels, Midpoint snap, Mirror, Guide lines
Week 4: Paint bucket, Fillet, Follow path
Week 5: Auth UI, Dashboard, Save/Load
Week 6: Sharing, Material editor, File upload, DXF import
```

---

## File Structure Reference
```
frontend/src/
├── app/page.tsx              — Main editor page
├── components/               — Toolbar, ViewControls, DimensionPanel
├── workspace/
│   ├── Workspace.tsx         — Canvas + camera + grid
│   ├── SceneObjects.tsx      — Renders all objects
│   ├── SceneLights.tsx       — Renders lights
│   ├── objects/              — WallMesh, FloorMesh, PrimitiveMesh, ProfileMesh, CSGMesh
│   └── tools/                — All 19 tool components + ToolHandler
├── engine/
│   ├── snap.ts               — Raycasting + snap logic + anchors
│   ├── endpointSnap.ts       — 2D endpoint snapping
│   ├── csg.ts                — BSP-tree CSG operations
│   └── faceFinder.ts         — Planar graph face detection
├── store/editor.store.ts     — Zustand state
├── services/                 — Supabase auth, projects, storage
├── types/                    — All TypeScript interfaces
├── constants/                — Editor settings, toolbar, shortcuts, units
└── hooks/useKeyboardShortcuts.ts
```
