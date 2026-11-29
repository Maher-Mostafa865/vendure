import { api, Button, defineDashboardExtension, toast } from '@vendure/dashboard';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState, type ReactNode } from 'react';

import { contrastRatio, generatePalette, normalizeHex } from '../color/palette';
import {
    colorsForPresetSelection,
    presetById,
    sanitizeLibrary,
    THEME_PRESETS,
    type PresetLibrary,
    type ThemePreset,
} from '../color/presets';
import {
    COLOR_TOKENS,
    DEFAULT_DARK,
    DEFAULT_LIGHT,
    type ColorScheme,
    type ColorSchemeName,
    type ColorTokenId,
} from '../color/tokens';
import { mergeScheme, sanitizeOverrides, schemesEqual } from '../color/theme-state';
import { ThemePreview } from './theme-preview';

const themeQuery = `
  query StorefrontThemeEditor {
    activeChannel { id code }
    storefrontTheme {
      channelId
      presetId
      presetKnown
      customized
      version
      revision
      light
      dark
      defaultsLight
      defaultsDark
      presetLibrary
      previewUrl
    }
  }
`;

const saveMutation = `
  mutation UpdateStorefrontTheme($input: UpdateStorefrontThemeInput!) {
    updateStorefrontTheme(input: $input) { revision presetId }
  }
`;

const GROUPS: Array<{ title: string; ids: ColorTokenId[] }> = [
    { title: 'Brand', ids: ['primary', 'primaryForeground', 'accent', 'accentForeground', 'ring'] },
    {
        title: 'Surfaces',
        ids: [
            'background',
            'foreground',
            'surface',
            'surfaceForeground',
            'secondary',
            'secondaryForeground',
            'muted',
            'mutedForeground',
            'border',
            'input',
        ],
    },
    {
        title: 'Status',
        ids: [
            'success',
            'successForeground',
            'warning',
            'warningForeground',
            'destructive',
            'destructiveForeground',
        ],
    },
];

const CONTRAST_PAIRS: Partial<Record<ColorTokenId, ColorTokenId>> = {
    primaryForeground: 'primary',
    secondaryForeground: 'secondary',
    foreground: 'background',
    surfaceForeground: 'surface',
    mutedForeground: 'muted',
    accentForeground: 'accent',
    successForeground: 'success',
    warningForeground: 'warning',
    destructiveForeground: 'destructive',
};

type ThemePayload = {
    channelId: string;
    presetId: string;
    presetKnown: boolean;
    customized: boolean;
    revision: string;
    light: unknown;
    dark: unknown;
    defaultsLight: unknown;
    defaultsDark: unknown;
    presetLibrary: unknown;
    previewUrl: string | null;
};

type EditorView = {
    channelCode: string;
    channelId: string;
    presetId: string;
    presetKnown: boolean;
    revision: string;
    customized: boolean;
    previewUrl: string | null;
    light: ColorScheme;
    dark: ColorScheme;
    defaultsLight: ColorScheme;
    defaultsDark: ColorScheme;
    library: PresetLibrary;
};

async function adminApi<T>(document: string, variables?: Record<string, unknown>): Promise<T> {
    const vars = variables ?? {};
    if (/^\s*mutation\b/.test(document)) {
        return api.mutate(document, vars) as Promise<T>;
    }
    return api.query<T>(document, vars);
}

function readScheme(value: unknown, defaults: ColorScheme): ColorScheme {
    return mergeScheme(defaults, sanitizeOverrides(value));
}

