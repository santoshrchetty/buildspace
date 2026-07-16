'use client';

import { useState, useMemo, useEffect } from 'react';
import {
  Search, Star, StarOff, Plus, Paintbrush,
  Wand2, Calculator, X, Check,
} from 'lucide-react';
import { useEditorStore } from '@/store';
import { MATERIAL_CATEGORIES, STYLE_PACKS, ROOM_RECOMMENDATIONS } from '@/engine/materialLibrary';
import type { MaterialDef, MaterialCategory } from '@/types/material.types';
import { v4 as uuid } from 'uuid';

// ─── Main Panel ───────────────────────────────────────────────────────────────

export function MaterialPanel() {
  const materials = useEditorStore((s) => s.scene.materials);
  const selectedIds = useEditorStore((s) => s.selectedIds);
  const recentMaterialIds = useEditorStore((s) => s.recentMaterialIds);
  const applyMaterial = useEditorStore((s) => s.applyMaterial);
  const addMaterial = useEditorStore((s) => s.addMaterial);
  const updateMaterial = useEditorStore((s) => s.updateMaterial);
  const toggleFavorite = useEditorStore((s) => s.toggleFavorite);

  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<MaterialCategory | 'All' | 'Favorites' | 'Recent'>('All');
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<'library' | 'editor' | 'ai' | 'cost'>('library');
  const [aiStyle, setAiStyle] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (activeCategory === 'Recent') {
      return recentMaterialIds.map((id) => materials.find((m) => m.id === id)).filter(Boolean) as MaterialDef[];
    }
    return materials.filter((m) => {
      if (activeCategory === 'Favorites' && !m.isFavorite) return false;
      if (activeCategory !== 'All' && activeCategory !== 'Favorites' && m.category !== activeCategory) return false;
      if (search && !m.name.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [materials, activeCategory, search, recentMaterialIds]);

  const selectedMat = materials.find((m) => m.id === selected) ?? null;

  function handleApply() {
    if (!selected || selectedIds.length === 0) return;
    applyMaterial(selectedIds, selected);
  }

  function handleCreateCustom() {
    const mat: MaterialDef = {
      id: uuid(),
      name: 'Custom Material',
      category: 'Custom',
      color: '#cccccc',
      roughness: 0.5,
      metalness: 0,
      opacity: 1,
      textureScale: 1,
      textureRotation: 0,
      costPerSqFt: 0,
      isCustom: true,
    };
    addMaterial(mat);
    setSelected(mat.id);
    setTab('editor');
  }

  return (
    <div className="flex flex-col h-full text-[11px]">
      {/* Header tabs */}
      <div className="flex border-b border-[#d8d8d8] shrink-0">
        {(['library', 'editor', 'ai', 'cost'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`flex-1 py-1.5 text-[10px] uppercase tracking-wide font-medium transition-colors ${
              tab === t
                ? 'text-blue-600 border-b-2 border-blue-600 -mb-px'
                : 'text-[#888] hover:text-[#444]'
            }`}
          >
            {t === 'library' ? 'Library' : t === 'editor' ? 'Edit' : t === 'ai' ? 'AI' : 'Cost'}
          </button>
        ))}
      </div>

      {tab === 'library' && (
        <LibraryTab
          materials={filtered}
          allMaterials={materials}
          categories={MATERIAL_CATEGORIES}
          activeCategory={activeCategory}
          setActiveCategory={setActiveCategory}
          search={search}
          setSearch={setSearch}
          selected={selected}
          setSelected={setSelected}
          onFavorite={toggleFavorite}
          onApply={handleApply}
          hasSelection={selectedIds.length > 0}
          onCreateCustom={handleCreateCustom}
        />
      )}

      {tab === 'editor' && selectedMat && (
        <EditorTab mat={selectedMat} onChange={(updates) => updateMaterial(selectedMat.id, updates)} />
      )}
      {tab === 'editor' && !selectedMat && (
        <div className="p-3 text-[#aaa] italic">Select a material from Library first</div>
      )}

      {tab === 'ai' && (
        <AITab
          aiStyle={aiStyle}
          setAiStyle={setAiStyle}
          materials={materials}
          selectedIds={selectedIds}
          applyMaterial={applyMaterial}
        />
      )}

      {tab === 'cost' && (
        <CostTab materials={materials} />
      )}
    </div>
  );
}

// ─── Library Tab ──────────────────────────────────────────────────────────────

function LibraryTab({
  materials, allMaterials, categories, activeCategory, setActiveCategory,
  search, setSearch, selected, setSelected, onFavorite, onApply, hasSelection, onCreateCustom,
}: {
  materials: MaterialDef[];
  allMaterials: MaterialDef[];
  categories: MaterialCategory[];
  activeCategory: MaterialCategory | 'All' | 'Favorites' | 'Recent';
  setActiveCategory: (c: MaterialCategory | 'All' | 'Favorites' | 'Recent') => void;
  search: string;
  setSearch: (s: string) => void;
  selected: string | null;
  setSelected: (id: string) => void;
  onFavorite: (id: string) => void;
  onApply: () => void;
  hasSelection: boolean;
  onCreateCustom: () => void;
}) {
  const favCount = allMaterials.filter((m) => m.isFavorite).length;

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Search */}
      <div className="px-2 py-1.5 shrink-0 border-b border-[#e8e8e8]">
        <div className="flex items-center gap-1.5 bg-white border border-[#d0d0d0] rounded px-2 py-1">
          <Search size={10} className="text-[#aaa] shrink-0" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search materials..."
            className="flex-1 outline-none text-[11px] text-[#333] bg-transparent"
          />
          {search && <button onClick={() => setSearch('')}><X size={10} className="text-[#aaa]" /></button>}
        </div>
      </div>

      {/* Category pills — horizontal scroll, no wrap */}
      <div className="px-2 py-1.5 shrink-0 border-b border-[#e8e8e8] overflow-x-auto scrollbar-hide">
        <div className="flex gap-1 w-max">
          {(['All', 'Recent', 'Favorites', ...categories] as const).map((cat) => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat as any)}
              className={`px-2 py-0.5 rounded text-[9px] font-medium whitespace-nowrap transition-colors ${
                activeCategory === cat
                  ? 'bg-blue-600 text-white'
                  : 'bg-[#ebebeb] text-[#555] hover:bg-[#ddd]'
              }`}
            >
              {cat === 'Favorites' ? `★ ${favCount}` : cat === 'Recent' ? '🕐 Recent' : cat}
            </button>
          ))}
        </div>
      </div>

      {/* Material grid */}
      <div className="flex-1 overflow-y-auto p-2 grid grid-cols-2 gap-1.5 content-start">
        {materials.map((mat) => (
          <MaterialCard
            key={mat.id}
            mat={mat}
            isSelected={selected === mat.id}
            onClick={() => setSelected(mat.id)}
            onFavorite={() => onFavorite(mat.id)}
          />
        ))}
        {materials.length === 0 && (
          <div className="col-span-2 text-center text-[#aaa] italic py-6">No materials found</div>
        )}
      </div>

      {/* Footer actions */}
      <div className="px-2 py-2 border-t border-[#e0e0e0] flex gap-1.5 shrink-0">
        <button
          onClick={onCreateCustom}
          className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 rounded border border-[#d0d0d0] text-[#555] hover:bg-[#f0f0f0] transition-colors"
        >
          <Plus size={10} /> New
        </button>
        <button
          onClick={onApply}
          disabled={!selected || !hasSelection}
          className={`flex-1 flex items-center justify-center gap-1 px-2 py-1.5 rounded font-medium transition-colors ${
            selected && hasSelection
              ? 'bg-blue-600 text-white hover:bg-blue-500'
              : 'bg-[#e8e8e8] text-[#aaa] cursor-not-allowed'
          }`}
        >
          <Paintbrush size={10} /> Apply
        </button>
      </div>
      {selected && !hasSelection && (
        <div className="px-2 pb-1.5 text-[9px] text-[#f59e0b] text-center">
          Select objects in viewport first
        </div>
      )}
    </div>
  );
}

