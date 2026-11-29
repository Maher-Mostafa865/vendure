/// <reference path="./culori.d.ts" />
import { clampChroma, converter, formatHex, parse, wcagContrast } from 'culori';

import { type ColorScheme, type ColorSchemeName } from './tokens';

const toOklch = converter('oklch');
const PAPER = '#ffffff';
const INK = '#111827';
const FALLBACK_HUE = 264.7;

export function normalizeHex(value: unknown): string | null {
    if (typeof value !== 'string') {
        return null;
    }
    const match = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(value.trim());
    if (!match) {
        return null;
    }
    let hex = match[1].toLowerCase();
    if (hex.length === 3) {
        hex = hex
            .split('')
            .map(channel => channel + channel)
            .join('');
    }
    return `#${hex}`;
}

export function contrastRatio(foreground: string, background: string): number {
    const ratio = wcagContrast(foreground, background);
    return typeof ratio === 'number' && Number.isFinite(ratio) ? ratio : 1;
}

/** White or near-black, whichever is more readable on the given background. */
export function readableForeground(background: string): string {
    const paper = contrastRatio(PAPER, background);
    const ink = contrastRatio(INK, background);
    return paper >= ink ? PAPER : INK;
}

type Ok = { l: number; c: number; h: number };

function readOklch(color: string): Ok | null {
    const parsed = parse(color);
    if (!parsed) {
        return null;
    }
    const oklch = toOklch(parsed);
    if (!oklch || oklch.l == null) {
        return null;
    }
    return {
        l: oklch.l,
        c: oklch.c ?? 0,
        h: oklch.h ?? FALLBACK_HUE,
    };
}

function clampUnit(value: number): number {
    return Math.min(1, Math.max(0, value));
}

function hexFrom(color: Ok): string {
    const inGamut = clampChroma(
        { mode: 'oklch', l: clampUnit(color.l), c: Math.max(0, color.c), h: color.h },
        'oklch',
    );
    return formatHex(inGamut) ?? INK;
}

function withContrast(color: Ok, against: string, minimum = 4.5): string {
    const againstLightness = readOklch(against)?.l ?? 1;
    const step = againstLightness > 0.5 ? -0.03 : 0.03;
    let current = { ...color };
    for (let attempt = 0; attempt < 24; attempt++) {
        const hex = hexFrom(current);
        if (contrastRatio(hex, against) >= minimum) {
            return hex;
        }
        current = { ...current, l: Math.min(0.98, Math.max(0.02, current.l + step)) };
    }
    return readableForeground(against);
}

/**
 * Build a full light or dark scheme from one brand color.
 * Surfaces stay in the brand hue at low chroma. Status colors stay
 * recognizably green, amber, and red, with foregrounds chosen for contrast.
 */
export function generatePalette(primaryInput: string, mode: ColorSchemeName): ColorScheme {
    const primary = normalizeHex(primaryInput);
    const seed = primary ? readOklch(primary) : null;
    if (!primary || !seed) {
        throw new Error('Primary color must be a hex value such as #0f766e');
    }

    const hue = seed.h;
    const brandChroma = seed.c;
    const accentChroma = Math.min(0.045, Math.max(0.012, brandChroma * 0.35));
    const ringChroma = Math.min(0.08, Math.max(0.02, brandChroma * 0.45));

    if (mode === 'light') {
        const background = hexFrom({ l: 0.99, c: 0.004, h: hue });
        const surface = '#ffffff';
        const secondary = hexFrom({ l: 0.96, c: 0.012, h: hue });
        const muted = hexFrom({ l: 0.965, c: 0.008, h: hue });
        const accent = hexFrom({ l: 0.94, c: accentChroma, h: hue });
        const success = '#15803d';
        const warning = '#b45309';
        const destructive = '#dc2626';
        return {
            primary,
            primaryForeground: readableForeground(primary),
            secondary,
            secondaryForeground: withContrast({ l: 0.28, c: Math.min(0.05, brandChroma), h: hue }, secondary),
            background,
            foreground: withContrast({ l: 0.22, c: 0.03, h: hue }, background, 7),
            surface,
            surfaceForeground: withContrast({ l: 0.22, c: 0.03, h: hue }, surface, 7),
            muted,
            mutedForeground: withContrast({ l: 0.46, c: 0.02, h: hue }, muted),
            border: hexFrom({ l: 0.9, c: 0.01, h: hue }),
            input: hexFrom({ l: 0.9, c: 0.01, h: hue }),
            ring: hexFrom({ l: 0.66, c: ringChroma, h: hue }),
            accent,
            accentForeground: withContrast({ l: 0.28, c: Math.min(0.05, brandChroma), h: hue }, accent),
            success,
            successForeground: readableForeground(success),
            warning,
            warningForeground: readableForeground(warning),
            destructive,
            destructiveForeground: readableForeground(destructive),
        };
    }

    const background = hexFrom({ l: 0.18, c: 0.022, h: hue });
    const surface = hexFrom({ l: 0.23, c: 0.026, h: hue });
    const secondary = hexFrom({ l: 0.3, c: 0.02, h: hue });
    const muted = hexFrom({ l: 0.3, c: 0.016, h: hue });
    const accent = hexFrom({ l: 0.32, c: Math.min(0.04, Math.max(0.016, accentChroma)), h: hue });
    let darkPrimary = primary;
    if (contrastRatio(primary, background) < 3) {
        darkPrimary = hexFrom({
            l: Math.max(seed.l, 0.74),
            c: Math.max(0.06, Math.min(brandChroma, 0.14)),
            h: hue,
        });
    }
    const success = '#4ade80';
    const warning = '#fbbf24';
    const destructive = '#f87171';
    return {
        primary: darkPrimary,
        primaryForeground: readableForeground(darkPrimary),
        secondary,
        secondaryForeground: withContrast({ l: 0.96, c: 0.01, h: hue }, secondary),
        background,
        foreground: withContrast({ l: 0.96, c: 0.008, h: hue }, background, 7),
        surface,
        surfaceForeground: withContrast({ l: 0.96, c: 0.008, h: hue }, surface, 7),
        muted,
        mutedForeground: withContrast({ l: 0.76, c: 0.02, h: hue }, muted),
        border: hexFrom({ l: 0.36, c: 0.016, h: hue }),
        input: hexFrom({ l: 0.36, c: 0.016, h: hue }),
        ring: hexFrom({ l: 0.7, c: ringChroma, h: hue }),
        accent,
        accentForeground: withContrast({ l: 0.96, c: 0.01, h: hue }, accent),
        success,
        successForeground: readableForeground(success),
        warning,
        warningForeground: readableForeground(warning),
        destructive,
        destructiveForeground: readableForeground(destructive),
    };
}
