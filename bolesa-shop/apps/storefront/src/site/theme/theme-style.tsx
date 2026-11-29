import {loadStorefrontThemeCss} from './load-theme';

/** Applies the channel palette. An empty stylesheet leaves the default tokens in place. */
export async function StorefrontThemeStyles() {
    const css = await loadStorefrontThemeCss();
    if (!css) {
        return null;
    }
    return <style dangerouslySetInnerHTML={{__html: css}} />;
}
