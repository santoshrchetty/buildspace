export const UNIT_SYSTEMS = ['m', 'cm', 'mm', 'ft', 'in'] as const;
export type UnitSystem = (typeof UNIT_SYSTEMS)[number];

// Internal unit is always meters. These convert display ↔ internal.
const TO_METERS: Record<UnitSystem, number> = {
  m: 1,
  cm: 0.01,
  mm: 0.001,
  ft: 0.3048,
  in: 0.0254,
};

const FROM_METERS: Record<UnitSystem, number> = {
  m: 1,
  cm: 100,
  mm: 1000,
  ft: 3.28084,
  in: 39.3701,
};

/** Convert a value from display unit to internal meters */
export function toMeters(value: number, unit: UnitSystem): number {
  return value * TO_METERS[unit];
}

/** Convert a value from internal meters to display unit */
export function fromMeters(value: number, unit: UnitSystem): number {
  return value * FROM_METERS[unit];
}

/** Format a meter value for display in the given unit */
export function formatUnit(meters: number, unit: UnitSystem, decimals = 2): string {
  const val = fromMeters(meters, unit);
  return `${val.toFixed(decimals)} ${unit}`;
}
