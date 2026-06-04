'use client';

import { useMode } from '../ModeContext';
import { ModeType } from '../types';

const MODES: { id: ModeType; label: string; icon: string; color: string }[] = [
  { id: 'preschool', label: 'Preschool', icon: '🎨', color: '#FF6B9D' },
  { id: 'school', label: 'School', icon: '🏫', color: '#4CAF50' },
  { id: 'student', label: 'Student', icon: '🎓', color: '#2196F3' },
  { id: 'pro', label: 'Pro', icon: '💼', color: '#9C27B0' },
];

export function ModeSwitcher() {
  const { currentMode, setMode } = useMode();

  return (
    <div className="flex items-center gap-0.5 bg-[#141414] border border-[#2e2e2e] rounded-md p-0.5">
      {MODES.map((mode) => (
        <button
          key={mode.id}
          onClick={() => setMode(mode.id)}
          className={`flex items-center gap-1 px-2 md:px-3 py-1.5 rounded text-xs font-medium transition-all min-h-[36px] ${
            currentMode === mode.id
              ? 'bg-[#2a2a2a] text-white shadow'
              : 'text-[#555] hover:text-[#aaa]'
          }`}
        >
          <span className="text-sm">{mode.icon}</span>
          <span className="hidden md:inline">{mode.label}</span>
        </button>
      ))}
    </div>
  );
}