function StorefrontThemePage() {
    const queryClient = useQueryClient();
    const query = useQuery({
        queryKey: ['storefrontTheme'],
        queryFn: async () => {
            const data = await adminApi<{
                activeChannel: { id: string; code: string };
                storefrontTheme: ThemePayload;
            }>(themeQuery);
            const theme = data.storefrontTheme;
            const defaultsLight = readScheme(theme.defaultsLight, DEFAULT_LIGHT);
            const defaultsDark = readScheme(theme.defaultsDark, DEFAULT_DARK);
            const view: EditorView = {
                channelCode: data.activeChannel?.code ?? theme.channelId,
                channelId: theme.channelId,
                presetId: theme.presetId,
                presetKnown: theme.presetKnown,
                revision: theme.revision,
                customized: theme.customized,
                previewUrl: theme.previewUrl,
                defaultsLight,
                defaultsDark,
                library: sanitizeLibrary(theme.presetLibrary),
                light: readScheme(theme.light, defaultsLight),
                dark: readScheme(theme.dark, defaultsDark),
            };
            return view;
        },
    });

    if (query.isLoading) {
        return (
            <PageShell title="Storefront theme">
                <p className="text-sm text-muted-foreground">Loading theme…</p>
            </PageShell>
        );
    }
    if (query.error || !query.data) {
        return (
            <PageShell title="Storefront theme">
                <p className="text-sm text-destructive">
                    Failed to load the theme. {(query.error as Error | null)?.message}
                </p>
                <Button type="button" onClick={() => query.refetch()}>
                    Retry
                </Button>
            </PageShell>
        );
    }

    return (
        <ThemeEditor
            key={`${query.data.channelId}:${query.data.revision}`}
            view={query.data}
            onSaved={() => {
                toast.success('Storefront colors saved');
                return queryClient.invalidateQueries({ queryKey: ['storefrontTheme'] });
            }}
        />
    );
}

