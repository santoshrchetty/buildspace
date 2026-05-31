'use client';

const PALETTES = {
  candy: ['#FF6B9D', '#FF8A65', '#FFD54F', '#81C784', '#4FC3F7', '#BA68C8'],
  nature: ['#66BB6A', '#8D6E63', '#4FC3F7', '#FFD54F', '#EF5350', '#FFFFFF'],
  ocean: ['#0288D1', '#4FC3F7', '#80DEEA', '#B2EBF2', '#E0F7FA', '#FFD54F'],
};

type PaletteType = keyof typeof PALETTES;

interface ColorPickerProps {
  visible: boolean;
  onSelect: (color: string) => void;
  onClose: () => void;
}

export function ColorPicker({ visible, onSelect, onClose }: ColorPickerProps) {
  if (!visible) return null;

  return (
    <div className="absolute bottom-28 left-1/2 -translate-x-1/2 z-30">
      <div className="bg-white/95 backdrop-blur-sm rounded-3xl p-5 shadow-2xl border-2 border-yellow-200">
        <div className="flex flex-col gap-3">
          {Object.entries(PALETTES).map(([name, colors]) => (
            <div key={name} className="flex gap-2 items-center">
              <span className="text-lg w-6">
                {name === 'candy' ? '🍬' : name === 'nature' ? '🌿' : '🌊'}
              </span>
              <div className="flex gap-2">
                {colors.map((color) => (
                  <button
                    key={color}
                    onClick={() => { onSelect(color); onClose(); }}
                    className="w-10 h-10 rounded-full border-3 border-white shadow-md hover:scale-110 active:scale-95 transition-transform"
                    style={{ backgroundColor: color, borderWidth: 3 }}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
        <button
          onClick={onClose}
          className="mt-3 w-full py-2 rounded-full bg-gray-100 text-gray-500 text-sm font-bold hover:bg-gray-200 transition-colors"
        >
          ✕ Close
        </button>
      </div>
    </div>
  );
}
