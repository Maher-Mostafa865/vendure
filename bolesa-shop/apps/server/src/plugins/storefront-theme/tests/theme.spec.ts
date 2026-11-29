import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { converter } from 'culori';

import { isSafeThemeCss, themeToCss } from '../color/css';
import { contrastRatio, generatePalette, normalizeHex, readableForeground } from '../color/palette';
import {
    applyThemeSelection,
    CLASSIC_PRESET_ID,
    classicPreset,
    colorsForPresetSelection,
    presetById,
    resolveChannelTheme,
    sanitizeLibrary,
    THEME_PRESETS,
} from '../color/presets';
import {
    COLOR_TOKENS,
    DEFAULT_DARK,
    DEFAULT_LIGHT,
    type ColorScheme,
    type ColorTokenId,
} from '../color/tokens';
import {
    diffScheme,
    mergeScheme,
    overridesFromEdited,
    parseSchemeInput,
    resolveSchemes,
    sanitizeOverrides,
    themeForChannel,
    ThemeColorError,
} from '../color/theme-state';

const toOklch = converter('oklch');

const PAIRS: Array<[ColorTokenId, ColorTokenId]> = [
    ['primaryForeground', 'primary'],
    ['secondaryForeground', 'secondary'],
    ['foreground', 'background'],
    ['surfaceForeground', 'surface'],
    ['mutedForeground', 'muted'],
    ['accentForeground', 'accent'],
    ['successForeground', 'success'],
    ['warningForeground', 'warning'],
    ['destructiveForeground', 'destructive'],
];

function hueOf(hex: string): number | undefined {
    const parsed = toOklch(hex);
    return parsed && 'h' in parsed ? parsed.h : undefined;
}

function assertReadable(scheme: ColorScheme) {
    for (const [foreground, background] of PAIRS) {
        const ratio = contrastRatio(scheme[foreground], scheme[background]);
        assert.ok(
            ratio >= 4.5,
            `${foreground} on ${background} is ${ratio.toFixed(2)}, below 4.5 (${scheme[foreground]} on ${scheme[background]})`,
        );
    }
    assert.ok(contrastRatio(scheme.success, scheme.background) >= 4.5);
    assert.ok(contrastRatio(scheme.warning, scheme.background) >= 4.5);
    assert.ok(contrastRatio(scheme.destructive, scheme.background) >= 4.5);
}

describe('hex validation', () => {
    it('normalizes 3- and 6-digit hex and rejects everything else', () => {
        assert.equal(normalizeHex('#0F766E'), '#0f766e');
        assert.equal(normalizeHex('abc'), '#aabbcc');
        assert.equal(normalizeHex('  #fff  '), '#ffffff');
        for (const invalid of ['red', 'rgb(0,0,0)', '#gg0000', '#12345', '', 'javascript:alert(1)', '#ffffff;color:red', null, 12]) {
            assert.equal(normalizeHex(invalid), null);
        }
    });

    it('rejects invalid colors before they can be stored', () => {
        assert.throws(
            () => parseSchemeInput({ primary: '#fff; } body{background:url(1)' }, 'light'),
            ThemeColorError,
        );
        assert.throws(() => parseSchemeInput(['#fff'], 'light'), ThemeColorError);
        assert.deepEqual(parseSchemeInput({ primary: '#abc', unknown: '#111111' }, 'light'), {
            primary: '#aabbcc',
        });
    });

    it('drops corrupt stored values instead of applying them', () => {
        assert.deepEqual(sanitizeOverrides({ primary: 'red', background: '#ffffff' }), { background: '#ffffff' });
        assert.deepEqual(sanitizeOverrides('not-json'), {});
        assert.deepEqual(sanitizeOverrides(null), {});
    });
});

