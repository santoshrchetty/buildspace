'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { ObjectTray } from './ObjectTray';
import { ColorPanel } from './ColorPanel';
import { Companion } from './Companion';
import { StoryPicker, STORIES, type Story, type PreschoolShapeDef } from './StoryPicker';
import { useEditorStore } from '@/store';
import { v4 as uuid } from 'uuid';
import type { PrimitiveObject } from '@/types';

// Auto-save key
const AUTOSAVE_KEY = 'buildspace-preschool-autosave';

// Story-specific snap positions that guide building in logical order
const STORY_SNAP_POSITIONS: Record<string, [number, number, number][]> = {
  house: [
    // Roof flat on top (above walls: wall height 1.5, center at 0.75, top at 1.5)
    [0, 1.55, 0],
    // Door on front wall
    [0, 0.5, 1.1],
    // Windows on left and right walls
    [-1.1, 0.9, 0],
    [1.1, 0.9, 0],
    // Chimney on roof
    [0.5, 2.1, 0],
    // Trees outside
    [2.5, 0.5, 1.5],
    [-2.5, 0.5, -1.5],
  ],
  zoo: [
    // Animals placed inside cages
    [-2.5, 0.4, -2.5],
    [2.5, 0.4, -2.5],
    [-2.5, 0.4, 2.5],
    [2.5, 0.4, 2.5],
    // Pond center
    [0, 0.05, 0],
    // Trees
    [-3.5, 0.5, 0],
    [3.5, 0.5, 0],
    [0, 0.5, 3.5],
  ],
  space: [
    // Rocket body (bottom to top)
    [0, 1, 0],
    [0, 2.5, 0],
    // Nose cone
    [0, 3.5, 0],
    // Fins
    [-0.5, 0.4, 0],
    [0.5, 0.4, 0],
    [0, 0.4, -0.5],
    // Flame
    [0, -0.2, 0],
    // Stars around
    [2, 2, 2],
    [-2, 3, -1],
    [1.5, 3.5, -2],
    // Planet
    [-3, 2, 2],
    [3, 1.5, -2],
  ],
  farm: [
    // Animals near barn
    [-1, 0.25, 0],
    [1, 0.25, 0],
    [0, 0.2, 1],
    // Fence line
    [-2, 0.25, 1.5],
    [0, 0.25, 1.5],
    [2, 0.25, 1.5],
    // Hay bales
    [2, 0.2, -1],
    [-2, 0.2, -1],
    // Tractor
    [-2, 0.35, 0],
    // More animals
    [1, 0.2, 2],
    [-1, 0.2, 2],
    [0, 0.25, -1],
  ],
  free: [
    [0, 0.5, 0], [1.5, 0.5, 0], [-1.5, 0.5, 0],
    [0, 0.5, 1.5], [1.5, 0.5, 1.5], [-1.5, 0.5, 1.5],
    [0, 0.5, -1.5], [1.5, 0.5, -1.5], [-1.5, 0.5, -1.5],
    [0, 1.5, 0], [1.5, 1.5, 0], [-1.5, 1.5, 0],
  ],
};

