import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    api,
    Badge,
    Button,
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
    defineDashboardExtension,
    toast,
} from '@vendure/dashboard';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Dashboard extensions:
 * - Settings page for connection status / test
 * - Order detail: compact Bolesa shipping overview, actions, tracking timeline
 */

const connectionQuery = `
  query BolesaConnection {
    bolesaConnection {
      id
      apiBaseUrl
      tokenLast4
      isActive
      webhookApproved
      lastVerifiedAt
      codEnabled
      codFeeMode
      labelNote
      shipperAddress
      allowOpen
      autoCreateAwb
      defaultServiceSlug
      enabledServiceSlugs
      serviceOffers { slug priority profitMinor }
      accountServices { slug name }
      serviceRates { slug currencyCode ccPriceMinor codPriceMinor quotedAt }
    }
  }
`;

const servicesQuery = `
  query BolesaAccountServices {
    bolesaAccountServices { slug name logoUrl }
  }
`;

const saveConnectionMutation = `
  mutation SaveBolesaConnection($input: UpdateBolesaConnectionInput!) {
    updateBolesaConnection(input: $input) {
      id
      apiBaseUrl
      tokenLast4
      isActive
      shipperAddress
    }
  }
`;

const settingsMutation = `
  mutation UpdateBolesaSettings($input: UpdateBolesaConnectionInput!) {
    updateBolesaConnection(input: $input) {
      allowOpen
      autoCreateAwb
      defaultServiceSlug
      enabledServiceSlugs
      serviceOffers { slug priority profitMinor }
    }
  }
`;

const carrierChoicesQuery = `
  query BolesaOrderCarrierChoices($orderId: ID!) {
    bolesaOrderCarrierChoices(orderId: $orderId) {
      paymentPreference
      selectedSlug
      choices { slug name carrierPriceMinor profitMinor currencyCode }
    }
  }
`;

const setCarrierMutation = `
  mutation SetBolesaCarrier($input: UpdateOrderInput!) {
    setOrderCustomFields(input: $input) {
      id
      customFields { bolesaServiceSlug }
    }
  }
`;

const orderCheckoutQuoteQuery = `
  query BolesaOrderCheckoutQuote($id: ID!) {
    order(id: $id) {
      id
      customFields {
        bolesaQuote
        bolesaServiceSlug
      }
    }
  }
`;

const testMutation = `
  mutation TestBolesaConnection {
    testBolesaConnection { ok message }
  }
`;

const shipmentQuery = `
  query BolesaShipment($fulfillmentId: ID!) {
    bolesaShipment(fulfillmentId: $fulfillmentId) {
      id
      trackingNumber
      carrierServiceSlug
      statusCode
      syncStatus
      labelUrl
      labelAvailability
      isDelivered
      trackingEvents {
        statusCode
        carrierStatus
        description
        location
        time
      }
      lastError
      lastStatusAt
      partnerRequest
      partnerResponse
      attempt
      codCollectionStatus
      codRemittanceStatus
    }
  }
`;

const retryMutation = `
  mutation BolesaRetry($fulfillmentId: ID!) {
    bolesaRetryShipment(fulfillmentId: $fulfillmentId) {
      id
      syncStatus
      attempt
      lastError
    }
  }
`;

const cancelMutation = `
  mutation BolesaCancel($fulfillmentId: ID!) {
    bolesaCancelShipment(fulfillmentId: $fulfillmentId) {
      id
      syncStatus
    }
  }
`;

const refreshTrackingMutation = `
  mutation BolesaRefreshTracking($fulfillmentId: ID!) {
    bolesaRefreshShipmentTracking(fulfillmentId: $fulfillmentId) {
      id
      trackingNumber
      statusCode
      syncStatus
      isDelivered
      lastStatusAt
      trackingEvents {
        statusCode
        carrierStatus
        description
        location
        time
      }
    }
  }
`;

async function adminApi<T = any>(document: string, variables?: Record<string, unknown>): Promise<T> {
    // Use the dashboard client so the bearer session and channel token are sent.
    // A bare cookie fetch is anonymous when the dashboard session lives in localStorage.
    const vars = variables ?? {};
    if (/^\s*mutation\b/.test(document)) {
        return api.mutate(document, vars) as Promise<T>;
    }
    return api.query<T>(document, vars);
}

