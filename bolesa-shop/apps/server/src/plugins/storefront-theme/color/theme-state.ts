import { normalizeHex } from './palette';
import {
    COLOR_TOKENS,
    DEFAULT_SCHEMES,
    isColorTokenId,
    type ColorOverrides,
    type ColorScheme,
} from './tokens';

export class ThemeColorError extends Error {}

export function mergeScheme(defaults: ColorScheme, overrides: ColorOverrides | null | undefined): ColorScheme {
    const scheme: ColorScheme = { ...defaults };
    if (!overrides) {
        return scheme;
    }
    for (const token of COLOR_TOKENS) {
        const hex = normalizeHex(overrides[token.id]);
        if (hex) {
            scheme[token.id] = hex;
        }
    }
    return scheme;
}

export function diffScheme(defaults: ColorScheme, edited: ColorScheme): ColorOverrides {
    const overrides: ColorOverrides = {};
    for (const token of COLOR_TOKENS) {
        const hex = normalizeHex(edited[token.id]);
        if (hex && hex !== defaults[token.id]) {
            overrides[token.id] = hex;
        }
    }
    return overrides;
}

export function schemesEqual(left: ColorScheme, right: ColorScheme): boolean {
    return COLOR_TOKENS.every(token => left[token.id] === right[token.id]);
}

/**
 * Accept a dashboard payload. Unknown keys are ignored so a newer client can
 * send fields this version does not store yet. Invalid colors are rejected.
 */
export function parseSchemeInput(input: unknown, label: string): ColorOverrides {
    if (input == null) {
        return {};
    }
    if (typeof input !== 'object' || Array.isArray(input)) {
        throw new ThemeColorError(`${label} must be an object of hex colors`);
    }
    const overrides: ColorOverrides = {};
    for (const [key, value] of Object.entries(input)) {
        if (!isColorTokenId(key)) {
            continue;
        }
        if (value == null || value === '') {
            continue;
        }
        const hex = normalizeHex(value);
        if (!hex) {
            throw new ThemeColorError(`${label}.${key} must be a hex color such as #0f766e`);
        }
        overrides[key] = hex;
    }
    return overrides;
}

/** Drop anything that is not a known token with a hex value. Never throws. */
export function sanitizeOverrides(input: unknown): ColorOverrides {
    let value = input;
    if (typeof value === 'string') {
        try {
            value = JSON.parse(value) as unknown;
        } catch {
            return {};
        }
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return {};
    }
    const overrides: ColorOverrides = {};
    for (const token of COLOR_TOKENS) {
        const hex = normalizeHex((value as Record<string, unknown>)[token.id]);
        if (hex) {
            overrides[token.id] = hex;
        }
    }
    return overrides;
}

export function resolveSchemes(stored: { light?: unknown; dark?: unknown } | null): {
    customized: boolean;
    light: ColorScheme;
    dark: ColorScheme;
    lightOverrides: ColorOverrides;
    darkOverrides: ColorOverrides;
} {
    const lightOverrides = sanitizeOverrides(stored?.light);
    const darkOverrides = sanitizeOverrides(stored?.dark);
    return {
        customized: hasOverrides(lightOverrides) || hasOverrides(darkOverrides),
        light: mergeScheme(DEFAULT_SCHEMES.light, lightOverrides),
        dark: mergeScheme(DEFAULT_SCHEMES.dark, darkOverrides),
        lightOverrides,
        darkOverrides,
    };
}

export function overridesFromEdited(light: ColorScheme, dark: ColorScheme): {
    light: ColorOverrides;
    dark: ColorOverrides;
    customized: boolean;
} {
    const lightOverrides = diffScheme(DEFAULT_SCHEMES.light, light);
    const darkOverrides = diffScheme(DEFAULT_SCHEMES.dark, dark);
    return {
        light: lightOverrides,
        dark: darkOverrides,
        customized: hasOverrides(lightOverrides) || hasOverrides(darkOverrides),
    };
}

export function hasOverrides(overrides: ColorOverrides): boolean {
    return COLOR_TOKENS.some(token => overrides[token.id] != null);
}

export function belongsToChannel(channelIds: ReadonlyArray<string | number>, channelId: string | number): boolean {
    const expected = String(channelId);
    return channelIds.some(id => String(id) === expected);
}

export function themeForChannel<T extends { channelIds: ReadonlyArray<string | number> }>(
    rows: readonly T[],
    channelId: string | number,
): T | null {
    return rows.find(row => belongsToChannel(row.channelIds, channelId)) ?? null;
}
