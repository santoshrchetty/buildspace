'use client';

import { useState } from 'react';

const PALETTES: { name: string; emoji: string; colors: string[] }[] = [
  { name: 'candy', emoji: '🍬', colors: ['#FF6B9D', '#FF8A65', '#FFD54F', '#81C784', '#4FC3F7', '#BA68C8'] },
  { name: 'nature', emoji: '🌿', colors: ['#2E7D32', '#8D6E63', '#4FC3F7', '#FFF176', '#EF5350', '#FFFFFF'] },
  { name: 'ocean', emoji: '🌊', colors: ['#0288D1', '#4FC3F7', '#80DEEA', '#B2EBF2', '#E0F7FA', '#FFD54F'] },
  { name: 'house', emoji: '🏠', colors: ['#FFCC80', '#5D4037', '#81D4FA', '#D84315', '#C62828', '#66BB6A'] },
];

interface ColorPanelProps {
  activeColor: string | null;
  onColorSelect: (color: string) => void;
}

export function ColorPanel({ activeColor, onColorSelect }: ColorPanelProps) {
  const [expanded, setExpanded] = useState(true);

  return (
    <div className="absolute left-4 top-1/2 -translate-y-1/2 z-20">
      {expanded ? (
        <div className="bg-white/95 backdrop-blur-sm rounded-3xl p-3 shadow-2xl border-2 border-yellow-200 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            {activeColor && (
              <div className="flex items-center gap-1">
                <span className="text-lg">🖌️</span>
                <div className="w-5 h-5 rounded-full border-2 border-white shadow" style={{ backgroundColor: activeColor }} />
              </div>
            )}
            <button
              onClick={() => setExpanded(false)}
              className="text-xs text-gray-400 hover:text-gray-600 ml-auto"
            >
              ✕
            </button>
          </div>
          {PALETTES.map((palette) => (
            <div key={palette.name} className="flex gap-1.5 items-center">
              <span className="text-sm w-5">{palette.emoji}</span>
              <div className="flex gap-1.5">
                {palette.colors.map((color) => (
                  <button
                    key={color}
                    onClick={() => onColorSelect(color)}
                    className={`w-8 h-8 rounded-full transition-transform hover:scale-110 active:scale-90 ${
                      activeColor === color ? 'ring-3 ring-offset-2 ring-pink-400 scale-110' : ''
                    }`}
                    style={{ backgroundColor: color, border: '2px solid white', boxShadow: '0 2px 4px rgba(0,0,0,0.2)' }}
                  />
                ))}
              </div>
            </div>
          ))}
          <div className="text-[10px] text-center text-gray-400 mt-1">
            {activeColor ? '🖌️ Tap object to paint' : 'Pick a color'}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {PALETTES.map((palette) => (
            <div key={palette.name} className="relative group">
              <button
                onClick={() => setExpanded(true)}
                className="w-10 h-10 rounded-full bg-white/90 shadow-md border-2 border-yellow-200 flex items-center justify-center hover:scale-110 active:scale-95 transition-transform"
              >
                <span className="text-lg">{palette.emoji}</span>
              </button>
              <div className="absolute left-full ml-2 top-1/2 -translate-y-1/2 px-2 py-1 bg-black/80 text-white text-xs rounded whitespace-nowrap pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity">
                {palette.name}
              </div>
            </div>
          ))}
          {activeColor && (
            <div className="w-10 h-10 rounded-full border-3 border-white shadow-lg" style={{ backgroundColor: activeColor }} />
          )}
        </div>
      )}
    </div>
  );
}
