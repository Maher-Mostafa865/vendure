/**
 * The server emits compact rules of the form `:root{--primary:#112233;}.dark{--primary:#aabbcc;}`.
 * Keep this pattern aligned with `isSafeThemeCss` in the storefront-theme plugin.
 */
const THEME_CSS_PATTERN = /^(?:(?::root|\.dark)\{(?:--[a-z0-9-]+:#[0-9a-f]{6};)*\})*$/;

export function isSafeThemeCss(css: string): boolean {
    return css.length <= 12_000 && THEME_CSS_PATTERN.test(css);
}

export function isThemeColorVariable(name: string, value: unknown): value is string {
    return typeof value === 'string' && /^--[a-z0-9-]+$/.test(name) && /^#[0-9a-f]{6}$/.test(value);
}
