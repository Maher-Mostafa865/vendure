import {parse, type DocumentNode} from 'graphql';

import {query} from '@/platform/vendure/api';
import {isSafeThemeCss} from './safe-theme-css';

const storefrontThemeDocument = parse(`
    query StorefrontTheme {
        storefrontTheme {
            version
            css
        }
    }
`) as DocumentNode;

export async function loadStorefrontThemeCss(): Promise<string> {
    try {
        const result = await query<{storefrontTheme: {version: number; css: string}}, Record<string, never>>(
            storefrontThemeDocument as never,
            {} as never,
            {fetch: {cache: 'no-store'}},
        );
        const css = result.data.storefrontTheme?.css ?? '';
        return isSafeThemeCss(css) ? css : '';
    } catch {
        return '';
    }
}