function ThemeEditor({
    view,
    onSaved,
}: {
    view: EditorView;
    onSaved: () => Promise<unknown>;
}) {
    const [scheme, setScheme] = useState<ColorSchemeName>('light');
    const [draftPresetId, setDraftPresetId] = useState(view.presetId);
    const [draft, setDraft] = useState({ light: view.light, dark: view.dark });
    const [sync, setSync] = useState(!view.customized);
    const [saveError, setSaveError] = useState<string | null>(null);
    const selected = presetById(draftPresetId);
    const dirty =
        draftPresetId !== view.presetId ||
        !schemesEqual(draft.light, view.light) ||
        !schemesEqual(draft.dark, view.dark);
    const colors = draft[scheme];
    const defaults = selected ? selected[scheme] : scheme === 'light' ? view.defaultsLight : view.defaultsDark;
    const draftCustomized = selected
        ? !schemesEqual(draft.light, selected.light) || !schemesEqual(draft.dark, selected.dark)
        : false;

    const save = useMutation({
        mutationFn: async () => {
            await adminApi(saveMutation, {
                input: { presetId: draftPresetId, light: draft.light, dark: draft.dark },
            });
        },
        onSuccess: async () => {
            setSaveError(null);
            await onSaved();
        },
        onError: error => setSaveError(errorMessage(error)),
    });

    const busy = save.isPending;

    function updateToken(id: ColorTokenId, hex: string) {
        if (id === 'primary' && sync) {
            setDraft(current => ({ ...current, [scheme]: generatePalette(hex, scheme) }));
            return;
        }
        if (id !== 'primary') {
            setSync(false);
        }
        setDraft(current => ({ ...current, [scheme]: { ...current[scheme], [id]: hex } }));
    }

    function selectPreset(id: string) {
        const next = colorsForPresetSelection(id, {
            presetId: view.presetId,
            light: view.light,
            dark: view.dark,
            library: view.library,
        });
        const preset = presetById(id);
        const customized = preset
            ? !schemesEqual(next.light, preset.light) || !schemesEqual(next.dark, preset.dark)
            : false;
        setDraftPresetId(id);
        setDraft(next);
        setSync(!customized);
        setSaveError(null);
    }

    function suggestBoth() {
        const brand = draft.light.primary;
        setDraft({
            light: generatePalette(brand, 'light'),
            dark: generatePalette(brand, 'dark'),
        });
        setSync(false);
    }

    const lowContrast = useMemo(() => {
        const notes = new Map<ColorTokenId, string>();
        for (const token of COLOR_TOKENS) {
            const pair = CONTRAST_PAIRS[token.id];
            if (!pair) {
                continue;
            }
            const ratio = contrastRatio(colors[token.id], colors[pair]);
            if (ratio < 4.5) {
                notes.set(token.id, `Contrast ${ratio.toFixed(1)}:1 with ${labelOf(pair)}. Aim for 4.5:1.`);
            }
        }
        return notes;
    }, [colors]);

    return (
        <PageShell
            title="Storefront theme"
            description={`Theme for channel ${view.channelCode}. Choosing a theme does not change the original, and colors you edit are saved for this channel only.`}
        >
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
                <div className="space-y-4">
                    <div className="space-y-2">
                        <p className="text-sm font-medium">Themes</p>
                        <div role="radiogroup" aria-label="Storefront themes" className="grid gap-3 sm:grid-cols-3">
                            {THEME_PRESETS.map(preset => (
                                <ThemeCard
                                    key={preset.id}
                                    preset={preset}
                                    active={view.presetId === preset.id && view.presetKnown}
                                    selected={draftPresetId === preset.id}
                                    customized={draftPresetId === preset.id && draftCustomized}
                                    disabled={busy}
                                    onSelect={() => selectPreset(preset.id)}
                                />
                            ))}
                        </div>
                        {!view.presetKnown && draftPresetId === view.presetId && (
                            <p className="text-sm text-destructive">
                                The saved theme is no longer available. The storefront is using Classic until you
                                save another theme. Colors saved for the missing theme stay stored.
                            </p>
                        )}
                        {dirty && draftPresetId !== view.presetId && (
                            <p className="text-xs text-muted-foreground">
                                The selected theme is not applied until you save.
                            </p>
                        )}
                    </div>
                    {selected && (
                    <>
                    <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex rounded-md border p-0.5" role="tablist" aria-label="Color scheme">
                            <SchemeTab active={scheme === 'light'} onClick={() => setScheme('light')}>
                                Light
                            </SchemeTab>
                            <SchemeTab active={scheme === 'dark'} onClick={() => setScheme('dark')}>
                                Dark
                            </SchemeTab>
                        </div>
                        <label className="flex items-center gap-2 text-sm">
                            <input
                                type="checkbox"
                                checked={sync}
                                onChange={event => setSync(event.target.checked)}
                            />
                            Suggest related colors when the primary changes
                        </label>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <Button type="button" onClick={suggestBoth} disabled={busy || !selected}>
                            Suggest palette from primary
                        </Button>
                        <Button
                            type="button"
                            onClick={() => {
                                if (!selected) {
                                    return;
                                }
                                setDraft({ light: selected.light, dark: selected.dark });
                                setSync(true);
                            }}
                            disabled={busy || !selected}
                        >
                            Reset palette
                        </Button>
                    </div>
                    {GROUPS.map(group => (
                        <fieldset key={group.title} className="space-y-3 rounded-md border p-4">
                            <legend className="px-1 text-sm font-semibold">{group.title}</legend>
                            <div className="grid gap-3 sm:grid-cols-2">
                                {group.ids.map(id => (
                                    <ColorField
                                        key={`${scheme}:${id}`}
                                        id={id}
                                        label={labelOf(id)}
                                        value={colors[id]}
                                        changed={colors[id] !== defaults[id]}
                                        contrast={lowContrast.get(id) ?? null}
                                        onChange={hex => updateToken(id, hex)}
                                        onReset={() => {
                                            setSync(false);
                                            setDraft(current => ({
                                                ...current,
                                                [scheme]: { ...current[scheme], [id]: defaults[id] },
                                            }));
                                        }}
                                    />
                                ))}
                            </div>
                        </fieldset>
                    ))}
                    </>
                    )}
                    {saveError && <p className="text-sm text-destructive">{saveError}</p>}
                    <div className="flex flex-wrap gap-2">
                        <Button
                            type="button"
                            onClick={() => save.mutate()}
                            disabled={!dirty || busy || !selected}
                        >
                            {save.isPending ? 'Saving…' : draftPresetId !== view.presetId ? 'Apply theme' : 'Save'}
                        </Button>
                        <Button
                            type="button"
                            onClick={() => {
                                setDraftPresetId(view.presetId);
                                setDraft({ light: view.light, dark: view.dark });
                                setSync(!view.customized);
                                setSaveError(null);
                            }}
                            disabled={!dirty || busy}
                        >
                            Cancel
                        </Button>
                        {dirty && <p className="self-center text-xs text-muted-foreground">Unsaved changes</p>}
                    </div>
                </div>
                <div className="lg:sticky lg:top-4 lg:self-start">
                    <p className="mb-2 text-sm font-medium">Preview</p>
                    <ThemePreview scheme={scheme} colors={colors} previewUrl={view.previewUrl} />
                </div>
            </div>
        </PageShell>
    );
}