describe('palette generation', () => {
    it('keeps the chosen light primary and paints readable companion colors', () => {
        const light = generatePalette('#0F766E', 'light');
        const dark = generatePalette('#0f766e', 'dark');
        assert.equal(light.primary, '#0f766e');
        assertReadable(light);
        assertReadable(dark);
        for (const token of COLOR_TOKENS) {
            assert.match(light[token.id], /^#[0-9a-f]{6}$/);
            assert.match(dark[token.id], /^#[0-9a-f]{6}$/);
        }
    });

    it('stays in the brand hue for surfaces, borders, and accents', () => {
        const light = generatePalette('#7c3aed', 'light');
        const brandHue = hueOf(light.primary)!;
        for (const token of ['secondary', 'accent', 'border', 'ring', 'muted'] as const) {
            const hue = hueOf(light[token])!;
            const distance = Math.min(Math.abs(hue - brandHue), 360 - Math.abs(hue - brandHue));
            assert.ok(distance < 12, `${token} hue drifted ${distance.toFixed(1)}° from the brand`);
        }
        assert.equal(light.success, '#15803d');
        assert.equal(light.warning, '#b45309');
        assert.equal(light.destructive, '#dc2626');
    });

    it('picks a dark foreground for a light brand color and a light one for a dark brand color', () => {
        const yellow = generatePalette('#facc15', 'light');
        const navy = generatePalette('#1e3a8a', 'light');
        assert.equal(yellow.primaryForeground, '#111827');
        assert.equal(navy.primaryForeground, '#ffffff');
        assert.equal(readableForeground('#facc15'), '#111827');
        assert.equal(readableForeground('#1e3a8a'), '#ffffff');
        assertReadable(yellow);
        assertReadable(navy);
    });

    it('builds a dark scheme that is darker than the light scheme', () => {
        const light = generatePalette('#2563eb', 'light');
        const dark = generatePalette('#2563eb', 'dark');
        assert.ok(contrastRatio('#ffffff', dark.background) > contrastRatio('#ffffff', light.background));
        assertReadable(dark);
    });

    it('rejects a primary that is not hex', () => {
        assert.throws(() => generatePalette('blue', 'light'), /hex/);
    });
});

describe('default palette', () => {
    it('stores nothing and emits no CSS when the edited scheme matches the defaults', () => {
        const stored = overridesFromEdited(DEFAULT_LIGHT, DEFAULT_DARK);
        assert.equal(stored.customized, false);
        assert.equal(themeToCss(stored.light, stored.dark), '');
        const resolved = resolveSchemes(null);
        assert.equal(resolved.customized, false);
        assert.deepEqual(resolved.light, DEFAULT_LIGHT);
        assert.deepEqual(resolved.dark, DEFAULT_DARK);
    });

    it('merges a single override onto the defaults and can reset it', () => {
        const edited = { ...DEFAULT_LIGHT, primary: '#0f766e' };
        const overrides = diffScheme(DEFAULT_LIGHT, edited);
        assert.deepEqual(overrides, { primary: '#0f766e' });
        assert.equal(mergeScheme(DEFAULT_LIGHT, overrides).primary, '#0f766e');
        assert.equal(mergeScheme(DEFAULT_LIGHT, overrides).background, DEFAULT_LIGHT.background);
        assert.deepEqual(diffScheme(DEFAULT_LIGHT, DEFAULT_LIGHT), {});
    });
});

describe('runtime CSS', () => {
    it('applies overrides to the light and dark selectors and ignores invalid stored values', () => {
        const css = themeToCss({ primary: '#0f766e' }, { primary: '#5eead4', border: 'red' });
        assert.match(css, /:root\{/);
        assert.match(css, /--primary:#0f766e;/);
        assert.match(css, /--sidebar-primary:#0f766e;/);
        assert.match(css, /\.dark\{/);
        assert.match(css, /--primary:#5eead4;/);
        assert.doesNotMatch(css, /red/);
        assert.equal(isSafeThemeCss(css), true);
    });

    it('refuses to emit CSS that could escape the variable declaration', () => {
        const css = themeToCss({ primary: '#fff;}body{background:url(1)' } as never, {});
        assert.equal(css, '');
        assert.equal(isSafeThemeCss(':root{--primary:red}'), false);
        assert.equal(isSafeThemeCss(''), true);
    });
});

describe('theme presets', () => {
    it('keeps Classic equal to the stylesheet and gives every preset readable colors', () => {
        const classic = classicPreset();
        assert.deepEqual(classic.light, DEFAULT_LIGHT);
        assert.deepEqual(classic.dark, DEFAULT_DARK);
        assert.ok(THEME_PRESETS.length >= 2);
        const primaries = new Set(THEME_PRESETS.map(preset => preset.light.primary));
        assert.equal(primaries.size, THEME_PRESETS.length);
        for (const preset of THEME_PRESETS) {
            assert.equal(Object.isFrozen(preset.light), true);
            if (preset.id === 'classic') {
                continue;
            }
            assertReadable(preset.light);
            assertReadable(preset.dark);
        }
    });

    it('resolves a preset plus channel overrides without changing the preset', () => {
        const modern = presetById('modern')!;
        const before = modern.light.primary;
        const resolved = resolveChannelTheme({
            presetId: 'modern',
            light: { primary: '#111111' },
            dark: {},
        });
        assert.equal(resolved.presetId, 'modern');
        assert.equal(resolved.customized, true);
        assert.equal(resolved.light.primary, '#111111');
        assert.equal(resolved.light.background, modern.light.background);
        assert.equal(resolved.cssLight.primary, '#111111');
        const edited = { ...modern.light, primary: '#000000' };
        assert.equal(modern.light.primary, before);
        assert.notEqual(edited.primary, modern.light.primary);
    });

    it('emits no CSS for an untouched Classic theme and emits a different preset', () => {
        const classic = resolveChannelTheme(null);
        assert.equal(classic.presetId, CLASSIC_PRESET_ID);
        assert.equal(themeToCss(classic.cssLight, classic.cssDark), '');
        const modern = resolveChannelTheme({ presetId: 'modern', light: {}, dark: {} });
        const css = themeToCss(modern.cssLight, modern.cssDark);
        assert.match(css, new RegExp(`--primary:${modern.light.primary}`));
        assert.notEqual(css, '');
        assert.doesNotMatch(css, new RegExp(DEFAULT_LIGHT.primary));
    });

    it('keeps a Phase 1 override on Classic when no preset was stored', () => {
        const resolved = resolveChannelTheme({ light: { primary: '#0f766e' }, dark: {} });
        assert.equal(resolved.presetId, 'classic');
        assert.equal(resolved.presetKnown, true);
        assert.equal(resolved.light.primary, '#0f766e');
        assert.equal(resolved.light.background, DEFAULT_LIGHT.background);
        assert.match(themeToCss(resolved.cssLight, resolved.cssDark), /--primary:#0f766e;/);
    });

    it('ignores overrides for a missing preset and does not invent CSS', () => {
        const resolved = resolveChannelTheme({
            presetId: 'retired',
            light: { primary: '#111111' },
            dark: { background: '#000000' },
        });
        assert.equal(resolved.presetKnown, false);
        assert.equal(resolved.presetId, 'retired');
        assert.equal(resolved.light.primary, DEFAULT_LIGHT.primary);
        assert.equal(themeToCss(resolved.cssLight, resolved.cssDark), '');
    });

    it('rejects an unknown theme and leaves the preset unchanged', () => {
        const bold = presetById('bold')!;
        const before = { ...bold.light };
        assert.throws(
            () =>
                applyThemeSelection({
                    currentPresetId: 'classic',
                    currentLight: {},
                    currentDark: {},
                    library: {},
                    nextPresetId: 'nope',
                    editedLight: bold.light,
                    editedDark: bold.dark,
                }),
            /Unknown theme/,
        );
        assert.deepEqual(bold.light, before);
    });

    it('archives the previous theme and does not carry its overrides onto the next one', () => {
        const modern = presetById('modern')!;
        const switched = applyThemeSelection({
            currentPresetId: 'classic',
            currentLight: { primary: '#112233' },
            currentDark: {},
            library: {},
            nextPresetId: 'modern',
            editedLight: modern.light,
            editedDark: modern.dark,
        });
        assert.equal(switched.presetId, 'modern');
        assert.deepEqual(switched.light, {});
        assert.equal(switched.customized, false);
        assert.equal(switched.library.classic?.light.primary, '#112233');
        assert.equal(presetById('classic')!.light.primary, DEFAULT_LIGHT.primary);

        const restored = colorsForPresetSelection('classic', {
            presetId: switched.presetId,
            light: modern.light,
            dark: modern.dark,
            library: switched.library,
        });
        assert.equal(restored.light.primary, '#112233');
        assert.equal(restored.light.background, DEFAULT_LIGHT.background);
        const modernAgain = colorsForPresetSelection('modern', {
            presetId: 'classic',
            light: restored.light,
            dark: restored.dark,
            library: {},
        });
        assert.equal(modernAgain.light.primary, modern.light.primary);
    });

    it('resets colors to the selected preset and keeps other saved themes', () => {
        const modern = presetById('modern')!;
        const reset = applyThemeSelection({
            currentPresetId: 'modern',
            currentLight: { primary: '#111111' },
            currentDark: {},
            library: { bold: { light: { primary: '#222222' }, dark: {} } },
            nextPresetId: 'modern',
            editedLight: modern.light,
            editedDark: modern.dark,
        });
        assert.equal(reset.presetId, 'modern');
        assert.deepEqual(reset.light, {});
        assert.equal(reset.library.bold?.light.primary, '#222222');
    });

    it('keeps archived colors for a theme id that is not in the catalog', () => {
        const library = sanitizeLibrary({
            retired: { light: { primary: '#abcdef' }, dark: {} },
            modern: { light: { primary: 'red' }, dark: {} },
        });
        assert.equal(library.retired?.light.primary, '#abcdef');
        assert.deepEqual(library.modern?.light, {});
    });
});

describe('channel isolation', () => {
    it('returns only the theme assigned to the requested channel', () => {
        const rows = [
            { channelIds: [1, 9], light: { primary: '#111111' }, dark: {} },
            { channelIds: ['2'], light: { primary: '#222222' }, dark: {} },
        ];
        const selected = themeForChannel(rows, 2);
        const resolved = resolveSchemes(selected);
        assert.equal(resolved.light.primary, '#222222');
        assert.notEqual(resolved.light.primary, '#111111');
        assert.equal(themeForChannel(rows, 3), null);
        assert.equal(resolveSchemes(themeForChannel(rows, 3)).customized, false);
    });

    it('lets two channels use the same preset with different overrides', () => {
        const rows = [
            { channelIds: [1], presetId: 'modern', light: { primary: '#111111' }, dark: {} },
            { channelIds: [2], presetId: 'bold', light: {}, dark: {} },
            { channelIds: [3], presetId: 'modern', light: { primary: '#333333' }, dark: {} },
        ];
        const first = resolveChannelTheme(themeForChannel(rows, 1));
        const second = resolveChannelTheme(themeForChannel(rows, 2));
        const third = resolveChannelTheme(themeForChannel(rows, 3));
        assert.equal(first.presetId, 'modern');
        assert.equal(second.presetId, 'bold');
        assert.equal(first.light.primary, '#111111');
        assert.equal(third.light.primary, '#333333');
        assert.equal(second.light.primary, presetById('bold')!.light.primary);
        assert.notEqual(first.light.primary, third.light.primary);
    });
});
