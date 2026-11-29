declare module 'culori' {
    export interface Color {
        mode: string;
        alpha?: number;
    }

    export interface Oklch extends Color {
        mode: 'oklch';
        l: number;
        c?: number;
        h?: number;
    }

    export function parse(color: string): Color | undefined;
    export function formatHex(color: Color | undefined): string | undefined;
    export function converter(mode: 'oklch'): (color: Color) => Oklch | undefined;
    export function wcagContrast(foreground: string | Color, background: string | Color): number;
    export function clampChroma<T extends Color>(color: T, mode?: string): T;
}