function BolesaConnectionPage() {
    const qc = useQueryClient();
    const [celebrate, setCelebrate] = useState<string | null>(null);
    const { data, isLoading, error, refetch } = useQuery({
        queryKey: ['bolesaConnection'],
        queryFn: async () => {
            const d = await adminApi<{ bolesaConnection: any }>(connectionQuery);
            return d.bolesaConnection;
        },
    });
    const test = useMutation({
        mutationFn: async () => {
            const d = await adminApi<{ testBolesaConnection: any }>(testMutation);
            return d.testBolesaConnection;
        },
        onSuccess: result => {
            qc.invalidateQueries({ queryKey: ['bolesaConnection'] });
            if (result?.ok) {
                setCelebrate(result.message || 'The Partner API accepted this connection.');
            }
        },
    });

    if (isLoading) {
        return <PageShell title="Bolesa Connection"><p className="text-sm text-muted-foreground">Loading connection…</p></PageShell>;
    }
    if (error) {
        return (
            <PageShell title="Bolesa Connection">
                <p className="text-destructive text-sm">Failed to load connection: {(error as Error).message}</p>
                <p className="text-muted-foreground text-sm">
                    Stay logged in and select the channel in the dashboard header, then open this page again.
                </p>
                <Button type="button" onClick={() => refetch()}>Retry</Button>
            </PageShell>
        );
    }
    if (!data) {
        return (
            <PageShell
                title="Bolesa Connection"
                description="No connection for the channel selected in the dashboard. Add the Partner API URL, token, and shipper address."
            >
                <ConnectionForm existing={null} />
            </PageShell>
        );
    }
    return (
        <PageShell
            title="Bolesa Connection"
            description="Partner credentials and the shipper address used for this channel."
            actions={
                <Button type="button" variant="secondary" onClick={() => test.mutate()} disabled={test.isPending}>
                    {test.isPending ? 'Testing…' : 'Test connection'}
                </Button>
            }
        >
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <StatusCard label="Status" value={data.isActive ? 'Active' : 'Inactive'} tone={data.isActive ? 'ok' : 'muted'} />
                <StatusCard label="Token" value={`···· ${data.tokenLast4 || '—'}`} />
                <StatusCard
                    label="Cash on delivery"
                    value={data.codEnabled ? 'On' : 'Off'}
                />
                <StatusCard label="Last verified" value={formatWhen(data.lastVerifiedAt)} />
            </div>
            {test.data && !test.data.ok && (
                <p className="text-sm text-destructive">Connection failed. {test.data.message}</p>
            )}
            {test.data?.ok && !celebrate && (
                <p className="text-sm">Connection accepted. {test.data.message}</p>
            )}
            {celebrate && <Celebration message={celebrate} onClose={() => setCelebrate(null)} />}
            {data.labelNote && <p className="text-sm text-muted-foreground">{data.labelNote}</p>}
            <div className="grid gap-4 xl:grid-cols-2">
                <ConnectionForm existing={data} />
                <MerchantSettings connection={data} />
            </div>
            <p className="text-xs text-muted-foreground">
                The customer sees one shipping price in this channel's currency. Card payment uses the card rate.
                Cash on delivery uses the cash-on-delivery rate.
            </p>
        </PageShell>
    );
}

function PageShell({
    title,
    description,
    actions,
    children,
}: {
    title: string;
    description?: string;
    actions?: ReactNode;
    children: ReactNode;
}) {
    return (
        <div className="mx-auto max-w-6xl space-y-4 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                    <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
                    {description && <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>}
                </div>
                {actions}
            </div>
            {children}
        </div>
    );
}

function StatusCard({ label, value, tone }: { label: string; value: string; tone?: 'ok' | 'muted' }) {
    return (
        <div className="rounded-lg border bg-card px-4 py-3">
            <div className="text-xs text-muted-foreground">{label}</div>
            <div className={`mt-1 text-sm font-medium ${tone === 'ok' ? 'text-foreground' : ''}`}>{value}</div>
        </div>
    );
}

function Celebration({ message, onClose }: { message: string; onClose: () => void }) {
    const closeRef = useRef(onClose);
    closeRef.current = onClose;
    useEffect(() => {
        const timer = window.setTimeout(() => closeRef.current(), 7000);
        return () => window.clearTimeout(timer);
    }, []);
    const pieces = ['🎉', '🎊', '✨', '🥳', '⭐'];
    return createPortal(
        <div
            className="fixed inset-0 flex items-center justify-center"
            style={{ zIndex: 2147483000 }}
            role="dialog"
            aria-label="Connection accepted"
            onClick={onClose}
        >
            <style>{celebrationCss}</style>
            <div className="absolute inset-0 bg-black/55" />
            {Array.from({ length: 36 }, (_, index) => (
                <span
                    key={index}
                    className="bolesa-confetti pointer-events-none absolute top-0 text-2xl"
                    style={{
                        left: `${(index * 29) % 100}%`,
                        animationDelay: `${(index % 9) * 0.16}s`,
                        animationDuration: `${2.4 + (index % 5) * 0.35}s`,
                    }}
                >
                    {pieces[index % pieces.length]}
                </span>
            ))}
            <div
                className="bolesa-celebrate relative mx-4 max-w-md rounded-2xl border bg-card px-8 py-7 text-center shadow-2xl"
                onClick={event => event.stopPropagation()}
            >
                <div className="text-6xl">🎉</div>
                <h3 className="mt-3 text-2xl font-semibold">Congratulations</h3>
                <p className="mt-2 text-sm text-muted-foreground">Connection accepted. {message}</p>
                <Button type="button" className="mt-5" onClick={onClose}>
                    Continue
                </Button>
            </div>
        </div>,
        document.body,
    );
}

const celebrationCss = `
@keyframes bolesa-fall {
  0% { transform: translateY(-12vh) rotate(0deg); opacity: 0; }
  12% { opacity: 1; }
  100% { transform: translateY(110vh) rotate(280deg); opacity: 0.9; }
}
@keyframes bolesa-pop {
  0% { transform: scale(0.6); opacity: 0; }
  70% { transform: scale(1.06); }
  100% { transform: scale(1); opacity: 1; }
}
.bolesa-confetti { animation-name: bolesa-fall; animation-timing-function: linear; animation-iteration-count: infinite; }
.bolesa-celebrate { animation: bolesa-pop 0.45s ease-out; }
@media (prefers-reduced-motion: reduce) {
  .bolesa-confetti { animation: none; top: 12%; }
  .bolesa-celebrate { animation: none; }
}
`;

function formatWhen(value: string | null | undefined): string {
    if (!value) {
        return 'Not verified';
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return value;
    }
    return date.toLocaleString();
}

const fieldClass = 'h-9 w-full rounded-md border bg-background px-3 text-sm';

type ShipperAddress = {
    name?: string;
    phone?: string;
    country_code?: string;
    resolution_hash?: string;
    address_line?: string;
};

