'use client';

export interface Story {
  id: string;
  title: string;
  emoji: string;
  color: string;
  description: string;
  template: TemplateObject[];
  availableShapes: PreschoolShapeDef[];
}

export interface TemplateObject {
  shape: string;
  position: [number, number, number];
  scale?: [number, number, number];
  color: string;
  name: string;
}

export interface PreschoolShapeDef {
  id: string;
  emoji: string;
  label: string;
  type: string;
  dimensions: any;
  color: string;
}

export const STORIES: Story[] = [
  {
    id: 'house',
    title: 'Build a House',
    emoji: '🏡',
    color: '#FF6B9D',
    description: 'for the bunny',
    template: [
      { shape: 'floor', position: [0, 0, 0], scale: [4, 0.1, 4], color: '#66BB6A', name: 'Grass' },
    ],
    availableShapes: [
      { id: 'wall', emoji: '🧱', label: 'Wall', type: 'box', dimensions: { width: 2, height: 1.5, depth: 0.15 }, color: '#FFCC80' },
      { id: 'roof-flat', emoji: '⬜', label: 'Flat Roof', type: 'box', dimensions: { width: 2.3, height: 0.15, depth: 2.3 }, color: '#EF5350' },
      { id: 'roof-angled', emoji: '🔺', label: 'A-Roof', type: 'box', dimensions: { width: 1.5, height: 0.1, depth: 2.3 }, color: '#C62828' },
      { id: 'door', emoji: '🚪', label: 'Door', type: 'box', dimensions: { width: 0.5, height: 1, depth: 0.05 }, color: '#5D4037' },
      { id: 'window', emoji: '🪟', label: 'Window', type: 'box', dimensions: { width: 0.4, height: 0.4, depth: 0.05 }, color: '#4FC3F7' },
      { id: 'chimney', emoji: '🏭', label: 'Chimney', type: 'box', dimensions: { width: 0.3, height: 0.6, depth: 0.3 }, color: '#795548' },
      { id: 'tree', emoji: '🌳', label: 'Tree', type: 'sphere', dimensions: { radius: 0.5 }, color: '#66BB6A' },
    ],
  },
  {
    id: 'zoo',
    title: 'Create a Zoo',
    emoji: '🦁',
    color: '#FFD54F',
    description: 'with animals',
    template: [
      { shape: 'floor', position: [0, 0, 0], scale: [8, 0.1, 8], color: '#A5D6A7', name: 'Ground' },
      { shape: 'path', position: [0, 0.05, 0], scale: [1.5, 0.05, 8], color: '#BCAAA4', name: 'Path' },
    ],
    availableShapes: [
      { id: 'cage', emoji: '🏗️', label: 'Cage', type: 'box', dimensions: { width: 2, height: 1.2, depth: 2 }, color: '#78909C' },
      { id: 'lion', emoji: '🦁', label: 'Lion', type: 'sphere', dimensions: { radius: 0.35 }, color: '#FF8F00' },
      { id: 'elephant', emoji: '🐘', label: 'Elephant', type: 'sphere', dimensions: { radius: 0.5 }, color: '#78909C' },
      { id: 'giraffe', emoji: '🦒', label: 'Giraffe', type: 'cylinder', dimensions: { radius: 0.15, height: 1.5 }, color: '#FFD54F' },
      { id: 'pond', emoji: '💧', label: 'Pond', type: 'cylinder', dimensions: { radius: 1, height: 0.08 }, color: '#29B6F6' },
      { id: 'tree', emoji: '🌴', label: 'Palm', type: 'sphere', dimensions: { radius: 0.5 }, color: '#66BB6A' },
    ],
  },
  {
    id: 'space',
    title: 'Make a Rocket',
    emoji: '🚀',
    color: '#4FC3F7',
    description: 'to the moon',
    template: [
      { shape: 'floor', position: [0, 0, 0], scale: [5, 0.1, 5], color: '#37474F', name: 'Launch Pad' },
    ],
    availableShapes: [
      { id: 'rocket', emoji: '🚀', label: 'Rocket', type: 'cylinder', dimensions: { radius: 0.4, height: 2 }, color: '#E0E0E0' },
      { id: 'flame', emoji: '🔥', label: 'Flame', type: 'sphere', dimensions: { radius: 0.3 }, color: '#FF6F00' },
      { id: 'star', emoji: '⭐', label: 'Star', type: 'sphere', dimensions: { radius: 0.2 }, color: '#FFD54F' },
      { id: 'planet', emoji: '🪐', label: 'Planet', type: 'sphere', dimensions: { radius: 0.7 }, color: '#CE93D8' },
      { id: 'moon', emoji: '🌙', label: 'Moon', type: 'sphere', dimensions: { radius: 0.5 }, color: '#ECEFF1' },
      { id: 'astronaut', emoji: '👨‍🚀', label: 'Astro', type: 'sphere', dimensions: { radius: 0.3 }, color: '#FFFFFF' },
    ],
  },
  {
    id: 'farm',
    title: 'Build a Farm',
    emoji: '🐄',
    color: '#66BB6A',
    description: 'with animals',
    template: [
      { shape: 'floor', position: [0, 0, 0], scale: [8, 0.1, 8], color: '#81C784', name: 'Field' },
      { shape: 'tree-trunk', position: [-3.5, 0.4, -3], scale: [0.12, 0.8, 0.12], color: '#5D4037', name: 'Tree Trunk' },
      { shape: 'tree-top', position: [-3.5, 1.1, -3], scale: [0.5, 0.5, 0.5], color: '#388E3C', name: 'Tree Top' },
      { shape: 'tree-trunk', position: [3.5, 0.4, -3], scale: [0.12, 0.8, 0.12], color: '#5D4037', name: 'Tree Trunk' },
      { shape: 'tree-top', position: [3.5, 1.1, -3], scale: [0.5, 0.5, 0.5], color: '#388E3C', name: 'Tree Top' },
    ],
    availableShapes: [
      { id: 'barn', emoji: '🏠', label: 'Barn', type: 'box', dimensions: { width: 2, height: 1.5, depth: 1.5 }, color: '#C62828' },
      { id: 'cow', emoji: '🐄', label: 'Cow', type: 'sphere', dimensions: { radius: 0.3 }, color: '#FAFAFA' },
      { id: 'pig', emoji: '🐷', label: 'Pig', type: 'sphere', dimensions: { radius: 0.3 }, color: '#F8BBD0' },
      { id: 'chicken', emoji: '🐔', label: 'Chicken', type: 'sphere', dimensions: { radius: 0.2 }, color: '#FFD54F' },
      { id: 'fence', emoji: '🏗️', label: 'Fence', type: 'box', dimensions: { width: 2, height: 0.5, depth: 0.1 }, color: '#8D6E63' },
      { id: 'tractor', emoji: '🚜', label: 'Tractor', type: 'sphere', dimensions: { radius: 0.4 }, color: '#43A047' },
    ],
  },
  {
    id: 'free',
    title: 'Free Play',
    emoji: '✨',
    color: '#BA68C8',
    description: 'build anything',
    template: [
      { shape: 'floor', position: [0, 0, 0], scale: [5, 0.1, 5], color: '#E8F5E9', name: 'Ground' },
    ],
    availableShapes: [
      { id: 'cube', emoji: '🟦', label: 'Block', type: 'box', dimensions: { width: 1, height: 1, depth: 1 }, color: '#4FC3F7' },
      { id: 'cylinder', emoji: '🟫', label: 'Tube', type: 'cylinder', dimensions: { radius: 0.4, height: 1 }, color: '#8D6E63' },
      { id: 'sphere', emoji: '🟡', label: 'Ball', type: 'sphere', dimensions: { radius: 0.5 }, color: '#FFD54F' },
      { id: 'flat', emoji: '🟩', label: 'Flat', type: 'box', dimensions: { width: 1.5, height: 0.1, depth: 1.5 }, color: '#66BB6A' },
      { id: 'tall', emoji: '🏢', label: 'Tall', type: 'box', dimensions: { width: 0.5, height: 2, depth: 0.5 }, color: '#BA68C8' },
      { id: 'tiny', emoji: '🔴', label: 'Tiny', type: 'sphere', dimensions: { radius: 0.2 }, color: '#EF5350' },
    ],
  },
];

interface StoryPickerProps {
  visible: boolean;
  onSelect: (story: Story) => void;
}

export function StoryPicker({ visible, onSelect }: StoryPickerProps) {
  if (!visible) return null;

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-gradient-to-b from-sky-200 to-green-100">
      <div className="flex flex-col items-center gap-6">
        <h1 className="text-3xl font-bold text-gray-700">What shall we build? 🎉</h1>
        <div className="flex gap-4 flex-wrap justify-center max-w-lg">
          {STORIES.map((story) => (
            <button
              key={story.id}
              onClick={() => onSelect(story)}
              className="w-32 h-36 rounded-3xl flex flex-col items-center justify-center gap-2 shadow-lg hover:scale-105 active:scale-95 transition-transform border-4 border-white"
              style={{ backgroundColor: story.color + '33' }}
            >
              <span className="text-4xl">{story.emoji}</span>
              <span className="text-sm font-bold text-gray-700">{story.title}</span>
              <span className="text-[10px] text-gray-500">{story.description}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
