/**
 * Semantic color tokens for the storefront.
 *
 * Values are the hex form of the colors in the storefront stylesheet.
 * An empty override set leaves those stylesheet colors in place.
 * `surface` is the existing card/popover pair, so components that already
 * use `bg-card` follow the same token.
 */
export const THEME_VERSION = 1;

export const COLOR_TOKENS = [
    { id: 'primary', label: 'Primary', cssVars: ['--primary', '--sidebar-primary'] },
    { id: 'primaryForeground', label: 'Primary foreground', cssVars: ['--primary-foreground', '--sidebar-primary-foreground'] },
    { id: 'secondary', label: 'Secondary', cssVars: ['--secondary'] },
    { id: 'secondaryForeground', label: 'Secondary foreground', cssVars: ['--secondary-foreground'] },
    { id: 'background', label: 'Background', cssVars: ['--background', '--sidebar'] },
    { id: 'foreground', label: 'Foreground', cssVars: ['--foreground', '--sidebar-foreground'] },
    { id: 'surface', label: 'Surface', cssVars: ['--card', '--popover'] },
    { id: 'surfaceForeground', label: 'Surface foreground', cssVars: ['--card-foreground', '--popover-foreground'] },
    { id: 'muted', label: 'Muted', cssVars: ['--muted'] },
    { id: 'mutedForeground', label: 'Muted foreground', cssVars: ['--muted-foreground'] },
    { id: 'border', label: 'Border', cssVars: ['--border', '--sidebar-border'] },
    { id: 'input', label: 'Input', cssVars: ['--input'] },
    { id: 'ring', label: 'Ring', cssVars: ['--ring', '--sidebar-ring'] },
    { id: 'accent', label: 'Accent', cssVars: ['--accent', '--sidebar-accent'] },
    { id: 'accentForeground', label: 'Accent foreground', cssVars: ['--accent-foreground', '--sidebar-accent-foreground'] },
    { id: 'success', label: 'Success', cssVars: ['--success'] },
    { id: 'successForeground', label: 'Success foreground', cssVars: ['--success-foreground'] },
    { id: 'warning', label: 'Warning', cssVars: ['--warning'] },
    { id: 'warningForeground', label: 'Warning foreground', cssVars: ['--warning-foreground'] },
    { id: 'destructive', label: 'Destructive', cssVars: ['--destructive'] },
    { id: 'destructiveForeground', label: 'Destructive foreground', cssVars: ['--destructive-foreground'] },
] as const;

export type ColorToken = (typeof COLOR_TOKENS)[number];
export type ColorTokenId = ColorToken['id'];
export type ColorSchemeName = 'light' | 'dark';
export type ColorScheme = Record<ColorTokenId, string>;
export type ColorOverrides = Partial<ColorScheme>;

export const DEFAULT_LIGHT: ColorScheme = {
    primary: '#0f172b',
    primaryForeground: '#f8fafc',
    secondary: '#f1f5f9',
    secondaryForeground: '#0f172b',
    background: '#ffffff',
    foreground: '#020618',
    surface: '#ffffff',
    surfaceForeground: '#020618',
    muted: '#f1f5f9',
    mutedForeground: '#62748e',
    border: '#e2e8f0',
    input: '#e2e8f0',
    ring: '#90a1b9',
    accent: '#f1f5f9',
    accentForeground: '#0f172b',
    success: '#15803d',
    successForeground: '#ffffff',
    warning: '#b45309',
    warningForeground: '#ffffff',
    destructive: '#e7000b',
    destructiveForeground: '#ffffff',
};

export const DEFAULT_DARK: ColorScheme = {
    primary: '#e2e8f0',
    primaryForeground: '#0f172b',
    secondary: '#1d293d',
    secondaryForeground: '#f8fafc',
    background: '#020618',
    foreground: '#f8fafc',
    surface: '#0f172b',
    surfaceForeground: '#f8fafc',
    muted: '#1d293d',
    mutedForeground: '#90a1b9',
    accent: '#1d293d',
    accentForeground: '#f8fafc',
    border: '#1b1f2f',
    input: '#282b3b',
    ring: '#6a7282',
    success: '#4ade80',
    successForeground: '#052e16',
    warning: '#fbbf24',
    warningForeground: '#451a03',
    destructive: '#ff6467',
    destructiveForeground: '#111827',
};

export const DEFAULT_SCHEMES: Record<ColorSchemeName, ColorScheme> = {
    light: DEFAULT_LIGHT,
    dark: DEFAULT_DARK,
};

const TOKEN_IDS = new Set<string>(COLOR_TOKENS.map(token => token.id));

export function isColorTokenId(value: string): value is ColorTokenId {
    return TOKEN_IDS.has(value);
}
