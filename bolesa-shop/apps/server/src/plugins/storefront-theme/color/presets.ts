import { generatePalette } from './palette';
import {
    diffScheme,
    hasOverrides,
    mergeScheme,
    sanitizeOverrides,
    ThemeColorError,
} from './theme-state';
import {
    DEFAULT_DARK,
    DEFAULT_LIGHT,
    type ColorOverrides,
    type ColorScheme,
} from './tokens';

/**
 * Built-in storefront themes. They are code, not database rows.
 * Classic matches the storefront stylesheet, so a channel that has never
 * picked a theme still emits no CSS. Other presets are generated palettes
 * frozen at load so a later generator change cannot rewrite saved stores.
 */
export const CLASSIC_PRESET_ID = 'classic';

export interface ThemePreset {
    id: string;
    name: string;
    description: string;
    light: ColorScheme;
    dark: ColorScheme;
}

export interface PresetOverrides {
    light: ColorOverrides;
    dark: ColorOverrides;
}

export type PresetLibrary = Record<string, PresetOverrides>;

function freezeScheme(scheme: ColorScheme): ColorScheme {
    return Object.freeze({ ...scheme });
}

function generated(id: string, name: string, description: string, brand: string): ThemePreset {
    return Object.freeze({
        id,
        name,
        description,
        light: freezeScheme(generatePalette(brand, 'light')),
        dark: freezeScheme(generatePalette(brand, 'dark')),
    });
}

export const THEME_PRESETS: readonly ThemePreset[] = Object.freeze([
    Object.freeze({
        id: CLASSIC_PRESET_ID,
        name: 'Classic',
        description: 'Slate and white. This is the storefront look before a theme is chosen.',
        light: freezeScheme(DEFAULT_LIGHT),
        dark: freezeScheme(DEFAULT_DARK),
    }),
    generated(
        'modern',
        'Modern',
        'Teal actions on quiet, tinted surfaces.',
        '#0f766e',
    ),
    generated(
        'bold',
        'Bold',
        'Rose actions with the same readable status colors.',
        '#9f1239',
    ),
]);

const PRESET_BY_ID = new Map(THEME_PRESETS.map(preset => [preset.id, preset]));

export function presetById(id: string | null | undefined): ThemePreset | null {
    if (!id) {
        return null;
    }
    return PRESET_BY_ID.get(id) ?? null;
}

export function classicPreset(): ThemePreset {
    return PRESET_BY_ID.get(CLASSIC_PRESET_ID)!;
}

export interface ResolvedChannelTheme {
    presetId: string;
    presetKnown: boolean;
    customized: boolean;
    light: ColorScheme;
    dark: ColorScheme;
    lightOverrides: ColorOverrides;
    darkOverrides: ColorOverrides;
    /** Diff against the stylesheet, which is what the Shop API emits. */
    cssLight: ColorOverrides;
    cssDark: ColorOverrides;
}

/**
 * Preset defaults, then this channel's overrides. An unknown preset id does
 * not receive those overrides: they belong to a theme that is no longer
 * defined, so the storefront falls back to Classic until a known theme is saved.
 */
export function resolveChannelTheme(
    stored: {
        presetId?: string | null;
        light?: unknown;
        dark?: unknown;
    } | null,
): ResolvedChannelTheme {
    const requestedId =
        stored?.presetId && stored.presetId.trim() ? stored.presetId.trim() : CLASSIC_PRESET_ID;
    const preset = presetById(requestedId);
    if (!preset) {
        const classic = classicPreset();
        return {
            presetId: requestedId,
            presetKnown: false,
            customized: false,
            light: classic.light,
            dark: classic.dark,
            lightOverrides: {},
            darkOverrides: {},
            cssLight: {},
            cssDark: {},
        };
    }
    const lightOverrides = sanitizeOverrides(stored?.light);
    const darkOverrides = sanitizeOverrides(stored?.dark);
    const light = mergeScheme(preset.light, lightOverrides);
    const dark = mergeScheme(preset.dark, darkOverrides);
    return {
        presetId: preset.id,
        presetKnown: true,
        customized: hasOverrides(lightOverrides) || hasOverrides(darkOverrides),
        light,
        dark,
        lightOverrides,
        darkOverrides,
        cssLight: diffScheme(DEFAULT_LIGHT, light),
        cssDark: diffScheme(DEFAULT_DARK, dark),
    };
}

/** Keep every stored theme key. Invalid colors inside a key are dropped. */
export function sanitizeLibrary(input: unknown): PresetLibrary {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return {};
    }
    const library: PresetLibrary = {};
    for (const [id, value] of Object.entries(input)) {
        if (!id.trim() || !value || typeof value !== 'object' || Array.isArray(value)) {
            continue;
        }
        const record = value as { light?: unknown; dark?: unknown };
        library[id] = {
            light: sanitizeOverrides(record.light),
            dark: sanitizeOverrides(record.dark),
        };
    }
    return library;
}

export interface ThemeSelectionResult {
    presetId: string;
    light: ColorOverrides;
    dark: ColorOverrides;
    library: PresetLibrary;
    customized: boolean;
}

/**
 * Diff the edited schemes against the chosen preset. Overrides from the
 * previous preset are archived under that preset's id and are not copied onto
 * the new one. The preset objects themselves are not written.
 */
export function applyThemeSelection(input: {
    currentPresetId: string | null | undefined;
    currentLight: unknown;
    currentDark: unknown;
    library: unknown;
    nextPresetId: string;
    editedLight: ColorScheme;
    editedDark: ColorScheme;
}): ThemeSelectionResult {
    const next = presetById(input.nextPresetId);
    if (!next) {
        throw new ThemeColorError(`Unknown theme "${input.nextPresetId}"`);
    }
    const currentId = input.currentPresetId?.trim() || CLASSIC_PRESET_ID;
    const library = sanitizeLibrary(input.library);
    if (currentId !== next.id) {
        const archivedLight = sanitizeOverrides(input.currentLight);
        const archivedDark = sanitizeOverrides(input.currentDark);
        const worthKeeping =
            !presetById(currentId) || hasOverrides(archivedLight) || hasOverrides(archivedDark);
        if (worthKeeping) {
            library[currentId] = { light: archivedLight, dark: archivedDark };
        }
        delete library[next.id];
    }
    const light = diffScheme(next.light, input.editedLight);
    const dark = diffScheme(next.dark, input.editedDark);
    return {
        presetId: next.id,
        light,
        dark,
        library,
        customized: hasOverrides(light) || hasOverrides(dark),
    };
}

/**
 * Colors to show when the merchant highlights a theme that is not saved yet.
 * The active theme keeps its saved colors. Any other theme uses the colors
 * archived for that id, or the preset itself.
 */
export function colorsForPresetSelection(
    presetId: string,
    saved: {
        presetId: string;
        light: ColorScheme;
        dark: ColorScheme;
        library: PresetLibrary;
    },
): { light: ColorScheme; dark: ColorScheme } {
    const preset = presetById(presetId);
    if (!preset) {
        const classic = classicPreset();
        return { light: classic.light, dark: classic.dark };
    }
    if (presetId === saved.presetId && presetById(saved.presetId)) {
        return { light: saved.light, dark: saved.dark };
    }
    const archived = saved.library[presetId];
    return {
        light: mergeScheme(preset.light, archived?.light),
        dark: mergeScheme(preset.dark, archived?.dark),
    };
}
