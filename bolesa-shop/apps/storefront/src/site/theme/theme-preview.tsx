'use client';

import {useEffect, useState} from 'react';
import {Badge} from '@/components/ui/badge';
import {Button} from '@/components/ui/button';
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '@/components/ui/card';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {isThemeColorVariable} from '@/site/theme/safe-theme-css';

const DRAFT_MESSAGE = 'storefront-theme-draft';

type Draft = {
    scheme: 'light' | 'dark';
    variables: Record<string, string>;
};

/**
 * Renders the real storefront components and applies a draft palette sent by
 * the dashboard. Inline custom properties override the saved stylesheet.
 */
export function ThemePreview() {
    const [draft, setDraft] = useState<Draft | null>(null);

    useEffect(() => {
        function onMessage(event: MessageEvent) {
            const data = event.data as {type?: string; scheme?: string; variables?: unknown} | null;
            if (!data || data.type !== DRAFT_MESSAGE) {
                return;
            }
            if (data.scheme !== 'light' && data.scheme !== 'dark') {
                return;
            }
            const variables: Record<string, string> = {};
            if (data.variables && typeof data.variables === 'object') {
                for (const [name, value] of Object.entries(data.variables)) {
                    if (isThemeColorVariable(name, value)) {
                        variables[name] = value;
                    }
                }
            }
            setDraft({scheme: data.scheme, variables});
        }

        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
    }, []);

    useEffect(() => {
        const root = document.documentElement;
        if (!draft) {
            return;
        }
        const previous = root.dataset.themePreviewVars?.split(',').filter(Boolean) ?? [];
        for (const name of previous) {
            if (!(name in draft.variables)) {
                root.style.removeProperty(name);
            }
        }
        for (const [name, value] of Object.entries(draft.variables)) {
            root.style.setProperty(name, value);
        }
        root.dataset.themePreviewVars = Object.keys(draft.variables).join(',');
    }, [draft]);

    useEffect(() => {
        const root = document.documentElement;
        return () => {
            const names = root.dataset.themePreviewVars?.split(',').filter(Boolean) ?? [];
            for (const name of names) {
                root.style.removeProperty(name);
            }
            delete root.dataset.themePreviewVars;
        };
    }, []);

    return (
        <main className="container mx-auto mt-16 flex max-w-3xl flex-col gap-6 px-4 py-8">
            <div className="space-y-1">
                <h1 className="text-2xl font-semibold">Theme preview</h1>
                <p className="text-sm text-muted-foreground">
                    Buttons, cards, navigation, and form fields on this page use the storefront color tokens.
                    {draft ? ` Showing the ${draft.scheme} draft.` : ' Showing the saved palette.'}
                </p>
            </div>
            <div className="flex flex-wrap gap-2">
                <Button>Primary</Button>
                <Button variant="secondary">Secondary</Button>
                <Button variant="outline">Outline</Button>
                <Button className="bg-success text-success-foreground hover:bg-success/90">Success</Button>
                <Button className="bg-warning text-warning-foreground hover:bg-warning/90">Warning</Button>
                <Button className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                    Destructive
                </Button>
            </div>
            <Card>
                <CardHeader>
                    <CardTitle>Product</CardTitle>
                    <CardDescription>Surface, muted text, and form controls.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                    <div className="space-y-1.5">
                        <Label htmlFor="theme-preview-email">Email</Label>
                        <Input id="theme-preview-email" type="email" placeholder="you@example.com" />
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <Badge>Primary</Badge>
                        <Badge variant="secondary">Secondary</Badge>
                        <Badge className="bg-success/15 text-success">In stock</Badge>
                        <Badge className="bg-warning/15 text-warning">Review</Badge>
                        <Badge variant="destructive">Cancelled</Badge>
                    </div>
                </CardContent>
            </Card>
        </main>
    );
}