function ConnectionForm({ existing }: { existing: any | null }) {
    const qc = useQueryClient();
    const shipper = (existing?.shipperAddress ?? {}) as ShipperAddress;
    const [apiBaseUrl, setApiBaseUrl] = useState(existing?.apiBaseUrl ?? '');
    const [token, setToken] = useState('');
    const [name, setName] = useState(shipper.name ?? '');
    const [phone, setPhone] = useState(shipper.phone ?? '');
    const [countryCode, setCountryCode] = useState(shipper.country_code ?? 'EG');
    const [resolutionHash, setResolutionHash] = useState(shipper.resolution_hash ?? '');
    const [addressLine, setAddressLine] = useState(shipper.address_line ?? '');
    const [formError, setFormError] = useState('');

    useEffect(() => {
        const next = (existing?.shipperAddress ?? {}) as ShipperAddress;
        setApiBaseUrl(existing?.apiBaseUrl ?? '');
        setName(next.name ?? '');
        setPhone(next.phone ?? '');
        setCountryCode(next.country_code ?? 'EG');
        setResolutionHash(next.resolution_hash ?? '');
        setAddressLine(next.address_line ?? '');
    }, [existing]);

    const save = useMutation({
        mutationFn: async () => {
            const input: Record<string, unknown> = {
                apiBaseUrl: apiBaseUrl.trim(),
                isActive: true,
                shipperAddress: {
                    name: name.trim(),
                    phone: phone.trim(),
                    country_code: countryCode.trim(),
                    resolution_hash: resolutionHash.trim(),
                    address_line: addressLine.trim(),
                },
            };
            if (token.trim()) {
                input.token = token.trim();
            }
            const result = await adminApi<{ updateBolesaConnection: any }>(saveConnectionMutation, { input });
            return result.updateBolesaConnection;
        },
        onSuccess: () => {
            setToken('');
            setFormError('');
            qc.invalidateQueries({ queryKey: ['bolesaConnection'] });
        },
    });

    const missingToken = !existing && !token.trim();

    return (
        <form
            className="space-y-5 rounded-lg border bg-card p-5"
            onSubmit={event => {
                event.preventDefault();
                if (missingToken) {
                    setFormError('Partner API token is required.');
                    return;
                }
                setFormError('');
                save.mutate();
            }}
        >
            <div>
                <h3 className="font-medium">{existing ? 'Connection details' : 'Add connection'}</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                    Saved for the channel selected in the dashboard.
                    {existing ? ' Leave the token blank to keep the current one.' : ''}
                </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
                <Field label="API base URL" className="sm:col-span-2">
                    <input className={fieldClass} value={apiBaseUrl} required placeholder="https://api.example/api/pcl/v1" onChange={event => setApiBaseUrl(event.target.value)} />
                </Field>
                <Field label="Partner API token" className="sm:col-span-2">
                    <input
                        className={fieldClass}
                        type="password"
                        value={token}
                        autoComplete="off"
                        placeholder={existing ? `Current token ends with ${existing.tokenLast4}` : 'Paste the Partner token'}
                        onChange={event => setToken(event.target.value)}
                    />
                </Field>
                <Field label="Shipper name">
                    <input className={fieldClass} value={name} required onChange={event => setName(event.target.value)} />
                </Field>
                <Field label="Shipper phone">
                    <input className={fieldClass} value={phone} required onChange={event => setPhone(event.target.value)} />
                </Field>
                <Field label="Country code">
                    <input className={fieldClass} value={countryCode} required onChange={event => setCountryCode(event.target.value)} />
                </Field>
                <Field label="City resolution hash">
                    <input className={fieldClass} value={resolutionHash} required onChange={event => setResolutionHash(event.target.value)} />
                </Field>
                <Field label="Address" className="sm:col-span-2">
                    <input className={fieldClass} value={addressLine} required onChange={event => setAddressLine(event.target.value)} />
                </Field>
            </div>
            <div className="flex items-center justify-between gap-3">
                <div className="text-sm">
                    {formError && <p className="text-destructive">{formError}</p>}
                    {save.error && <p className="text-destructive">{(save.error as Error).message}</p>}
                    {save.isSuccess && <p>Connection saved.</p>}
                </div>
                <Button type="submit" disabled={save.isPending || missingToken}>
                    {save.isPending ? 'Saving…' : existing ? 'Save connection' : 'Add connection'}
                </Button>
            </div>
        </form>
    );
}

function Field({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
    return (
        <label className={`block space-y-1.5 text-sm ${className ?? ''}`}>
            <span className="text-muted-foreground">{label}</span>
            {children}
        </label>
    );
}

type OfferDraft = { priority: string; profit: string };

function offersFromConnection(connection: any): Record<string, OfferDraft> {
    const drafts: Record<string, OfferDraft> = {};
    for (const offer of connection.serviceOffers ?? []) {
        if (!offer?.slug) {
            continue;
        }
        drafts[offer.slug] = {
            priority: String(offer.priority ?? 100),
            profit: offer.profitMinor ? (offer.profitMinor / 100).toString() : '',
        };
    }
    return drafts;
}

function formatStoredRate(minor: number | null | undefined, currency: string): string {
    if (minor == null) {
        return '—';
    }
    return `${(minor / 100).toFixed(2)} ${currency}`;
}

function minorFromMajorInput(value: string): number {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) {
        return 0;
    }
    return Math.round(parsed * 100);
}