function ThemeCard({
    preset,
    active,
    selected,
    customized,
    disabled,
    onSelect,
}: {
    preset: ThemePreset;
    active: boolean;
    selected: boolean;
    customized: boolean;
    disabled: boolean;
    onSelect: () => void;
}) {
    const dots = [preset.light.background, preset.light.primary, preset.light.accent, preset.light.foreground];
    return (
        <button
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={onSelect}
            className={`space-y-2 rounded-md border p-3 text-left ${selected ? 'border-foreground' : 'border-border'}`}
        >
            <span className="flex gap-1" aria-hidden="true">
                {dots.map((color, index) => (
                    <span key={index} className="h-5 w-5 rounded-full border" style={{ background: color }} />
                ))}
            </span>
            <span className="block text-sm font-medium">{preset.name}</span>
            <span className="block text-xs text-muted-foreground">{preset.description}</span>
            <span className="flex flex-wrap gap-2 text-xs">
                {active && <span>Active</span>}
                {selected && !active && <span>Selected</span>}
                {customized && <span>Customized</span>}
            </span>
        </button>
    );
}

function ColorField({
    id,
    label,
    value,
    changed,
    contrast,
    onChange,
    onReset,
}: {
    id: ColorTokenId;
    label: string;
    value: string;
    changed: boolean;
    contrast: string | null;
    onChange: (hex: string) => void;
    onReset: () => void;
}) {
    const [text, setText] = useState(value);
    const [error, setError] = useState<string | null>(null);
    const inputId = `theme-${id}`;

    useEffect(() => {
        setText(value);
        setError(null);
    }, [value]);

    return (
        <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
                <label htmlFor={inputId} className="text-sm font-medium">
                    {label}
                </label>
                {changed && (
                    <button type="button" className="text-xs text-muted-foreground underline" onClick={onReset}>
                        Reset
                    </button>
                )}
            </div>
            <div className="flex gap-2">
                <input
                    aria-label={`${label} picker`}
                    className="h-9 w-10 cursor-pointer rounded-md border bg-transparent p-1"
                    type="color"
                    value={normalizeHex(value) ?? '#000000'}
                    onChange={event => {
                        const hex = normalizeHex(event.target.value);
                        if (!hex) {
                            return;
                        }
                        setText(hex);
                        setError(null);
                        onChange(hex);
                    }}
                />
                <input
                    id={inputId}
                    className={fieldClass}
                    value={text}
                    spellCheck={false}
                    autoComplete="off"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={contrast ? `${inputId}-contrast` : undefined}
                    onChange={event => {
                        const next = event.target.value;
                        setText(next);
                        const hex = normalizeHex(next);
                        if (hex) {
                            setError(null);
                            onChange(hex);
                        } else {
                            setError('Use a hex color like #0f766e');
                        }
                    }}
                    onBlur={() => {
                        if (!normalizeHex(text)) {
                            setText(value);
                            setError(null);
                        }
                    }}
                />
            </div>
            {error && <p className="text-xs text-destructive">{error}</p>}
            {contrast && !error && (
                <p id={`${inputId}-contrast`} className="text-xs text-destructive">
                    {contrast}
                </p>
            )}
        </div>
    );
}

function SchemeTab({
    active,
    onClick,
    children,
}: {
    active: boolean;
    onClick: () => void;
    children: ReactNode;
}) {
    return (
        <button
            type="button"
            role="tab"
            aria-selected={active}
            className={`rounded px-3 py-1 text-sm ${active ? 'bg-muted font-medium' : 'text-muted-foreground'}`}
            onClick={onClick}
        >
            {children}
        </button>
    );
}

function PageShell({
    title,
    description,
    children,
}: {
    title: string;
    description?: string;
    children: ReactNode;
}) {
    return (
        <div className="mx-auto max-w-7xl space-y-4 p-4">
            <div className="space-y-1">
                <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
                {description && <p className="max-w-3xl text-sm text-muted-foreground">{description}</p>}
            </div>
            {children}
        </div>
    );
}

function labelOf(id: ColorTokenId): string {
    return COLOR_TOKENS.find(token => token.id === id)?.label ?? id;
}

function errorMessage(error: unknown): string {
    if (error instanceof Error && error.message) {
        return error.message;
    }
    return 'Could not save colors';
}

const fieldClass =
    'flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 font-mono text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

defineDashboardExtension({
    routes: [
        {
            path: '/storefront-colors',
            loader: () => ({ breadcrumb: 'Storefront theme' }),
            component: () => <StorefrontThemePage />,
            navMenuItem: {
                id: 'storefront-colors',
                title: 'Storefront theme',
                sectionId: 'settings',
                requiresPermission: 'ReadStorefrontTheme',
            },
        },
    ],
});
