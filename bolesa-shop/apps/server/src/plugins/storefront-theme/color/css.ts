import { normalizeHex } from './palette';
import { COLOR_TOKENS, type ColorOverrides, type ColorScheme } from './tokens';

/** Compact CSS produced by themeToCss. The storefront accepts only this shape. */
export const THEME_CSS_PATTERN =
    /^(?:(?::root|\.dark)\{(?:--[a-z0-9-]+:#[0-9a-f]{6};)*\})*$/;

export function isSafeThemeCss(css: string): boolean {
    return css.length <= 12_000 && THEME_CSS_PATTERN.test(css);
}

export function overridesToVariables(overrides: ColorOverrides): Record<string, string> {
    const variables: Record<string, string> = {};
    for (const token of COLOR_TOKENS) {
        const hex = normalizeHex(overrides[token.id]);
        if (!hex) {
            continue;
        }
        for (const cssVar of token.cssVars) {
            variables[cssVar] = hex;
        }
    }
    return variables;
}

export function schemeToVariables(scheme: ColorScheme): Record<string, string> {
    return overridesToVariables(scheme);
}

function declarations(overrides: ColorOverrides): string {
    return Object.entries(overridesToVariables(overrides))
        .map(([cssVar, hex]) => `${cssVar}:${hex};`)
        .join('');
}

/** Emit only overridden tokens. Unset tokens keep the stylesheet defaults. */
export function themeToCss(light: ColorOverrides, dark: ColorOverrides): string {
    const lightBody = declarations(light);
    const darkBody = declarations(dark);
    let css = '';
    if (lightBody) {
        css += `:root{${lightBody}}`;
    }
    if (darkBody) {
        css += `.dark{${darkBody}}`;
    }
    if (!isSafeThemeCss(css)) {
        return '';
    }
    return css;
}
