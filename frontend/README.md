# RoomCraft Frontend

Next.js 16 + React Three Fiber browser-based 3D room planner.

## Setup

```bash
npm install
npm run dev
```

## Structure

```
src/
├── app/          Pages and routing
├── components/   Reusable UI components
├── workspace/    Three.js 3D editor
├── engine/       3D geometry/material helpers
├── services/     Backend API client
├── store/        Zustand state management
├── hooks/        Custom React hooks
├── utils/        Generic utilities
└── types/        TypeScript definitions
```

## Scripts

- `npm run dev` — development server
- `npm run build` — production build
- `npm run lint` — ESLint