function MerchantSettings({ connection }: { connection: any }) {
    const qc = useQueryClient();
    const services = useQuery({
        queryKey: ['bolesaAccountServices'],
        queryFn: async () => {
            const d = await adminApi<{ bolesaAccountServices: Array<{ slug: string; name: string }> }>(
                servicesQuery,
            );
            return d.bolesaAccountServices ?? [];
        },
    });
    const [allowOpen, setAllowOpen] = useState(connection.allowOpen === true);
    const [enabled, setEnabled] = useState<string[]>(connection.enabledServiceSlugs ?? []);
    const [offers, setOffers] = useState<Record<string, OfferDraft>>(() => offersFromConnection(connection));
    useEffect(() => {
        setAllowOpen(connection.allowOpen === true);
        setEnabled(connection.enabledServiceSlugs ?? []);
        setOffers(offersFromConnection(connection));
    }, [connection]);
    const save = useMutation({
        mutationFn: async () => {
            const d = await adminApi<{ updateBolesaConnection: any }>(settingsMutation, {
                input: {
                    allowOpen,
                    autoCreateAwb: false,
                    enabledServiceSlugs: enabled,
                    serviceOffers: enabled.map(slug => {
                        const priority = Number(offers[slug]?.priority);
                        return {
                            slug,
                            priority: Number.isFinite(priority) ? Math.trunc(priority) : 100,
                            profitMinor: minorFromMajorInput(offers[slug]?.profit ?? ''),
                        };
                    }),
                },
            });
            return d.updateBolesaConnection;
        },
        onSuccess: () => qc.invalidateQueries({ queryKey: ['bolesaConnection'] }),
    });
    const savedCatalog = connection.accountServices ?? [];
    const catalog = (services.data?.length ? services.data : savedCatalog) as Array<{ slug: string; name: string }>;
    const rates = new Map<string, { currencyCode: string; ccPriceMinor: number | null; codPriceMinor: number | null }>(
        (connection.serviceRates ?? []).map((rate: { slug: string; currencyCode: string; ccPriceMinor: number | null; codPriceMinor: number | null }) => [rate.slug, rate]),
    );
    const allSelected = catalog.length > 0 && catalog.every(row => enabled.includes(row.slug));
    function selectAll() {
        setEnabled(catalog.map(row => row.slug));
    }
    function clearAll() {
        setEnabled([]);
    }
    function toggle(slug: string) {
        setEnabled(current =>
            current.includes(slug) ? current.filter(item => item !== slug) : [...current, slug],
        );
    }
    function setOffer(slug: string, field: keyof OfferDraft, value: string) {
        setOffers(current => ({
            ...current,
            [slug]: {
                priority: current[slug]?.priority ?? '100',
                profit: current[slug]?.profit ?? '',
                [field]: value,
            },
        }));
    }
    return (
        <form
            className="space-y-5 rounded-lg border bg-card p-5"
            onSubmit={event => {
                event.preventDefault();
                save.mutate();
            }}
        >
            <div>
                <h3 className="font-medium">Shipment settings</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                    Customers see one shipping price. They do not see the carrier. You choose the carrier when you create the AWB.
                </p>
            </div>
            <div className="space-y-2">
                <label className="flex items-start gap-3 rounded-md border px-3 py-2 text-sm">
                    <input className="mt-0.5" type="checkbox" checked={allowOpen} onChange={event => setAllowOpen(event.target.checked)} />
                    <span>Allow the customer to open the shipment</span>
                </label>
                {allowOpen && (
                    <p className="text-xs text-destructive">
                        Bosta services need a public product photo. Without it, the shipment is not booked.
                    </p>
                )}
            </div>
            <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm text-muted-foreground">
                        Services that can supply the shipping price
                        {catalog.length > 0 && (
                            <span className="ml-2 text-xs">
                                {enabled.length} of {catalog.length}
                            </span>
                        )}
                    </p>
                    {catalog.length > 0 && (
                        <div className="flex gap-2">
                            <Button type="button" variant="secondary" onClick={selectAll} disabled={allSelected}>
                                Select all
                            </Button>
                            <Button type="button" variant="secondary" onClick={clearAll} disabled={enabled.length === 0}>
                                Clear
                            </Button>
                        </div>
                    )}
                </div>
                {services.isLoading && !catalog.length && <p className="text-sm text-muted-foreground">Loading services…</p>}
                {services.error && <p className="text-sm text-destructive">{(services.error as Error).message}</p>}
                {!services.isLoading && !catalog.length && (
                    <p className="text-sm text-muted-foreground">No services returned for this account.</p>
                )}
                {catalog.length > 0 && (
                    <div className="space-y-2">
                        {catalog.map(row => {
                            const checked = enabled.includes(row.slug);
                            const offer = offers[row.slug];
                            const rate = rates.get(row.slug);
                            return (
                                <div key={row.slug} className="rounded-md border p-3">
                                    <label className="flex items-center gap-3 text-sm">
                                        <input type="checkbox" checked={checked} onChange={() => toggle(row.slug)} />
                                        <span className="min-w-0">
                                            <span className="block">{row.name}</span>
                                            <span className="block truncate text-xs text-muted-foreground">{row.slug}</span>
                                        </span>
                                    </label>
                                    {rate && (
                                        <p className="mt-2 text-xs text-muted-foreground">
                                            Last card rate {formatStoredRate(rate.ccPriceMinor, rate.currencyCode)}
                                            {' · '}
                                            Last cash rate {formatStoredRate(rate.codPriceMinor, rate.currencyCode)}
                                        </p>
                                    )}
                                    {checked && (
                                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                                            <Field label="Priority">
                                                <input
                                                    className={fieldClass}
                                                    inputMode="numeric"
                                                    value={offer?.priority ?? '100'}
                                                    onChange={event => setOffer(row.slug, 'priority', event.target.value)}
                                                />
                                            </Field>
                                            <Field label="Profit">
                                                <input
                                                    className={fieldClass}
                                                    inputMode="decimal"
                                                    value={offer?.profit ?? ''}
                                                    onChange={event => setOffer(row.slug, 'profit', event.target.value)}
                                                />
                                            </Field>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
                <p className="text-xs text-muted-foreground">
                    Lower priority is used first. The customer pays the live carrier rate plus this profit. Each carrier response is saved here as the last card and cash rates. Checkout still requests a new price.
                </p>
            </div>
            <div className="flex items-center justify-between gap-3">
                <div className="text-sm">
                    {save.error && <p className="text-destructive">{(save.error as Error).message}</p>}
                    {save.isSuccess && <p>Settings saved.</p>}
                </div>
                <Button type="submit" disabled={save.isPending}>
                    {save.isPending ? 'Saving…' : 'Save settings'}
                </Button>
            </div>
        </form>
    );
}

function carrierChoiceLabel(choice: {
    name: string;
    carrierPriceMinor: number;
    profitMinor: number;
    currencyCode: string;
}): string {
    const carrier = formatStoredRate(choice.carrierPriceMinor, choice.currencyCode);
    if (!choice.profitMinor) {
        return `${choice.name} — ${carrier}`;
    }
    return `${choice.name} — ${carrier} + profit ${formatStoredRate(choice.profitMinor, choice.currencyCode)}`;
}

type CheckoutQuoteSnapshot = {
    serviceSlug?: string;
    carrierName?: string;
    priority?: number;
    priceMinor?: number;
    carrierPriceMinor?: number;
    profitMinor?: number;
    currencyCode?: string;
    paymentPreference?: string;
    capturedAt?: string;
};

type TrackingEventRow = {
    statusCode?: string | null;
    carrierStatus?: string | null;
    description?: string | null;
    location?: string | null;
    time?: string | null;
};

function parseCheckoutQuote(raw: unknown): CheckoutQuoteSnapshot | null {
    if (!raw || typeof raw !== 'string') {
        return null;
    }
    try {
        const parsed = JSON.parse(raw) as CheckoutQuoteSnapshot;
        if (!parsed || typeof parsed !== 'object') {
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
}

function useCheckoutQuote(order: any) {
    return useQuery({
        queryKey: ['bolesaOrderCheckoutQuote', order?.id],
        enabled: Boolean(order?.id),
        queryFn: async () => {
            const data = await adminApi<{
                order: { customFields?: { bolesaQuote?: string; bolesaServiceSlug?: string } } | null;
            }>(orderCheckoutQuoteQuery, { id: order.id });
            return data.order?.customFields ?? null;
        },
        select: fields =>
            parseCheckoutQuote(fields?.bolesaQuote) ??
            parseCheckoutQuote(order?.customFields?.bolesaQuote),
    });
}

function CheckoutShippingSnapshot({
    quote,
    isLoading,
}: {
    quote: CheckoutQuoteSnapshot | null | undefined;
    isLoading: boolean;
}) {
    if (isLoading && !quote) {
        return <p className="text-sm text-muted-foreground">Loading checkout shipping…</p>;
    }
    if (!quote) {
        return (
            <p className="text-sm text-muted-foreground">
                No frozen checkout shipping quote on this order.
            </p>
        );
    }
    const currency = quote.currencyCode || 'EGP';
    const company = quote.carrierName || humanizeSlug(quote.serviceSlug) || 'Unknown carrier';
    const preference = quote.paymentPreference === 'cod' ? 'Cash on delivery' : 'Card / prepaid';
    return (
        <Collapsible className="rounded-md border">
            <CollapsibleTrigger className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm font-medium hover:bg-muted/40">
                <span>
                    Checkout shipping · {company} ·{' '}
                    {typeof quote.priceMinor === 'number'
                        ? formatStoredRate(quote.priceMinor, currency)
                        : '—'}
                </span>
                <span className="text-xs font-normal text-muted-foreground">Details</span>
            </CollapsibleTrigger>
            <CollapsibleContent>
                <dl className="grid gap-2 border-t px-3 py-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                    <MetaItem label="Payment" value={preference} />
                    <MetaItem
                        label="Carrier rate"
                        value={
                            typeof quote.carrierPriceMinor === 'number'
                                ? formatStoredRate(quote.carrierPriceMinor, currency)
                                : '—'
                        }
                    />
                    <MetaItem
                        label="Profit"
                        value={
                            typeof quote.profitMinor === 'number'
                                ? formatStoredRate(quote.profitMinor, currency)
                                : '—'
                        }
                    />
                    <MetaItem
                        label="Captured"
                        value={quote.capturedAt ? formatWhen(quote.capturedAt) : '—'}
                    />
                </dl>
                <p className="border-t px-3 py-2 text-xs text-muted-foreground">
                    Frozen at checkout. Later profit edits in Bolesa Connection do not change these numbers.
                </p>
            </CollapsibleContent>
        </Collapsible>
    );
}

function CarrierChoice({
    order,
    checkoutQuote,
}: {
    order: any;
    checkoutQuote?: CheckoutQuoteSnapshot | null;
}) {
    const choices = useQuery({
        queryKey: ['bolesaOrderCarrierChoices', order?.id],
        enabled: Boolean(order?.id),
        queryFn: async () => {
            const data = await adminApi<{
                bolesaOrderCarrierChoices: {
                    paymentPreference: string;
                    selectedSlug: string;
                    choices: Array<{
                        slug: string;
                        name: string;
                        carrierPriceMinor: number;
                        profitMinor: number;
                        currencyCode: string;
                    }>;
                };
            }>(carrierChoicesQuery, { orderId: order.id });
            return data.bolesaOrderCarrierChoices;
        },
    });
    const [slug, setSlug] = useState('');
    useEffect(() => {
        if (choices.data?.selectedSlug) {
            setSlug(choices.data.selectedSlug);
        }
    }, [choices.data?.selectedSlug]);
    const save = useMutation({
        mutationFn: async () => {
            const data = await adminApi<{ setOrderCustomFields: { id: string } }>(setCarrierMutation, {
                input: { id: order.id, customFields: { bolesaServiceSlug: slug } },
            });
            return data.setOrderCustomFields;
        },
        onSuccess: () => toast.success('Carrier saved'),
        onError: (error: Error) => toast.error('Could not save carrier', { description: error.message }),
    });
    const rows = choices.data?.choices ?? [];
    const selected = rows.find(row => row.slug === slug);
    const dirty = Boolean(slug && slug !== choices.data?.selectedSlug);
    const snapshot = checkoutQuote ?? parseCheckoutQuote(order?.customFields?.bolesaQuote);

    return (
        <div className="space-y-3 rounded-md border p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <div className="text-sm font-medium">Carrier</div>
                    <p className="text-xs text-muted-foreground">
                        Chooses who creates the next AWB. Does not re-bill the customer.
                    </p>
                </div>
                {selected && <Badge variant="secondary">{selected.name}</Badge>}
            </div>
            {snapshot?.carrierName && (
                <p className="text-xs text-muted-foreground">
                    Checkout winner: {snapshot.carrierName}
                    {typeof snapshot.profitMinor === 'number'
                        ? ` · profit ${formatStoredRate(snapshot.profitMinor, snapshot.currencyCode || 'EGP')}`
                        : ''}
                </p>
            )}
            {choices.isLoading && <p className="text-sm text-muted-foreground">Loading carriers…</p>}
            {choices.error && (
                <p className="text-sm text-destructive">{(choices.error as Error).message}</p>
            )}
            {!choices.isLoading && !choices.error && rows.length === 0 && (
                <p className="text-sm text-muted-foreground">No carrier returned a price for this order.</p>
            )}
            <div className="flex flex-wrap items-end gap-2">
                <label className="min-w-56 flex-1 space-y-1 text-sm">
                    <span className="text-muted-foreground">Service</span>
                    <select
                        className={fieldClass}
                        value={slug}
                        disabled={choices.isLoading}
                        onChange={event => setSlug(event.target.value)}
                    >
                        <option value="">Choose a carrier</option>
                        {rows.map(row => (
                            <option key={row.slug} value={row.slug}>
                                {carrierChoiceLabel(row)}
                            </option>
                        ))}
                    </select>
                </label>
                <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={!dirty || save.isPending}
                    onClick={() => save.mutate()}
                >
                    {save.isPending ? 'Saving…' : 'Save carrier'}
                </Button>
            </div>
        </div>
    );
}

function BolesaShipmentBlock({ context }: { context: { entity?: any } }) {
    const order = context.entity;
    const checkoutQuote = useCheckoutQuote(order);
    const fulfillments = order?.fulfillments ?? [];
    const bolesa = fulfillments.filter(
        (f: any) =>
            f.handlerCode === 'bolesa-fulfillment' ||
            f.method === 'Bolesa' ||
            f.customFields?.bolesaSyncStatus != null,
    );
    return (
        <div className="space-y-3 text-sm">
            <CheckoutShippingSnapshot quote={checkoutQuote.data} isLoading={checkoutQuote.isLoading} />
            {bolesa.length === 0 ? (
                <>
                    <CarrierChoice order={order} checkoutQuote={checkoutQuote.data} />
                    <div className="rounded-md border border-dashed p-3 text-muted-foreground">
                        <p className="font-medium text-foreground">No Bolesa shipment yet</p>
                        <p className="mt-1">
                            Save a carrier, then use <span className="font-medium">Fulfill order</span> in
                            the top action bar to create the AWB.
                        </p>
                    </div>
                </>
            ) : (
                bolesa.map((f: any) => (
                    <ShipmentCard
                        key={f.id}
                        order={order}
                        fulfillment={f}
                        checkoutQuote={checkoutQuote.data}
                    />
                ))
            )}
        </div>
    );
}

function ShipmentCard({
    order,
    fulfillment,
    checkoutQuote,
}: {
    order: any;
    fulfillment: any;
    checkoutQuote?: CheckoutQuoteSnapshot | null;
}) {
    const fulfillmentId = String(fulfillment.id);
    const qc = useQueryClient();
    const [cancelOpen, setCancelOpen] = useState(false);
    const [historyExpanded, setHistoryExpanded] = useState(false);
    const { data, isLoading } = useQuery({
        queryKey: ['bolesaShipment', fulfillmentId],
        queryFn: async () => {
            const data = await adminApi<{ bolesaShipment: any }>(shipmentQuery, { fulfillmentId });
            return data.bolesaShipment;
        },
    });

    const invalidateOrderAndShipment = async () => {
        await qc.invalidateQueries({ queryKey: ['bolesaShipment', fulfillmentId] });
        await qc.invalidateQueries({ queryKey: ['DetailPage'] });
    };

    const retry = useMutation({
        mutationFn: async () => {
            const data = await adminApi<{ bolesaRetryShipment: any }>(retryMutation, { fulfillmentId });
            return data.bolesaRetryShipment;
        },
        onSuccess: async () => {
            await invalidateOrderAndShipment();
            toast.success('AWB create queued');
        },
        onError: (error: Error) => toast.error('Could not create AWB', { description: error.message }),
    });
    const cancel = useMutation({
        mutationFn: async () => {
            const data = await adminApi<{ bolesaCancelShipment: any }>(cancelMutation, { fulfillmentId });
            return data.bolesaCancelShipment;
        },
        onSuccess: async () => {
            setCancelOpen(false);
            await invalidateOrderAndShipment();
            toast.success('Cancellation requested');
        },
        onError: (error: Error) => toast.error('Could not cancel shipment', { description: error.message }),
    });
    const refreshTracking = useMutation({
        mutationFn: async () => {
            const data = await adminApi<{ bolesaRefreshShipmentTracking: any }>(refreshTrackingMutation, {
                fulfillmentId,
            });
            return data.bolesaRefreshShipmentTracking;
        },
        onSuccess: async result => {
            await invalidateOrderAndShipment();
            toast.success('Tracking synced', {
                description: result?.statusCode ? `Status: ${result.statusCode}` : undefined,
            });
        },
        onError: (error: Error) => toast.error('Could not sync tracking', { description: error.message }),
    });

    const trackingNumber =
        data?.trackingNumber || fulfillment.trackingCode || fulfillment.customFields?.bolesaTrackingNumber;
    const statusCode = data?.statusCode || fulfillment.customFields?.bolesaStatus;
    const syncStatus = data?.syncStatus || fulfillment.customFields?.bolesaSyncStatus;
    const created = syncStatus === 'created' && Boolean(trackingNumber);
    const failed = syncStatus === 'failed' || syncStatus === 'retry_exhausted';
    const terminal = isTerminalStatus(statusCode);
    const canCreate = failed || syncStatus === 'requested';
    const canSync = created && Boolean(trackingNumber);
    const canCancel = created && !terminal && syncStatus !== 'canceled' && syncStatus !== 'cancel_requested';
    const labelHref = httpLabelUrl(data?.labelUrl);
    const events = sortTrackingEvents(Array.isArray(data?.trackingEvents) ? data.trackingEvents : []);
    const visibleEvents = historyExpanded ? events : events.slice(0, 3);
    const carrierName =
        checkoutQuote?.carrierName ||
        humanizeSlug(data?.carrierServiceSlug || order?.customFields?.bolesaServiceSlug) ||
        '—';
    const piecesRejected = /number of pieces|carrier_rejected/i.test(String(data?.lastError ?? ''));
    const busy = retry.isPending || cancel.isPending || refreshTracking.isPending;

    if (isLoading && !data) {
        return <p className="text-muted-foreground">Loading shipment…</p>;
    }

    return (
        <div className="space-y-3 rounded-lg border bg-card p-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold">Shipment overview</span>
                        <StatusPill statusCode={statusCode} syncStatus={syncStatus} />
                        {labelHref ? (
                            <Badge variant="success">Label ready</Badge>
                        ) : (
                            <Badge variant="secondary">No label</Badge>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-muted-foreground">Tracking</span>
                        <code className="rounded bg-muted px-1.5 py-0.5 text-xs">
                            {trackingNumber || '—'}
                        </code>
                        {trackingNumber && (
                            <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => copyText(trackingNumber)}
                            >
                                Copy
                            </Button>
                        )}
                    </div>
                </div>
                <dl className="grid min-w-48 grid-cols-2 gap-x-4 gap-y-1 text-xs sm:text-sm">
                    <MetaItem label="Carrier" value={carrierName} />
                    <MetaItem label="Fulfillment" value={`#${fulfillmentId}`} />
                    <MetaItem
                        label="Last sync"
                        value={data?.lastStatusAt ? formatWhen(data.lastStatusAt) : '—'}
                    />
                    <MetaItem label="Sync" value={syncLabel(syncStatus)} />
                </dl>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                {canCreate && (
                    <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() => retry.mutate()}
                    >
                        {retry.isPending
                            ? 'Working…'
                            : failed
                              ? 'Create AWB again'
                              : 'Create AWB'}
                    </Button>
                )}
                {canSync && (
                    <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => refreshTracking.mutate()}
                    >
                        {refreshTracking.isPending ? 'Syncing…' : 'Sync tracking'}
                    </Button>
                )}
                {labelHref && (
                    <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => window.open(labelHref, '_blank', 'noopener,noreferrer')}
                    >
                        Download label
                    </Button>
                )}
                {canCancel && (
                    <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={busy}
                        onClick={() => setCancelOpen(true)}
                    >
                        Cancel shipment
                    </Button>
                )}
                <span className="ml-auto text-xs text-muted-foreground">Auto-sync every 15 minutes</span>
            </div>

            {failed && (
                <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-destructive">
                    Not created in Bolesa. {data?.lastError}
                    {piecesRejected && (
                        <div className="mt-1 text-foreground">
                            Bosta allows 1 piece. Create AWB again sends a single piece with the combined
                            weight.
                        </div>
                    )}
                </div>
            )}

            {events.length > 0 && (
                <div className="space-y-2 border-t pt-3">
                    <div className="flex items-center justify-between gap-2">
                        <div className="font-medium">Tracking history</div>
                        {events.length > 3 && (
                            <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setHistoryExpanded(value => !value)}
                            >
                                {historyExpanded ? 'Show less' : `Show all (${events.length})`}
                            </Button>
                        )}
                    </div>
                    <ol className="relative space-y-0 border-l border-border pl-3">
                        {visibleEvents.map((event, index) => {
                            const title = trackingEventTitle(event);
                            const detail = [event.description, event.carrierStatus]
                                .filter(Boolean)
                                .filter((value, i, arr) => arr.indexOf(value) === i && value !== title)
                                .join(' · ');
                            return (
                                <li
                                    key={`${event.time ?? ''}-${event.statusCode ?? ''}-${index}`}
                                    className="relative pb-3 last:pb-0"
                                >
                                    <span
                                        className={`absolute -left-[0.91rem] top-1.5 size-2 rounded-full ${
                                            index === 0 ? 'bg-primary' : 'bg-muted-foreground/50'
                                        }`}
                                    />
                                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                                        <div className={`font-medium ${index === 0 ? '' : 'text-foreground/90'}`}>
                                            {title}
                                        </div>
                                        <div className="text-xs text-muted-foreground">
                                            {event.time || '—'}
                                        </div>
                                    </div>
                                    {(detail || event.location) && (
                                        <div className="text-xs text-muted-foreground">
                                            {[event.location, detail].filter(Boolean).join(' · ')}
                                        </div>
                                    )}
                                </li>
                            );
                        })}
                    </ol>
                </div>
            )}

            <TechnicalDetails
                trackingNumber={trackingNumber}
                statusCode={statusCode}
                syncStatus={syncStatus}
                attempt={data?.attempt}
                codCollectionStatus={data?.codCollectionStatus}
                codRemittanceStatus={data?.codRemittanceStatus}
                partnerRequest={data?.partnerRequest}
                partnerResponse={data?.partnerResponse}
            />

            <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Cancel Bolesa shipment?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This requests cancellation for tracking {trackingNumber || fulfillmentId} in
                            Bolesa. The action cannot be undone from this screen.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={cancel.isPending}>Keep shipment</AlertDialogCancel>
                        <AlertDialogAction
                            disabled={cancel.isPending}
                            onClick={event => {
                                event.preventDefault();
                                cancel.mutate();
                            }}
                        >
                            {cancel.isPending ? 'Cancelling…' : 'Cancel shipment'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}

function TechnicalDetails({
    trackingNumber,
    statusCode,
    syncStatus,
    attempt,
    codCollectionStatus,
    codRemittanceStatus,
    partnerRequest,
    partnerResponse,
}: {
    trackingNumber?: string | null;
    statusCode?: string | null;
    syncStatus?: string | null;
    attempt?: number;
    codCollectionStatus?: string | null;
    codRemittanceStatus?: string | null;
    partnerRequest?: unknown;
    partnerResponse?: unknown;
}) {
    return (
        <Collapsible className="rounded-md border">
            <CollapsibleTrigger className="flex w-full items-center justify-between px-3 py-2 text-left text-sm font-medium hover:bg-muted/40">
                Technical details
                <span className="text-xs font-normal text-muted-foreground">Admin only</span>
            </CollapsibleTrigger>
            <CollapsibleContent>
                <dl className="grid gap-2 border-t px-3 py-3 text-sm sm:grid-cols-2">
                    <MetaItem label="Tracking number" value={trackingNumber || '—'} mono />
                    <MetaItem label="Bolesa status" value={statusCode || '—'} />
                    <MetaItem label="Sync status" value={syncStatus || '—'} />
                    <MetaItem label="Attempt" value={attempt != null ? String(attempt) : '—'} />
                    <MetaItem label="COD collection" value={codCollectionStatus || '—'} />
                    <MetaItem label="COD remittance" value={codRemittanceStatus || '—'} />
                </dl>
                {(partnerRequest || partnerResponse) && (
                    <pre className="max-h-48 overflow-auto border-t bg-muted/30 p-3 text-xs">
                        {JSON.stringify({ request: partnerRequest, response: partnerResponse }, null, 2)}
                    </pre>
                )}
            </CollapsibleContent>
        </Collapsible>
    );
}

function MetaItem({
    label,
    value,
    mono,
}: {
    label: string;
    value: string;
    mono?: boolean;
}) {
    return (
        <div>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className={mono ? 'font-mono text-xs' : 'font-medium'}>{value}</dd>
        </div>
    );
}

function StatusPill({
    statusCode,
    syncStatus,
}: {
    statusCode?: string | null;
    syncStatus?: string | null;
}) {
    const label = statusCode || syncLabel(syncStatus || undefined);
    const variant = statusBadgeVariant(statusCode, syncStatus);
    return <Badge variant={variant}>{label}</Badge>;
}

function statusBadgeVariant(
    statusCode?: string | null,
    syncStatus?: string | null,
): 'default' | 'secondary' | 'destructive' | 'success' | 'warning' {
    const status = (statusCode || '').toUpperCase();
    if (status === 'DELIVERED') return 'success';
    if (status === 'CANCELED' || syncStatus === 'failed' || syncStatus === 'retry_exhausted') {
        return 'destructive';
    }
    if (
        status === 'PICKED UP' ||
        status === 'IN TRANSIT' ||
        status === 'OUT FOR DELIVERY' ||
        status === 'READY FOR SHIPMENT'
    ) {
        return 'warning';
    }
    return 'secondary';
}

function httpLabelUrl(value: unknown): string | null {
    if (typeof value !== 'string' || !value.trim()) {
        return null;
    }
    try {
        const url = new URL(value.trim());
        if (url.protocol === 'https:' || url.protocol === 'http:') {
            return url.toString();
        }
    } catch {
        return null;
    }
    return null;
}

function syncLabel(status: string | undefined): string {
    if (status === 'created') return 'In Bolesa';
    if (status === 'failed' || status === 'retry_exhausted') return 'Create failed';
    if (status === 'awaiting_bolesa') return 'Waiting for Bolesa';
    if (status === 'requested') return 'Queued';
    if (status === 'canceled' || status === 'cancel_requested') return 'Cancel requested';
    return status ?? 'Not sent';
}

function isTerminalStatus(status: string | null | undefined): boolean {
    if (!status) return false;
    const s = status.toUpperCase();
    return s === 'DELIVERED' || s === 'RETURNED' || s === 'CANCELED' || s === 'COMPENSATED';
}

function humanizeSlug(slug: string | null | undefined): string | null {
    if (!slug) return null;
    const parts = slug.split('_').filter(Boolean);
    if (!parts.length) return slug;
    const carrier = parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
    return carrier;
}

function sortTrackingEvents(events: TrackingEventRow[]): TrackingEventRow[] {
    return [...events].sort((a, b) => {
        const at = Date.parse(String(a.time ?? '')) || 0;
        const bt = Date.parse(String(b.time ?? '')) || 0;
        return bt - at;
    });
}

/** Prefer readable carrier/Bolesa labels over numeric placeholder codes. */
function trackingEventTitle(event: TrackingEventRow): string {
    const code = event.statusCode?.trim();
    if (code && !/^\d+$/.test(code)) {
        return code;
    }
    return event.carrierStatus || event.description || code || 'Update';
}

async function copyText(value: string) {
    try {
        await navigator.clipboard.writeText(value);
        toast.success('Copied tracking number');
    } catch {
        toast.error('Could not copy');
    }
}

defineDashboardExtension({
    routes: [
        {
            path: '/bolesa-connection',
            loader: () => ({ breadcrumb: 'Bolesa Connection' }),
            component: () => <BolesaConnectionPage />,
            navMenuItem: {
                id: 'bolesa-connection',
                title: 'Bolesa Connection',
                sectionId: 'settings',
            },
            requiresPermission: 'ReadBolesaConnection',
        },
    ],
    pageBlocks: [
        {
            id: 'bolesa-shipment-status',
            title: 'Bolesa Shipping',
            location: {
                pageId: 'order-detail',
                column: 'main',
                position: { blockId: 'fulfillment-details', order: 'after' },
            },
            component: ({ context }) => <BolesaShipmentBlock context={context} />,
        },
    ],
});
