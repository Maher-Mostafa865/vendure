import { useEffect, useMemo, useRef, type CSSProperties } from 'react';

import { schemeToVariables } from '../color/css';
import type { ColorScheme, ColorSchemeName } from '../color/tokens';

const DRAFT_MESSAGE = 'storefront-theme-draft';

export function ThemePreview({
    scheme,
    colors,
    previewUrl,
}: {
    scheme: ColorSchemeName;
    colors: ColorScheme;
    previewUrl: string | null;
}) {
    const frameRef = useRef<HTMLIFrameElement>(null);
    const variables = useMemo(() => schemeToVariables(colors), [colors]);

    useEffect(() => {
        const frame = frameRef.current;
        const origin = previewOrigin(previewUrl);
        if (!frame?.contentWindow || !origin) {
            return;
        }
        frame.contentWindow.postMessage({ type: DRAFT_MESSAGE, scheme, variables }, origin);
    }, [previewUrl, scheme, variables]);

    return (
        <div className="space-y-3">
            <Gallery colors={variables} />
            {previewUrl ? (
                <iframe
                    ref={frameRef}
                    title="Storefront component preview"
                    src={previewUrl}
                    className="h-[28rem] w-full rounded-md border bg-background"
                    onLoad={() => {
                        const origin = previewOrigin(previewUrl);
                        if (!frameRef.current?.contentWindow || !origin) {
                            return;
                        }
                        frameRef.current.contentWindow.postMessage(
                            { type: DRAFT_MESSAGE, scheme, variables },
                            origin,
                        );
                    }}
                />
            ) : (
                <p className="text-xs text-muted-foreground">
                    Set STOREFRONT_URL to embed the live storefront preview.
                </p>
            )}
        </div>
    );
}

function Gallery({ colors }: { colors: Record<string, string> }) {
    const style = {
        ...colors,
        background: 'var(--background)',
        color: 'var(--foreground)',
    } as CSSProperties;

    return (
        <div className="overflow-hidden rounded-md border" style={style}>
            <div
                className="flex items-center justify-between gap-3 px-3 py-2"
                style={{ borderBottom: '1px solid var(--border)', background: 'var(--background)' }}
            >
                <span className="text-sm font-semibold">Store</span>
                <span className="text-xs" style={{ color: 'var(--muted-foreground)' }}>
                    Catalog
                </span>
            </div>
            <div className="space-y-3 p-3">
                <div className="flex flex-wrap gap-2">
                    <Swatch label="Primary" background="var(--primary)" color="var(--primary-foreground)" />
                    <Swatch label="Secondary" background="var(--secondary)" color="var(--secondary-foreground)" />
                    <Swatch label="Accent" background="var(--accent)" color="var(--accent-foreground)" />
                </div>
                <div
                    className="space-y-2 rounded-md p-3"
                    style={{ background: 'var(--card)', color: 'var(--card-foreground)', border: '1px solid var(--border)' }}
                >
                    <p className="text-sm font-medium">Card</p>
                    <p className="text-xs" style={{ color: 'var(--muted-foreground)' }}>
                        Surface and muted text use the same tokens as the storefront.
                    </p>
                    <input
                        readOnly
                        value="Email"
                        aria-label="Preview input"
                        className="h-8 w-full rounded-md px-2 text-sm"
                        style={{
                            background: 'var(--background)',
                            color: 'var(--foreground)',
                            border: '1px solid var(--input)',
                            outline: '2px solid transparent',
                        }}
                    />
                </div>
                <div className="grid gap-2">
                    <Status label="Saved" background="var(--success)" color="var(--success-foreground)" />
                    <Status label="Check this" background="var(--warning)" color="var(--warning-foreground)" />
                    <Status label="Something failed" background="var(--destructive)" color="var(--destructive-foreground)" />
                </div>
            </div>
        </div>
    );
}

function Swatch({ label, background, color }: { label: string; background: string; color: string }) {
    return (
        <span className="rounded-md px-2.5 py-1 text-xs font-medium" style={{ background, color }}>
            {label}
        </span>
    );
}

function Status({ label, background, color }: { label: string; background: string; color: string }) {
    return (
        <p className="rounded-md px-2 py-1 text-xs font-medium" style={{ background, color }}>
            {label}
        </p>
    );
}

function previewOrigin(previewUrl: string | null): string | null {
    if (!previewUrl) {
        return null;
    }
    try {
        return new URL(previewUrl).origin;
    } catch {
        return null;
    }
}
