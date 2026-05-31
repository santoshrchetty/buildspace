'use client';

import type { PreschoolShapeDef } from './StoryPicker';

interface ObjectTrayProps {
  shapes: PreschoolShapeDef[];
  onSelect: (shape: PreschoolShapeDef) => void;
  selected: string | null;
}

export function ObjectTray({ shapes, onSelect, selected }: ObjectTrayProps) {
  return (
    <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20">
      <div className="flex gap-3 bg-white/90 backdrop-blur-sm rounded-full px-6 py-3 shadow-xl border-2 border-pink-200">
        {shapes.map((shape) => (
          <button
            key={shape.id}
            onClick={() => onSelect(shape)}
            className={`w-14 h-14 rounded-2xl flex flex-col items-center justify-center gap-0.5 transition-all duration-200 ${
              selected === shape.id
                ? 'scale-110 bg-pink-100 ring-4 ring-pink-300 shadow-lg'
                : 'bg-gray-50 hover:bg-gray-100 hover:scale-105 active:scale-95'
            }`}
          >
            <span className="text-2xl">{shape.emoji}</span>
            <span className="text-[10px] font-bold text-gray-600">{shape.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
