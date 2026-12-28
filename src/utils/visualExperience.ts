export const VISUAL_EXPERIENCE_KEY = 'obra:visual-experience:v1';
export const visualModes = ['light', 'balanced', 'full'] as const;
export type VisualMode = typeof visualModes[number];
export const visualFlags = ['cursor','cinematicIntro','vehicle3d','house3d','opticalGlass'] as const;
export type VisualFlag = typeof visualFlags[number];
export type VisualPreference = {version: 1; mode: VisualMode; overrides: Partial<Record<VisualFlag,boolean>>};
export const visualDefaults: VisualPreference = {version: 1, mode: 'full', overrides: {}};
export const visualLabels: Record<VisualMode,string> = {light:'Leve',balanced:'Equilibrado',full:'Completo'};

export function parseVisualPreference(raw: string | null): VisualPreference {
  try {
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (typeof value !== 'object' || !value || !('version' in value) || value.version !== 1 ||
        !('mode' in value) || !visualModes.includes(value.mode as VisualMode)) return visualDefaults;
    const overrides: VisualPreference['overrides'] = {};
    if ('overrides' in value && typeof value.overrides === 'object' && value.overrides) {
      for (const flag of visualFlags) {
        const option = (value.overrides as Record<string,unknown>)[flag];
        if (typeof option === 'boolean') overrides[flag] = option;
      }
    }
    return {version:1, mode:value.mode as VisualMode, overrides};
  } catch { return visualDefaults; }
}

const balanced = new Set<VisualFlag>(['house3d','vehicle3d']);
export function visualEnabled(preference: VisualPreference, flag: VisualFlag): boolean {
  return preference.overrides[flag] ?? (preference.mode === 'full' || preference.mode === 'balanced' && balanced.has(flag));
}

// A new preset must not silently re-enable an expensive opt-in from
// another preset. Explicit opt-outs remain sticky until the user resets them.
export function changeVisualMode(preference: VisualPreference, mode: VisualMode): VisualPreference {
  if (preference.mode === mode) return preference;
  const overrides: VisualPreference['overrides'] = {};
  for (const flag of visualFlags) {
    if (preference.overrides[flag] === false) overrides[flag] = false;
  }
  return {...preference,mode,overrides};
}
