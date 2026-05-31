# RoomCraft

Cloud-based browser 3D workspace and room planning application. Works on desktop and tablet.

## Features

### Drawing Tools
- **2-Line** — Chaining perpendicular lines with endpoint snapping
- **Polyline** — Multi-point open/closed polygons
- **Arc** — Center, radius, sweep angle
- **Circle** — Center + radius
- **Rectangle** — Two-corner
- **Wall** — Perpendicular walls with height/thickness

### Modification Tools
- **Move** — Face arrows (axis-constrained) + surface-to-surface snap
- **Rotate** — Rotate selected objects
- **Trim** — Cut edges at intersections (works on all shapes)
- **Extrude** — Pull profiles into 3D solids
- **Join** — CSG union of two objects
- **Cut** — CSG subtract

### Workspace
- Isometric default view (orthographic)
- 7 preset views (Top/Front/Back/Left/Right/Bottom/Iso) + Perspective
- XYZ axis helper
- Infinite grid with snap
- Dimension panel for precise manual input
- Undo/Redo (50 steps)
- Tablet/touch support with action bar

### Object Types
- Walls, Floors, Primitives (Box/Cylinder/Sphere/Plane)
- Profiles (Polygon/Circle/Arc/Rectangle) — flat or extruded
- CSG results (boolean operations)

## Structure

```
interior-design-app/
├── frontend/     Next.js + Three.js + Supabase (port 3000)
├── supabase/     Database schema & RLS policies
├── docker/       Container configs
└── docs/         Spec, API, Architecture
```

## Quick Start

### 1. Supabase Setup

1. Create a project at [supabase.com](https://supabase.com)
2. Run `supabase/schema.sql` in the SQL Editor
3. Copy your project URL and anon key

### 2. Frontend

```bash
cd frontend
cp .env.local.example .env.local   # Add your Supabase keys
npm install
npm run dev
```

### 3. Docker

```bash
cd docker
SUPABASE_URL=xxx SUPABASE_ANON_KEY=xxx docker-compose up
```

## Keyboard Shortcuts

| Key | Tool |
|-----|------|
| V | Select |
| G | Move |
| R | Rotate |
| H | Pan |
| W | Wall |
| T | Trim |
| N | 2-Line |
| L | Polyline |
| A | Arc |
| C | Circle |
| B | Rectangle |
| E | Extrude |
| J | Join |
| X | Cut |
| F | Floor |
| O | Object |
| M | Measure |
| Ctrl+Z | Undo |
| Ctrl+Shift+Z | Redo |
| Delete | Delete selected |
| Escape | Cancel / Select tool |

## Documentation

- [Technical Spec](docs/SPEC.md)
- [API Reference](docs/API.md)
- [Architecture](docs/ARCHITECTURE.md)

## Tech Stack

- Next.js 16 + React 19
- Three.js + React Three Fiber + Drei
- Zustand + Immer (state)
- Supabase (auth, DB, storage)
- Tailwind CSS 4
- lucide-react (icons)
- TypeScript 5