export function PreschoolWorkspace() {
  const [story, setStory] = useState<Story | null>(null);
  const [activeColor, setActiveColor] = useState<string | null>(null);
  const [event, setEvent] = useState<'welcome' | 'place' | 'color' | 'delete' | 'milestone'>('welcome');
  const placedCount = useRef(0);

  const objects = useEditorStore((s) => s.scene.objects);
  const addObject = useEditorStore((s) => s.addObject);
  const deleteObject = useEditorStore((s) => s.deleteObject);
  const selectedId = useEditorStore((s) => s.selectedId);
  const updateObject = useEditorStore((s) => s.updateObject);
  const undo = useEditorStore((s) => s.undo);

  // Auto-save every 3 seconds when objects change
  useEffect(() => {
    if (!story) return;
    const timer = setTimeout(() => {
      const scene = useEditorStore.getState().getSceneData();
      localStorage.setItem(AUTOSAVE_KEY, JSON.stringify({ storyId: story.id, scene }));
    }, 3000);
    return () => clearTimeout(timer);
  }, [objects, story]);

  // Load autosave on mount
  const restoredRef = useRef(false);
  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    try {
      const saved = localStorage.getItem(AUTOSAVE_KEY);
      if (!saved) return;
      const { storyId, scene } = JSON.parse(saved);
      const currentObjects = useEditorStore.getState().scene.objects;
      if (scene?.objects?.length > 0 && currentObjects.length === 0) {
        for (const obj of scene.objects) {
          addObject({ ...obj, id: uuid() });
        }
        const matchedStory = STORIES.find(s => s.id === storyId);
        if (matchedStory) setStory(matchedStory);
      }
    } catch (e) {
      // Ignore corrupt autosave
    }
  }, []);

  const handleStorySelect = useCallback((s: Story) => {
    // Clear existing objects
    const currentObjects = useEditorStore.getState().scene.objects;
    for (const obj of currentObjects) {
      deleteObject(obj.id);
    }
    
    // Clear autosave
    localStorage.removeItem(AUTOSAVE_KEY);
    
    wallClickRef.current = 0;
    placedCount.current = 0;
    setStory(s);
    setEvent('welcome');

    // Place template objects
    for (const tmpl of s.template) {
      const type = tmpl.shape.includes('trunk') ? 'cylinder' : tmpl.shape.includes('top') ? 'sphere' : 'box';
      const obj = {
        id: uuid(),
        type: type as any,
        name: tmpl.name,
        position: tmpl.position,
        rotation: [0, 0, 0],
        scale: tmpl.scale || [1, 1, 1],
        dimensions: type === 'cylinder' ? { radius: 0.5, height: 1 } : type === 'sphere' ? { radius: 1 } : { width: 1, height: 1, depth: 1 },
        visible: true,
        locked: true,
        materialId: tmpl.color,
      } as any;
      addObject(obj);
    }
  }, [addObject, deleteObject]);

  const wallClickRef = useRef(0);

  const handleShapeSelect = useCallback((shape: PreschoolShapeDef) => {
    if (!story) return;

    // A-frame roof: place both panels in one click
    if (shape.id === 'roof-angled') {
      const leftPanel: PrimitiveObject = {
        id: uuid(),
        type: shape.type as any,
        name: 'Roof Left',
        position: [-0.53, 2.0, 0],
        rotation: [0, 0, Math.PI / 4],
        scale: [1, 1, 1],
        dimensions: shape.dimensions,
        visible: true,
        locked: false,
        materialId: '#C62828',
      } as any;
      const rightPanel: PrimitiveObject = {
        id: uuid(),
        type: shape.type as any,
        name: 'Roof Right',
        position: [0.53, 2.0, 0],
        rotation: [0, 0, -Math.PI / 4],
        scale: [1, 1, 1],
        dimensions: shape.dimensions,
        visible: true,
        locked: false,
        materialId: '#C62828',
      } as any;
      addObject(leftPanel);
      addObject(rightPanel);
      placedCount.current += 2;
      playSound('pop');
      setEvent('place');
      return;
    }

    // Walls: 2 clicks for 4 walls
    // Click 1: front + back, Click 2: left + right
    if (story.id === 'house' && shape.id === 'wall') {
      wallClickRef.current++;
      if (wallClickRef.current === 1) {
        // Front and back walls
        addObject({
          id: uuid(), type: shape.type as any, name: 'Front Wall',
          position: [0, 0.75, 1], rotation: [0, 0, 0], scale: [1, 1, 1],
          dimensions: shape.dimensions, visible: true, locked: false,
          materialId: '#FFCC80',
        } as any);
        addObject({
          id: uuid(), type: shape.type as any, name: 'Back Wall',
          position: [0, 0.75, -1], rotation: [0, 0, 0], scale: [1, 1, 1],
          dimensions: shape.dimensions, visible: true, locked: false,
          materialId: '#FFCC80',
        } as any);
      } else {
        // Left and right walls (rotated 90°)
        addObject({
          id: uuid(), type: shape.type as any, name: 'Left Wall',
          position: [-1, 0.75, 0], rotation: [0, Math.PI / 2, 0], scale: [1, 1, 1],
          dimensions: shape.dimensions, visible: true, locked: false,
          materialId: '#FFCC80',
        } as any);
        addObject({
          id: uuid(), type: shape.type as any, name: 'Right Wall',
          position: [1, 0.75, 0], rotation: [0, Math.PI / 2, 0], scale: [1, 1, 1],
          dimensions: shape.dimensions, visible: true, locked: false,
          materialId: '#FFCC80',
        } as any);
      }
      placedCount.current += 2;
      playSound('pop');
      setEvent('place');
      return;
    }

    // Door: one click places on front wall
    if (story.id === 'house' && shape.id === 'door') {
      addObject({
        id: uuid(), type: shape.type as any, name: 'Door',
        position: [0, 0.5, 1.08], rotation: [0, 0, 0], scale: [1, 1, 1],
        dimensions: shape.dimensions, visible: true, locked: false,
        materialId: '#5D4037',
      } as any);
      placedCount.current++;
      playSound('pop');
      setEvent('place');
      return;
    }

    // Window: one click places on both side walls
    if (story.id === 'house' && shape.id === 'window') {
      addObject({
        id: uuid(), type: shape.type as any, name: 'Left Window',
        position: [-1.08, 0.9, 0], rotation: [0, Math.PI / 2, 0], scale: [1, 1, 1],
        dimensions: shape.dimensions, visible: true, locked: false,
        materialId: '#81D4FA',
      } as any);
      addObject({
        id: uuid(), type: shape.type as any, name: 'Right Window',
        position: [1.08, 0.9, 0], rotation: [0, Math.PI / 2, 0], scale: [1, 1, 1],
        dimensions: shape.dimensions, visible: true, locked: false,
        materialId: '#81D4FA',
      } as any);
      placedCount.current += 2;
      playSound('pop');
      setEvent('place');
      return;
    }

    // Chimney: one click on roof
    if (story.id === 'house' && shape.id === 'chimney') {
      addObject({
        id: uuid(), type: shape.type as any, name: 'Chimney',
        position: [0.5, 2.0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
        dimensions: shape.dimensions, visible: true, locked: false,
        materialId: '#D84315',
      } as any);
      placedCount.current++;
      playSound('pop');
      setEvent('place');
      return;
    }
    
    // Zoo: Cage - each click builds one complete cage (max 3)
    if (story.id === 'zoo' && shape.id === 'cage') {
      const cagePositions: [number, number, number][] = [
        [-2.5, 0, -2.5],
        [2.5, 0, -2.5],
        [0, 0, 2.5],
      ];
      const cageCount = objects.filter(o => o.name === 'Cage Bottom').length;
      if (cageCount >= 3) { setEvent('milestone'); return; }
      const pos = cagePositions[cageCount];

      // Bottom plate
      addObject({
        id: uuid(), type: 'box' as any, name: 'Cage Bottom',
        position: [pos[0], 0.05, pos[2]], rotation: [0, 0, 0], scale: [1, 1, 1],
        dimensions: { width: 2, height: 0.1, depth: 2 },
        visible: true, locked: false, materialId: '#546E7A',
      } as any);
      // Bars (8 posts)
      const barPositions = [
        [-0.9, 0.9, -0.9], [0.9, 0.9, -0.9], [-0.9, 0.9, 0.9], [0.9, 0.9, 0.9],
        [0, 0.9, -0.9], [0, 0.9, 0.9], [-0.9, 0.9, 0], [0.9, 0.9, 0],
      ];
      for (const bp of barPositions) {
        addObject({
          id: uuid(), type: 'cylinder' as any, name: 'Bar',
          position: [pos[0] + bp[0], bp[1], pos[2] + bp[2]] as [number, number, number],
          rotation: [0, 0, 0], scale: [1, 1, 1],
          dimensions: { radius: 0.04, height: 1.7 },
          visible: true, locked: false, materialId: '#37474F',
        } as any);
      }
      // Top plate
      addObject({
        id: uuid(), type: 'box' as any, name: 'Cage Top',
        position: [pos[0], 1.75, pos[2]], rotation: [0, 0, 0], scale: [1, 1, 1],
        dimensions: { width: 2, height: 0.1, depth: 2 },
        visible: true, locked: false, materialId: '#546E7A',
      } as any);

      placedCount.current++;
      playSound('pop');
      setEvent('place');
      return;
    }

    // Zoo: Lion (emoji sprite) - goes in cage 1
    if (story.id === 'zoo' && shape.id === 'lion') {
      const count = objects.filter(o => o.name === 'Lion').length;
      if (count >= 1) { setEvent('milestone'); return; }
      addObject({
        id: uuid(), type: 'sphere' as any, name: 'Lion',
        position: [-2.5, 0.6, -2.5], rotation: [0, 0, 0], scale: [1, 1, 1],
        dimensions: { radius: 0.3 },
        visible: true, locked: false,
        emoji: '🦁', spriteSize: 1.2,
      } as any);
      placedCount.current++;
      playSound('pop');
      setEvent('place');
      return;
    }

    // Zoo: Elephant (emoji sprite) - goes in cage 2
    if (story.id === 'zoo' && shape.id === 'elephant') {
      const count = objects.filter(o => o.name === 'Elephant').length;
      if (count >= 1) { setEvent('milestone'); return; }
      addObject({
        id: uuid(), type: 'sphere' as any, name: 'Elephant',
        position: [2.5, 0.7, -2.5], rotation: [0, 0, 0], scale: [1, 1, 1],
        dimensions: { radius: 0.4 },
        visible: true, locked: false,
        emoji: '🐘', spriteSize: 1.5,
      } as any);
      placedCount.current++;
      playSound('pop');
      setEvent('place');
      return;
    }

    // Zoo: Giraffe (emoji sprite) - goes in cage 3
    if (story.id === 'zoo' && shape.id === 'giraffe') {
      const count = objects.filter(o => o.name === 'Giraffe').length;
      if (count >= 1) { setEvent('milestone'); return; }
      addObject({
        id: uuid(), type: 'sphere' as any, name: 'Giraffe',
        position: [0, 0.9, 2.5], rotation: [0, 0, 0], scale: [1, 1, 1],
        dimensions: { radius: 0.3 },
        visible: true, locked: false,
        emoji: '🦒', spriteSize: 1.8,
      } as any);
      placedCount.current++;
      playSound('pop');
      setEvent('place');
      return;
    }

    // Zoo: Pond (water disc + rim)
    if (story.id === 'zoo' && shape.id === 'pond') {
      addObject({ id: uuid(), type: 'cylinder' as any, name: 'Pond',
        position: [0, 0.04, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
        dimensions: { radius: 1.2, height: 0.08 }, visible: true, locked: false, materialId: '#29B6F6',
      } as any);
      // Rim
      addObject({ id: uuid(), type: 'cylinder' as any, name: 'Pond Rim',
        position: [0, 0.06, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
        dimensions: { radius: 1.3, height: 0.03 }, visible: true, locked: false, materialId: '#8D6E63',
      } as any);
      placedCount.current += 2;
      playSound('pop');
      setEvent('place');
      return;
    }

    // Zoo: Palm tree
    if (story.id === 'zoo' && shape.id === 'tree') {
      const treePositions: [number, number, number][] = [
        [0, 0, -3.5],
        [-3.5, 0, 3.5],
        [3.5, 0, 3.5],
        [0, 0, 0],
      ];
      const treeCount = objects.filter(o => o.name === 'Palm Trunk').length;
      if (treeCount >= 4) { setEvent('milestone'); return; }
      const pos = treePositions[treeCount];
      // Trunk
      addObject({ id: uuid(), type: 'cylinder' as any, name: 'Palm Trunk',
        position: [pos[0], 0.6, pos[2]], rotation: [0, 0, 0], scale: [1, 1, 1],
        dimensions: { radius: 0.1, height: 1.2 }, visible: true, locked: false, materialId: '#6D4C41',
      } as any);
      // Leaves
      addObject({ id: uuid(), type: 'sphere' as any, name: 'Palm Leaves',
        position: [pos[0], 1.3, pos[2]], rotation: [0, 0, 0], scale: [1.5, 0.6, 1.5],
        dimensions: { radius: 0.4 }, visible: true, locked: false, materialId: '#2E7D32',
      } as any);
      placedCount.current += 2;
      playSound('pop');
      setEvent('place');
      return;
    }

    // Rocket: one click builds full rocket (body + nose + fins)
    if (story.id === 'space' && shape.id === 'rocket') {
      const count = objects.filter(o => o.name === 'Rocket Body').length;
      if (count >= 1) { setEvent('milestone'); return; }
      // Body
      addObject({ id: uuid(), type: 'cylinder' as any, name: 'Rocket Body',
        position: [0, 2.5, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
        dimensions: { radius: 0.4, height: 2 }, visible: true, locked: false, materialId: '#ECEFF1',
      } as any);
      // Nose cone
      addObject({ id: uuid(), type: 'sphere' as any, name: 'Rocket Nose',
        position: [0, 3.8, 0], rotation: [0, 0, 0], scale: [1, 1.5, 1],
        dimensions: { radius: 0.4 }, visible: true, locked: false, materialId: '#EF5350',
      } as any);
      // Fins (4 fins at 90° intervals)
      addObject({ id: uuid(), type: 'box' as any, name: 'Fin Left',
        position: [-0.5, 1.6, 0], rotation: [0, 0, 0.3], scale: [1, 1, 1],
        dimensions: { width: 0.5, height: 0.7, depth: 0.08 }, visible: true, locked: false, materialId: '#1565C0',
      } as any);
      addObject({ id: uuid(), type: 'box' as any, name: 'Fin Right',
        position: [0.5, 1.6, 0], rotation: [0, 0, -0.3], scale: [1, 1, 1],
        dimensions: { width: 0.5, height: 0.7, depth: 0.08 }, visible: true, locked: false, materialId: '#1565C0',
      } as any);
      addObject({ id: uuid(), type: 'box' as any, name: 'Fin Back',
        position: [0, 1.6, -0.5], rotation: [0, Math.PI / 2, 0.3], scale: [1, 1, 1],
        dimensions: { width: 0.5, height: 0.7, depth: 0.08 }, visible: true, locked: false, materialId: '#1565C0',
      } as any);
      addObject({ id: uuid(), type: 'box' as any, name: 'Fin Front',
        position: [0, 1.6, 0.5], rotation: [0, Math.PI / 2, -0.3], scale: [1, 1, 1],
        dimensions: { width: 0.5, height: 0.7, depth: 0.08 }, visible: true, locked: false, materialId: '#1565C0',
      } as any);
      // Window
      addObject({ id: uuid(), type: 'sphere' as any, name: 'Window',
        position: [0, 2.8, 0.4], rotation: [0, 0, 0], scale: [1, 1, 0.3],
        dimensions: { radius: 0.15 }, visible: true, locked: false, materialId: '#4FC3F7',
      } as any);
      placedCount.current += 7;
      playSound('pop');
      setEvent('place');
      return;
    }

    // Rocket: Flame (emoji sprite under rocket)
    if (story.id === 'space' && shape.id === 'flame') {
      const count = objects.filter(o => o.name === 'Flame').length;
      if (count >= 1) { setEvent('milestone'); return; }
      addObject({ id: uuid(), type: 'sphere' as any, name: 'Flame',
        position: [0, 1.0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
        dimensions: { radius: 0.3 }, visible: true, locked: false,
        emoji: '🔥', spriteSize: 1.8,
      } as any);
      placedCount.current++;
      playSound('pop');
      setEvent('place');
      return;
    }

    // Rocket: Stars (emoji sprites scattered in sky)
    if (story.id === 'space' && shape.id === 'star') {
      const starPositions: [number, number, number][] = [
        [2, 3, -2], [-2, 4, 1], [3, 2.5, 2], [-3, 3.5, -1], [1, 4.5, -3],
      ];
      const count = objects.filter(o => o.name === 'Star').length;
      if (count >= 5) { setEvent('milestone'); return; }
      addObject({ id: uuid(), type: 'sphere' as any, name: 'Star',
        position: starPositions[count], rotation: [0, 0, 0], scale: [1, 1, 1],
        dimensions: { radius: 0.2 }, visible: true, locked: false,
        emoji: '⭐', spriteSize: 0.8,
      } as any);
      placedCount.current++;
      playSound('pop');
      setEvent('place');
      return;
    }

    // Rocket: Planet (emoji sprite)
    if (story.id === 'space' && shape.id === 'planet') {
      const count = objects.filter(o => o.name === 'Planet').length;
      if (count >= 1) { setEvent('milestone'); return; }
      addObject({ id: uuid(), type: 'sphere' as any, name: 'Planet',
        position: [-3, 2.5, 2], rotation: [0, 0, 0], scale: [1, 1, 1],
        dimensions: { radius: 0.7 }, visible: true, locked: false,
        emoji: '🪐', spriteSize: 2,
      } as any);
      placedCount.current++;
      playSound('pop');
      setEvent('place');
      return;
    }

    // Rocket: Moon (emoji sprite)
    if (story.id === 'space' && shape.id === 'moon') {
      const count = objects.filter(o => o.name === 'Moon').length;
      if (count >= 1) { setEvent('milestone'); return; }
      addObject({ id: uuid(), type: 'sphere' as any, name: 'Moon',
        position: [3, 3.5, -2], rotation: [0, 0, 0], scale: [1, 1, 1],
        dimensions: { radius: 0.5 }, visible: true, locked: false,
        emoji: '🌙', spriteSize: 1.8,
      } as any);
      placedCount.current++;
      playSound('pop');
      setEvent('place');
      return;
    }

    // Rocket: Astronaut (emoji sprite)
    if (story.id === 'space' && shape.id === 'astronaut') {
      const count = objects.filter(o => o.name === 'Astronaut').length;
      if (count >= 1) { setEvent('milestone'); return; }
      addObject({ id: uuid(), type: 'sphere' as any, name: 'Astronaut',
        position: [1.5, 1.5, 1], rotation: [0, 0, 0], scale: [1, 1, 1],
        dimensions: { radius: 0.3 }, visible: true, locked: false,
        emoji: '👨‍🚀', spriteSize: 1.3,
      } as any);
      placedCount.current++;
      playSound('pop');
      setEvent('place');
      return;
    }

    // Farm: Barn (one click - composite building)
    if (story.id === 'farm' && shape.id === 'barn') {
      const count = objects.filter(o => o.name === 'Barn Wall').length;
      if (count >= 1) { setEvent('milestone'); return; }
      addObject({ id: uuid(), type: 'box' as any, name: 'Barn Wall',
        position: [0, 0.75, -2.5], rotation: [0, 0, 0], scale: [1, 1, 1],
        dimensions: { width: 2.5, height: 1.5, depth: 2 }, visible: true, locked: false, materialId: '#C62828',
      } as any);
      addObject({ id: uuid(), type: 'box' as any, name: 'Barn Roof Left',
        position: [-0.6, 1.8, -2.5], rotation: [0, 0, Math.PI / 5], scale: [1, 1, 1],
        dimensions: { width: 1.6, height: 0.1, depth: 2.1 }, visible: true, locked: false, materialId: '#5D4037',
      } as any);
      addObject({ id: uuid(), type: 'box' as any, name: 'Barn Roof Right',
        position: [0.6, 1.8, -2.5], rotation: [0, 0, -Math.PI / 5], scale: [1, 1, 1],
        dimensions: { width: 1.6, height: 0.1, depth: 2.1 }, visible: true, locked: false, materialId: '#5D4037',
      } as any);
      addObject({ id: uuid(), type: 'box' as any, name: 'Barn Door',
        position: [0, 0.5, -1.49], rotation: [0, 0, 0], scale: [1, 1, 1],
        dimensions: { width: 0.7, height: 1, depth: 0.05 }, visible: true, locked: false, materialId: '#3E2723',
      } as any);
      placedCount.current += 4;
      playSound('pop');
      setEvent('place');
      return;
    }

    // Farm: Cow (emoji sprite inside cow pen, max 2)
    if (story.id === 'farm' && shape.id === 'cow') {
      const positions: [number, number, number][] = [[-0.5, 0.5, 1], [0.5, 0.5, 1.5]];
      const count = objects.filter(o => o.name === 'Cow').length;
      if (count >= 2) { setEvent('milestone'); return; }
      addObject({ id: uuid(), type: 'sphere' as any, name: 'Cow',
        position: positions[count], rotation: [0, 0, 0], scale: [1, 1, 1],
        dimensions: { radius: 0.3 }, visible: true, locked: false,
        emoji: '🐄', spriteSize: 1.3,
      } as any);
      placedCount.current++;
      playSound('pop');
      setEvent('place');
      return;
    }

    // Farm: Pig (emoji sprite inside pig sty, max 2)
    if (story.id === 'farm' && shape.id === 'pig') {
      const positions: [number, number, number][] = [[3.1, 0.4, 0.9], [3.4, 0.4, 1.1]];
      const count = objects.filter(o => o.name === 'Pig').length;
      if (count >= 2) { setEvent('milestone'); return; }
      addObject({ id: uuid(), type: 'sphere' as any, name: 'Pig',
        position: positions[count], rotation: [0, 0, 0], scale: [1, 1, 1],
        dimensions: { radius: 0.3 }, visible: true, locked: false,
        emoji: '🐖', spriteSize: 1.0,
      } as any);
      placedCount.current++;
      playSound('pop');
      setEvent('place');
      return;
    }

    // Farm: Chicken (emoji sprite)
    if (story.id === 'farm' && shape.id === 'chicken') {
      const positions: [number, number, number][] = [[-1, 0.3, -0.5], [1, 0.3, -0.5], [0.5, 0.3, 0.5], [-0.5, 0.3, 1]];
      const count = objects.filter(o => o.name === 'Chicken').length;
      if (count >= 4) { setEvent('milestone'); return; }
      addObject({ id: uuid(), type: 'sphere' as any, name: 'Chicken',
        position: positions[count], rotation: [0, 0, 0], scale: [1, 1, 1],
        dimensions: { radius: 0.2 }, visible: true, locked: false,
        emoji: '🐓', spriteSize: 0.9,
      } as any);
      placedCount.current++;
      playSound('pop');
      setEvent('place');
      return;
    }

    // Farm: Fence (main cow pen + smaller pig sty, one click)
    if (story.id === 'farm' && shape.id === 'fence') {
      const count = objects.filter(o => o.name === 'Fence').length;
      if (count >= 1) { setEvent('milestone'); return; }
      // Main cow pen (in front of barn)
      const cowPen: { pos: [number, number, number]; rot: [number, number, number] }[] = [
        { pos: [-1, 0.25, 2], rot: [0, 0, 0] },
        { pos: [1, 0.25, 2], rot: [0, 0, 0] },
        { pos: [-1, 0.25, 0], rot: [0, 0, 0] },
        { pos: [1, 0.25, 0], rot: [0, 0, 0] },
        { pos: [-2, 0.25, 1], rot: [0, Math.PI / 2, 0] },
        { pos: [2, 0.25, 1], rot: [0, Math.PI / 2, 0] },
      ];
      for (const f of cowPen) {
        addObject({ id: uuid(), type: 'box' as any, name: 'Fence',
          position: f.pos, rotation: f.rot, scale: [1, 1, 1],
          dimensions: { width: 2, height: 0.5, depth: 0.1 }, visible: true, locked: false, materialId: '#8D6E63',
        } as any);
      }
      // Bigger pig sty (tight, no gaps)
      const pigSty: { pos: [number, number, number]; rot: [number, number, number] }[] = [
        { pos: [3.2, 0.2, 1.8], rot: [0, 0, 0] },
        { pos: [3.2, 0.2, 0.6], rot: [0, 0, 0] },
        { pos: [2.4, 0.2, 1.2], rot: [0, Math.PI / 2, 0] },
        { pos: [4.0, 0.2, 1.2], rot: [0, Math.PI / 2, 0] },
      ];
      for (const f of pigSty) {
        addObject({ id: uuid(), type: 'box' as any, name: 'Fence',
          position: f.pos, rotation: f.rot, scale: [1, 1, 1],
          dimensions: { width: 1.6, height: 0.4, depth: 0.08 }, visible: true, locked: false, materialId: '#A1887F',
        } as any);
      }
      placedCount.current += cowPen.length + pigSty.length;
      playSound('pop');
      setEvent('place');
      return;
    }

    // Farm: Tractor (emoji sprite beside the barn)
    if (story.id === 'farm' && shape.id === 'tractor') {
      const count = objects.filter(o => o.name === 'Tractor').length;
      if (count >= 1) { setEvent('milestone'); return; }
      addObject({ id: uuid(), type: 'sphere' as any, name: 'Tractor',
        position: [2.5, 0.6, -2.5], rotation: [0, 0, 0], scale: [1, 1, 1],
        dimensions: { radius: 0.4 }, visible: true, locked: false,
        emoji: '🚜', spriteSize: 1.5,
      } as any);
      placedCount.current++;
      playSound('pop');
      setEvent('place');
      return;
    }

    if (story.id === 'house' && shape.id === 'tree') {
      const treePositions: [number, number, number][] = [
        [2.5, 0, 1.5],
        [-2.5, 0, 1.5],
        [2.5, 0, -1.5],
        [-2.5, 0, -1.5],
      ];
      const usedPositions = new Set(objects.map(o => `${o.position[0].toFixed(1)},${o.position[2].toFixed(1)}`));
      const nextPos = treePositions.find(p => !usedPositions.has(`${p[0].toFixed(1)},${p[2].toFixed(1)}`)) || [
        3 + Math.random() * 2, 0, Math.random() * 4 - 2,
      ];
      // Trunk
      addObject({
        id: uuid(), type: 'cylinder' as any, name: 'Trunk',
        position: [nextPos[0], 0.4, nextPos[2]] as [number, number, number],
        rotation: [0, 0, 0], scale: [1, 1, 1],
        dimensions: { radius: 0.12, height: 0.8 },
        visible: true, locked: false, materialId: '#5D4037',
      } as any);
      // Foliage
      addObject({
        id: uuid(), type: 'sphere' as any, name: 'Foliage',
        position: [nextPos[0], 1.1, nextPos[2]] as [number, number, number],
        rotation: [0, 0, 0], scale: [1, 1, 1],
        dimensions: { radius: 0.5 },
        visible: true, locked: false, materialId: '#388E3C',
      } as any);
      placedCount.current += 2;
      playSound('pop');
      setEvent('place');
      return;
    }

    // Get story-specific positions
    const positions = STORY_SNAP_POSITIONS[story.id] || STORY_SNAP_POSITIONS.free;

    // Free play: max 2 of each shape
    const sameCount = objects.filter(o => o.name === shape.label).length;
    if (sameCount >= 2) { setEvent('milestone'); return; }
    
    // Find next available position in sequence
    const usedPositions = new Set(objects.map(o => o.position.join(',')));
    const nextPos = positions.find(p => !usedPositions.has(p.join(','))) || [
      Math.random() * 4 - 2,
      0.5,
      Math.random() * 4 - 2,
    ];

    // Determine rotation for walls and angled roof based on position
    let rotation: [number, number, number] = [0, 0, 0];
    if (story.id === 'house') {
      const [px, , pz] = nextPos as [number, number, number];
      
      if (shape.id === 'wall') {
        // Side walls (x=1 or x=-1) need 90° rotation
        if (Math.abs(px) === 1 && pz === 0) {
          rotation = [0, Math.PI / 2, 0];
        }
      } else if (shape.id === 'roof-angled') {
        // A-frame: two panels at 45° meeting at ridge
        // Both panels run along Z (front-to-back)
        if (px < 0) {
          rotation = [0, 0, -Math.PI / 4]; // Left panel tilts up to center
        } else {
          rotation = [0, 0, Math.PI / 4]; // Right panel tilts up to center
        }
      }
    }

    const obj: PrimitiveObject = {
      id: uuid(),
      type: shape.type as any,
      name: shape.label,
      position: nextPos as [number, number, number],
      rotation,
      scale: [1, 1, 1],
      dimensions: shape.dimensions,
      visible: true,
      locked: false,
      materialId: shape.color,
    } as any;

    addObject(obj);
    placedCount.current++;
    playSound('pop');

    if (placedCount.current % 5 === 0) {
      setEvent('milestone');
    } else {
      setEvent('place');
    }
  }, [objects, addObject]);

  // Apply color when user selects an object while a color is active
  const prevSelectedRef = useRef<string | null>(null);
  useEffect(() => {
    if (activeColor && selectedId && selectedId !== prevSelectedRef.current) {
      prevSelectedRef.current = selectedId;
      updateObject(selectedId, { materialId: activeColor } as any);
      setEvent('color');
      playSound('sparkle');
    }
    if (!selectedId) prevSelectedRef.current = null;
  }, [activeColor, selectedId, updateObject]);


  return (
    <>
      {/* Story picker (shown first) */}
      <StoryPicker visible={!story} onSelect={handleStorySelect} />

      {story && (
        <>
          {/* Companion character */}
          <Companion event={event} objectCount={objects.length} />

          {/* Top action bar */}
          <div className="absolute top-16 left-4 z-20 flex gap-2">
            <ActionButton emoji="↩️" label="Undo" onClick={undo} />
            <ActionButton emoji="🗑️" label="Reset" onClick={() => {
              const currentObjects = useEditorStore.getState().scene.objects;
              for (const obj of currentObjects) deleteObject(obj.id);
              wallClickRef.current = 0;
              placedCount.current = 0;
              localStorage.removeItem(AUTOSAVE_KEY);
              // Re-place template
              for (const tmpl of story.template) {
                addObject({ id: uuid(), type: 'box' as any, name: tmpl.name, position: tmpl.position, rotation: [0, 0, 0], scale: tmpl.scale || [1, 1, 1], dimensions: { width: 1, height: 1, depth: 1 }, visible: true, locked: true, materialId: tmpl.color } as any);
              }
              setEvent('welcome');
            }} />
            <ActionButton emoji="🏠" label="Stories" onClick={() => setStory(null)} />
          </div>

          {/* Long press hint */}

          {/* Color panel - always visible on right side */}
          <ColorPanel activeColor={activeColor} onColorSelect={setActiveColor} />

          {/* Brush cursor overlay when color is active */}
          {activeColor && (
            <>
              <div className="absolute top-16 right-4 z-30 pointer-events-none">
                <div className="flex items-center gap-2 bg-white/90 rounded-full px-3 py-1.5 shadow-md border border-pink-200">
                  <span className="text-lg">🖌️</span>
                  <div className="w-6 h-6 rounded-full border-2 border-white shadow" style={{ backgroundColor: activeColor }} />
                  <span className="text-[10px] font-bold text-gray-500">Tap to paint!</span>
                </div>
              </div>
              {/* Full-screen cursor override */}
              <style>{`
                canvas { cursor: url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32'><text y='24' font-size='24'>🖌️</text></svg>") 4 28, pointer !important; }
              `}</style>
            </>
          )}

          {/* Object tray with story-specific shapes */}
          <ObjectTray shapes={story.availableShapes} onSelect={handleShapeSelect} selected={null} />

          {/* Object count badge */}
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-20">
            <div className="bg-white/90 rounded-full px-4 py-1.5 shadow-md border border-purple-200">
              <span className="text-sm font-bold text-purple-600">
                {story.emoji} {story.title} — {objects.length} objects
              </span>
            </div>
          </div>
        </>
      )}
    </>
  );
}

function ActionButton({ emoji, label, onClick, disabled }: {
  emoji: string; label: string; onClick: () => void; disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`w-14 h-14 rounded-2xl flex flex-col items-center justify-center gap-0.5 shadow-lg border-2 border-white transition-all ${
        disabled
          ? 'bg-gray-100 opacity-40 cursor-not-allowed'
          : 'bg-white/90 hover:scale-105 active:scale-95'
      }`}
    >
      <span className="text-xl">{emoji}</span>
      <span className="text-[9px] font-bold text-gray-500">{label}</span>
    </button>
  );
}

function playSound(type: 'pop' | 'sparkle' | 'whoosh') {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'pop') {
      osc.frequency.setValueAtTime(800, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(400, ctx.currentTime + 0.1);
      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);
      osc.start(); osc.stop(ctx.currentTime + 0.15);
    } else if (type === 'sparkle') {
      osc.frequency.setValueAtTime(600, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1200, ctx.currentTime + 0.2);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.25);
      osc.start(); osc.stop(ctx.currentTime + 0.25);
    } else {
      osc.frequency.setValueAtTime(400, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(100, ctx.currentTime + 0.2);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.2);
      osc.start(); osc.stop(ctx.currentTime + 0.2);
    }
  } catch (e) {
    // Audio not available
  }
}