// ─── Material Card ────────────────────────────────────────────────────────────

function MaterialCard({ mat, isSelected, onClick, onFavorite }: {
  mat: MaterialDef;
  isSelected: boolean;
  onClick: () => void;
  onFavorite: () => void;
}) {
  return (
    <div
      onClick={onClick}
      className={`relative rounded border cursor-pointer transition-all group ${
        isSelected
          ? 'border-blue-500 ring-1 ring-blue-400 shadow-sm'
          : 'border-[#e0e0e0] hover:border-[#b0b0b0]'
      }`}
    >
      {/* Color swatch — checkerboard base for transparent materials */}
      <div
        className="w-full rounded-t relative overflow-hidden"
        style={{
          height: 36,
          backgroundImage: mat.opacity < 1
            ? 'linear-gradient(45deg,#ccc 25%,transparent 25%),linear-gradient(-45deg,#ccc 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#ccc 75%),linear-gradient(-45deg,transparent 75%,#ccc 75%)'
            : undefined,
          backgroundSize: mat.opacity < 1 ? '8px 8px' : undefined,
          backgroundPosition: mat.opacity < 1 ? '0 0,0 4px,4px -4px,-4px 0' : undefined,
          backgroundColor: mat.opacity < 1 ? '#fff' : mat.color,
        }}
      >
        {/* Color overlay using rgba so only color is tinted, not the whole card */}
        {mat.opacity < 1 && (
          <div
            className="absolute inset-0"
            style={{ backgroundColor: mat.color, opacity: mat.opacity }}
          />
        )}
        {/* Metalness shimmer */}
        {mat.metalness > 0.5 && (
          <div
            className="absolute inset-0 pointer-events-none"
            style={{ background: 'linear-gradient(135deg,rgba(255,255,255,0.35) 0%,transparent 60%)' }}
          />
        )}
      </div>

      <div className="px-1.5 py-1">
        <div className="text-[9px] font-medium text-[#222] truncate">{mat.name}</div>
        <div className="flex items-center justify-between mt-0.5">
          <span className="text-[8px] text-[#888]">{mat.category}</span>
          {mat.costPerSqFt > 0 && (
            <span className="text-[8px] text-[#888]">₹{mat.costPerSqFt}</span>
          )}
        </div>
      </div>

      {/* Favorite button */}
      <button
        onClick={(e) => { e.stopPropagation(); onFavorite(); }}
        className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity"
      >
        {mat.isFavorite
          ? <Star size={10} className="text-yellow-500 fill-yellow-400" />
          : <StarOff size={10} className="text-white drop-shadow" />}
      </button>

      {/* Selected checkmark */}
      {isSelected && (
        <div className="absolute top-1 left-1 w-3.5 h-3.5 rounded-full bg-blue-600 flex items-center justify-center">
          <Check size={8} className="text-white" strokeWidth={3} />
        </div>
      )}
    </div>
  );
}

// ─── Editor Tab ───────────────────────────────────────────────────────────────

function EditorTab({ mat, onChange }: { mat: MaterialDef; onChange: (u: Partial<MaterialDef>) => void }) {
  const commitHistory = useEditorStore((s) => s.commitHistory);

  // Local draft — only commits to store on blur/Enter to avoid per-keystroke updates
  const [draft, setDraft] = useState<MaterialDef>(mat);

  // Sync draft when a different material is selected
  useEffect(() => { setDraft(mat); }, [mat.id]);

  function update(updates: Partial<MaterialDef>) {
    setDraft((d) => ({ ...d, ...updates }));
  }

  function commit(updates?: Partial<MaterialDef>) {
    const final = updates ? { ...draft, ...updates } : draft;
    onChange(final);
    commitHistory();
  }

  // Sliders commit immediately (mouse-up) for live preview
  function onSlider(updates: Partial<MaterialDef>) {
    setDraft((d) => ({ ...d, ...updates }));
    onChange({ ...draft, ...updates });
  }

  return (
    <div className="flex-1 overflow-y-auto p-3 space-y-3">
      <div>
        <Label>Name</Label>
        <input
          value={draft.name}
          onChange={(e) => update({ name: e.target.value })}
          onBlur={() => commit()}
          onKeyDown={(e) => { if (e.key === 'Enter') { commit(); (e.target as HTMLInputElement).blur(); } e.stopPropagation(); }}
          className="w-full px-2 py-1 text-[11px] bg-white border border-[#d0d0d0] rounded outline-none focus:border-blue-400"
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <Label>Category</Label>
          <select
            value={draft.category}
            onChange={(e) => { const v = e.target.value as MaterialCategory; update({ category: v }); commit({ category: v }); }}
            className="w-full px-1.5 py-1 text-[11px] bg-white border border-[#d0d0d0] rounded outline-none"
          >
            {MATERIAL_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <Label>Finish</Label>
          <input
            value={draft.finish ?? ''}
            onChange={(e) => update({ finish: e.target.value })}
            onBlur={() => commit()}
            onKeyDown={(e) => { if (e.key === 'Enter') commit(); e.stopPropagation(); }}
            placeholder="e.g. Matte"
            className="w-full px-2 py-1 text-[11px] bg-white border border-[#d0d0d0] rounded outline-none"
          />
        </div>
      </div>

      {/* Color */}
      <div>
        <Label>Color</Label>
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={draft.color}
            onChange={(e) => { update({ color: e.target.value }); onChange({ color: e.target.value }); }}
            onBlur={() => commit()}
            className="w-8 h-7 rounded border border-[#d0d0d0] cursor-pointer p-0"
          />
          <input
            value={draft.color}
            onChange={(e) => { if (/^#[0-9a-fA-F]{0,6}$/.test(e.target.value)) update({ color: e.target.value }); }}
            onBlur={() => commit()}
            onKeyDown={(e) => { if (e.key === 'Enter') commit(); e.stopPropagation(); }}
            className="flex-1 px-2 py-1 text-[11px] bg-white border border-[#d0d0d0] rounded outline-none font-mono"
          />
        </div>
      </div>

      {/* PBR sliders — live preview, commit on mouse-up */}
      <SliderField label="Roughness" value={draft.roughness} min={0} max={1} step={0.01} onChange={(v) => onSlider({ roughness: v })} onCommit={commit} />
      <SliderField label="Metalness" value={draft.metalness} min={0} max={1} step={0.01} onChange={(v) => onSlider({ metalness: v })} onCommit={commit} />
      <SliderField label="Opacity"   value={draft.opacity}   min={0} max={1} step={0.01} onChange={(v) => onSlider({ opacity: v })}   onCommit={commit} />

      {/* Texture */}
      <div className="border-t border-[#e8e8e8] pt-2">
        <Label>Texture Scale</Label>
        <SliderField label="" value={draft.textureScale}    min={0.1} max={5}   step={0.1} onChange={(v) => onSlider({ textureScale: v })}    onCommit={commit} />
        <Label>Rotation (°)</Label>
        <SliderField label="" value={draft.textureRotation} min={0}   max={360} step={1}   onChange={(v) => onSlider({ textureRotation: v })} onCommit={commit} />
      </div>

      {/* Cost */}
      <div className="border-t border-[#e8e8e8] pt-2 grid grid-cols-2 gap-2">
        <div>
          <Label>Cost ₹/sqft</Label>
          <input
            type="number"
            value={draft.costPerSqFt}
            onChange={(e) => update({ costPerSqFt: parseFloat(e.target.value) || 0 })}
            onBlur={() => commit()}
            onKeyDown={(e) => { if (e.key === 'Enter') commit(); e.stopPropagation(); }}
            className="w-full px-2 py-1 text-[11px] bg-white border border-[#d0d0d0] rounded outline-none"
          />
        </div>
        <div>
          <Label>Supplier</Label>
          <input
            value={draft.supplier ?? ''}
            onChange={(e) => update({ supplier: e.target.value })}
            onBlur={() => commit()}
            onKeyDown={(e) => { if (e.key === 'Enter') commit(); e.stopPropagation(); }}
            className="w-full px-2 py-1 text-[11px] bg-white border border-[#d0d0d0] rounded outline-none"
          />
        </div>
      </div>

      {/* Live preview swatch */}
      <div className="border-t border-[#e8e8e8] pt-2">
        <Label>Preview</Label>
        <div
          className="relative rounded h-12 w-full overflow-hidden"
          style={{
            backgroundImage: draft.opacity < 1 ? 'linear-gradient(45deg,#ccc 25%,transparent 25%),linear-gradient(-45deg,#ccc 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#ccc 75%),linear-gradient(-45deg,transparent 75%,#ccc 75%)' : undefined,
            backgroundSize: draft.opacity < 1 ? '8px 8px' : undefined,
            backgroundPosition: draft.opacity < 1 ? '0 0,0 4px,4px -4px,-4px 0' : undefined,
            backgroundColor: draft.opacity < 1 ? '#fff' : draft.color,
          }}
        >
          {draft.opacity < 1 && <div className="absolute inset-0" style={{ backgroundColor: draft.color, opacity: draft.opacity }} />}
          {draft.metalness > 0.5 && <div className="absolute inset-0" style={{ background: 'linear-gradient(135deg,rgba(255,255,255,0.4) 0%,transparent 55%)' }} />}
          <div className="absolute bottom-1 right-1.5 text-[9px] text-white/80 drop-shadow">{draft.finish}</div>
        </div>
      </div>
    </div>
  );
}

// ─── AI Tab ───────────────────────────────────────────────────────────────────

function AITab({ aiStyle, setAiStyle, materials, selectedIds, applyMaterial }: {
  aiStyle: string | null;
  setAiStyle: (s: string | null) => void;
  materials: MaterialDef[];
  selectedIds: string[];
  applyMaterial: (ids: string[], matId: string) => void;
}) {
  const objects = useEditorStore((s) => s.scene.objects);
  const [roomType, setRoomType] = useState<string | null>(null);
  const styles = Object.keys(STYLE_PACKS);
  const roomTypes = Object.keys(ROOM_RECOMMENDATIONS);
  const pack = aiStyle ? STYLE_PACKS[aiStyle] : null;
  const roomRecs = roomType ? ROOM_RECOMMENDATIONS[roomType].map(id => materials.find(m => m.id === id)).filter(Boolean) as MaterialDef[] : [];

  function roleForObject(obj: any): string {
    if (obj.type === 'wall') return 'wall';
    if (obj.type === 'floor') return 'floor';
    if (obj.name?.toLowerCase().includes('counter') || obj.name?.toLowerCase().includes('granite')) return 'counter';
    if (obj.name?.toLowerCase().includes('cabinet') || obj.name?.toLowerCase().includes('kitchen') || obj.name?.toLowerCase().includes('wardrobe')) return 'cabinet';
    return 'trim';
  }

  function getMat(id: string) {
    return materials.find((m) => m.id === id);
  }

  function applyAll() {
    if (!pack) return;
    for (const id of selectedIds) {
      const obj = objects.find((o) => o.id === id);
      if (!obj) continue;
      const role = roleForObject(obj);
      const matId = pack[role] ?? Object.values(pack)[0];
      applyMaterial([id], matId);
    }
  }

  return (
    <div className="flex-1 overflow-y-auto p-3 space-y-3">
      {/* Room type quick filter */}
      <div>
        <div className="text-[9px] text-[#888] uppercase tracking-wide font-medium mb-1.5">Room Type</div>
        <div className="flex gap-1 overflow-x-auto scrollbar-hide pb-0.5">
          {roomTypes.map((rt) => (
            <button
              key={rt}
              onClick={() => setRoomType(roomType === rt ? null : rt)}
              className={`px-2 py-0.5 rounded text-[9px] font-medium whitespace-nowrap transition-colors capitalize ${
                roomType === rt ? 'bg-blue-600 text-white' : 'bg-[#ebebeb] text-[#555] hover:bg-[#ddd]'
              }`}
            >
              {rt}
            </button>
          ))}
        </div>
      </div>

      {/* Room recommendations */}
      {roomRecs.length > 0 && (
        <div className="border border-[#e0e0e0] rounded p-2 space-y-1.5">
          <div className="text-[10px] font-medium text-[#333] capitalize">{roomType} Materials</div>
          <div className="flex gap-1.5 flex-wrap">
            {roomRecs.map((m) => (
              <button
                key={m.id}
                title={m.name}
                onClick={() => applyMaterial(selectedIds, m.id)}
                disabled={selectedIds.length === 0}
                className="flex flex-col items-center gap-0.5 disabled:opacity-40"
              >
                <div className="w-8 h-8 rounded border border-[#e0e0e0]" style={{ backgroundColor: m.color }} />
                <span className="text-[8px] text-[#666] max-w-[32px] truncate">{m.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Style packs */}
      <div>
        <div className="text-[9px] text-[#888] uppercase tracking-wide font-medium mb-1.5">Style Packs</div>
        <div className="grid grid-cols-2 gap-1.5">
          {styles.map((s) => (
            <button
              key={s}
              onClick={() => setAiStyle(aiStyle === s ? null : s)}
              className={`p-2 rounded border text-left transition-all ${
                aiStyle === s ? 'border-blue-500 bg-blue-50' : 'border-[#e0e0e0] hover:border-[#b0b0b0]'
              }`}
            >
              <div className="flex gap-1 mb-1.5">
                {Object.values(STYLE_PACKS[s]).slice(0, 4).map((matId) => {
                  const m = getMat(matId);
                  return m ? <div key={matId} className="w-4 h-4 rounded-full border border-white/50" style={{ backgroundColor: m.color }} /> : null;
                })}
              </div>
              <div className="text-[10px] font-semibold capitalize text-[#222]">{s}</div>
            </button>
          ))}
        </div>
      </div>

      {pack && (
        <div className="border border-[#e0e0e0] rounded p-2 space-y-1.5">
          <div className="text-[10px] font-medium text-[#333] mb-1">Suggested Materials</div>
          {Object.entries(pack).map(([role, matId]) => {
            const m = getMat(matId);
            if (!m) return null;
            return (
              <div key={role} className="flex items-center gap-2">
                <div className="w-5 h-5 rounded border border-[#e0e0e0] shrink-0" style={{ backgroundColor: m.color }} />
                <div className="flex-1">
                  <div className="text-[9px] text-[#888] capitalize">{role}</div>
                  <div className="text-[10px] text-[#222]">{m.name}</div>
                </div>
                <span className="text-[9px] text-[#aaa]">₹{m.costPerSqFt}</span>
              </div>
            );
          })}
          <button
            onClick={applyAll}
            disabled={selectedIds.length === 0}
            className={`w-full mt-2 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded text-[10px] font-medium transition-colors ${
              selectedIds.length > 0 ? 'bg-blue-600 text-white hover:bg-blue-500' : 'bg-[#e8e8e8] text-[#aaa] cursor-not-allowed'
            }`}
          >
            <Wand2 size={10} /> Apply to selection
          </button>
          {selectedIds.length === 0 && (
            <div className="text-[9px] text-[#f59e0b] text-center">Select objects in viewport first</div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Cost Tab ─────────────────────────────────────────────────────────────────

function CostTab({ materials }: { materials: MaterialDef[] }) {
  const objects = useEditorStore((s) => s.scene.objects);

  // Estimate area per object (rough bounding-box surface area)
  const rows = useMemo(() => {
    const results: { id: string; name: string; matName: string; area: number; cost: number; color: string }[] = [];
    for (const obj of objects) {
      if (!obj.materialId) continue;
      const mat = materials.find((m) => m.id === obj.materialId);
      if (!mat) continue;
      let area = 1;
      if (obj.type === 'wall') {
        const w = obj as any;
        const dx = w.end[0] - w.start[0], dz = w.end[1] - w.start[1];
        area = Math.sqrt(dx * dx + dz * dz) * (w.height || 2.4);
      } else if (obj.type === 'floor') {
        const f = obj as any;
        if (f.points && f.points.length >= 3) {
          let a = 0;
          for (let i = 0; i < f.points.length; i++) {
            const j = (i + 1) % f.points.length;
            a += f.points[i][0] * f.points[j][1];
            a -= f.points[j][0] * f.points[i][1];
          }
          area = Math.abs(a) / 2;
        }
      } else if (obj.type === 'profile') {
        const p = obj as any;
        if (p.points && p.points.length >= 3) {
          let a = 0;
          for (let i = 0; i < p.points.length; i++) {
            const j = (i + 1) % p.points.length;
            a += p.points[i][0] * p.points[j][1];
            a -= p.points[j][0] * p.points[i][1];
          }
          const baseArea = Math.abs(a) / 2;
          if (p.extrudeHeight > 0) {
            let perimeter = 0;
            for (let i = 0; i < p.points.length; i++) {
              const j = (i + 1) % p.points.length;
              const dx = p.points[j][0] - p.points[i][0];
              const dz = p.points[j][1] - p.points[i][1];
              perimeter += Math.sqrt(dx * dx + dz * dz);
            }
            area = baseArea + perimeter * p.extrudeHeight;
          } else {
            area = baseArea;
          }
        }
      } else if (obj.type === 'box') {
        const d = (obj as any).dimensions;
        area = 2 * ((d.width ?? 1) * (d.height ?? 1) + (d.width ?? 1) * (d.depth ?? 1) + (d.height ?? 1) * (d.depth ?? 1));
      }
      const sqft = area * 10.76;
      results.push({ id: obj.id, name: obj.name, matName: mat.name, area: sqft, cost: sqft * mat.costPerSqFt, color: mat.color });
    }
    return results;
  }, [objects, materials]);

  const total = rows.reduce((s, r) => s + r.cost, 0);
  const assignedCount = objects.filter((o) => o.materialId).length;

  return (
    <div className="flex-1 overflow-y-auto p-2 space-y-2">
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5">
          <Calculator size={11} className="text-[#888]" />
          <span className="text-[10px] text-[#888] font-medium uppercase tracking-wide">Cost Estimate</span>
        </div>
        <span className="text-[9px] text-[#aaa]">{assignedCount}/{objects.length} objects</span>
      </div>

      {rows.length === 0 && (
        <div className="px-1 py-3 text-center space-y-1">
          <div className="text-[10px] text-[#888]">
            {objects.length === 0
              ? 'Add objects to the scene first.'
              : `${objects.length - assignedCount} object${objects.length - assignedCount !== 1 ? 's' : ''} need a material.`}
          </div>
          <div className="text-[9px] text-[#aaa]">Select objects → Library tab → Apply</div>
        </div>
      )}

      {rows.map((r) => (
        <div key={r.id} className="flex items-center gap-2 px-1 py-1 rounded hover:bg-[#f5f5f5]">
          <div className="w-3 h-3 rounded-sm shrink-0 border border-[#e0e0e0]" style={{ backgroundColor: r.color }} />
          <div className="flex-1 min-w-0">
            <div className="text-[10px] text-[#222] truncate">{r.name}</div>
            <div className="text-[9px] text-[#888]">{r.matName} · {r.area.toFixed(1)} sqft</div>
          </div>
          <div className="text-[10px] font-medium text-[#333] shrink-0">₹{Math.round(r.cost).toLocaleString()}</div>
        </div>
      ))}

      {rows.length > 0 && (
        <div className="border-t border-[#e0e0e0] pt-2 flex justify-between items-center px-1">
          <span className="text-[10px] font-semibold text-[#333]">Total</span>
          <span className="text-[11px] font-bold text-blue-600">₹{Math.round(total).toLocaleString()}</span>
        </div>
      )}
    </div>
  );
}

// ─── Shared UI helpers ────────────────────────────────────────────────────────

function Label({ children }: { children: React.ReactNode }) {
  return <div className="text-[9px] text-[#888] uppercase tracking-wide font-medium mb-1">{children}</div>;
}

function SliderField({ label, value, min, max, step, onChange, onCommit }: {
  label: string; value: number; min: number; max: number; step: number;
  onChange: (v: number) => void;
  onCommit?: () => void;
}) {
  return (
    <div className="mb-1.5">
      {label && <div className="flex justify-between mb-0.5">
        <Label>{label}</Label>
        <span className="text-[9px] text-[#888]">{value.toFixed(step < 1 ? 2 : 0)}</span>
      </div>}
      <input
        type="range"
        min={min} max={max} step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        onMouseUp={onCommit}
        onTouchEnd={onCommit}
        className="w-full h-1.5 accent-blue-500"
      />
    </div>
  );
}
