'use client';

import {useEffect, useId, useMemo, useRef, useState} from 'react';
import {
    Check,
    CheckCircle2,
    ChevronDown,
    Circle,
    Copy,
    MapPin,
    Package,
    PackageCheck,
    PlaneTakeoff,
    Truck,
    AlertTriangle,
    Warehouse,
} from 'lucide-react';
import {useLocale, useTranslations} from 'next-intl';
import {Badge} from '@/components/ui/badge';
import {Button} from '@/components/ui/button';
import {Card, CardContent} from '@/components/ui/card';
import {Separator} from '@/components/ui/separator';
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import {cn} from '@/lib/utils';
import {formatDate} from '@/platform/i18n/format';
import {toIntlLocale} from '@/platform/i18n/locale-utils';
import {
    type BolesaCustomerShipment,
    type BolesaCustomerTrackingEvent,
    type CustomerShipmentStage,
    STAGE_RANK,
    TIMELINE_STAGES,
} from '@/features/account/bolesa-shipments-types';

interface ShipmentTrackingProps {
    shipments: BolesaCustomerShipment[];
    orderCode: string;
    orderCreatedAt: string;
}

const HISTORY_PREVIEW = 1;

function parseEventMs(value: string | null | undefined): number | null {
    if (!value) {
        return null;
    }
    const normalized = value.includes('T') ? value : value.replace(' ', 'T');
    const ms = Date.parse(normalized);
    return Number.isFinite(ms) ? ms : null;
}

function formatEventDate(value: string | null | undefined, locale: string): string {
    const ms = parseEventMs(value);
    if (ms == null) {
        return value?.trim() || '';
    }
    return formatDate(new Date(ms).toISOString(), 'long', locale);
}

function formatEventDateTime(value: string | null | undefined, locale: string): string {
    const ms = parseEventMs(value);
    if (ms == null) {
        return value?.trim() || '';
    }
    return new Date(ms).toLocaleString(toIntlLocale(locale), {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    });
}

function eventIcon(event: BolesaCustomerTrackingEvent, className?: string) {
    const cls = cn('h-3.5 w-3.5', className);
    const blob = `${event.title} ${event.description ?? ''}`.toLowerCase();
    if (event.stage === 'delivered' || blob.includes('successfully delivered')) {
        return <CheckCircle2 className={cls} />;
    }
    if (event.stage === 'out_for_delivery' || blob.includes('delivering')) {
        return <Truck className={cls} />;
    }
    if (blob.includes('departure') || blob.includes('departed') || blob.includes('loaded')) {
        return <PlaneTakeoff className={cls} />;
    }
    if (blob.includes('arrival') || blob.includes('arrived')) {
        return <Warehouse className={cls} />;
    }
    if (blob.includes('picked') || event.stage === 'in_transit') {
        return <Package className={cls} />;
    }
    if (event.stage === 'created') {
        return <PackageCheck className={cls} />;
    }
    if (event.stage === 'exception' || event.stage === 'returned' || event.stage === 'cancelled') {
        return <AlertTriangle className={cls} />;
    }
    return <Circle className={cls} />;
}

function stageIcon(stage: CustomerShipmentStage, className?: string) {
    const cls = cn('h-4 w-4', className);
    switch (stage) {
        case 'placed':
            return <Package className={cls} />;
        case 'created':
            return <PackageCheck className={cls} />;
        case 'in_transit':
        case 'out_for_delivery':
            return <Truck className={cls} />;
        case 'delivered':
            return <CheckCircle2 className={cls} />;
        case 'exception':
        case 'returned':
        case 'cancelled':
            return <AlertTriangle className={cls} />;
        default:
            return <Circle className={cls} />;
    }
}

function stageState(
    stage: CustomerShipmentStage,
    currentStage: CustomerShipmentStage,
    currentRank: number,
    isDelivered: boolean,
): 'complete' | 'current' | 'upcoming' {
    const rank = STAGE_RANK[stage];
    if (isDelivered) {
        return rank <= STAGE_RANK.delivered ? 'complete' : 'upcoming';
    }
    if (stage === currentStage) {
        return 'current';
    }
    if (currentStage === 'exception' && stage === 'in_transit') {
        return 'current';
    }
    if (rank < currentRank) {
        return 'complete';
    }
    return 'upcoming';
}

/** First carrier event that maps to a timeline stage (newest first list). */
function eventForStage(
    events: BolesaCustomerTrackingEvent[],
    stage: CustomerShipmentStage,
): BolesaCustomerTrackingEvent | undefined {
    return events.find(e => e.stage === stage);
}

export function ShipmentTracking({shipments, orderCode, orderCreatedAt}: ShipmentTrackingProps) {
    const t = useTranslations('Account.tracking');

    if (!shipments.length) {
        return (
            <Card className="border-dashed">
                <CardContent className="py-8 text-center">
                    <Package className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
                    <p className="font-medium">{t('preparingTitle')}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{t('preparingDescription')}</p>
                </CardContent>
            </Card>
        );
    }

    return (
        <div className="space-y-4">
            {shipments.length > 1 && (
                <p className="text-sm text-muted-foreground">
                    {t('multipleShipments', {count: shipments.length})}
                </p>
            )}
            {shipments.map((shipment, index) => (
                <ShipmentCard
                    key={shipment.id}
                    shipment={shipment}
                    orderCode={orderCode}
                    orderCreatedAt={orderCreatedAt}
                    index={index}
                    total={shipments.length}
                />
            ))}
        </div>
    );
}

function ShipmentCard({
    shipment,
    orderCode,
    orderCreatedAt,
    index,
    total,
}: {
    shipment: BolesaCustomerShipment;
    orderCode: string;
    orderCreatedAt: string;
    index: number;
    total: number;
}) {
    const t = useTranslations('Account.tracking');
    const locale = useLocale();
    const [selectedStage, setSelectedStage] = useState<CustomerShipmentStage | null>(null);
    const [copied, setCopied] = useState(false);
    const [entered, setEntered] = useState(false);
    const [historyExpanded, setHistoryExpanded] = useState(false);
    const historySectionRef = useRef<HTMLDivElement>(null);
    const progressId = useId();

    const currentRank = STAGE_RANK[shipment.stage] ?? 0;
    const progressPct = shipment.isDelivered
        ? 100
        : Math.min(100, Math.max(0, (currentRank / (TIMELINE_STAGES.length - 1)) * 100));

    useEffect(() => {
        const reduce =
            typeof window !== 'undefined' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduce) {
            setEntered(true);
            return;
        }
        const frame = requestAnimationFrame(() => setEntered(true));
        return () => cancelAnimationFrame(frame);
    }, []);

    const events = shipment.trackingEvents;
    const latestEvent = events[0] ?? null;

    const highlightedEvents = useMemo(() => {
        if (!selectedStage) {
            return events;
        }
        const matching = events.filter(e => e.stage === selectedStage);
        return matching.length ? matching : events;
    }, [events, selectedStage]);

    const visibleEvents = historyExpanded
        ? highlightedEvents
        : highlightedEvents.slice(0, HISTORY_PREVIEW);
    const hasMore = highlightedEvents.length > HISTORY_PREVIEW;

    const lastLocation =
        latestEvent?.location?.trim() ||
        events.find(e => e.location?.trim())?.location ||
        null;

    const carrierDeliveredAt =
        events.find(e => e.stage === 'delivered')?.time ||
        (shipment.isDelivered ? latestEvent?.time : null) ||
        null;

    /**
     * Latest update headline: prefer the carrier event title (already normalized),
     * but when status is delivered keep the authoritative stage label if titles diverge.
     */
    const latestHeadline = (() => {
        if (!latestEvent) {
            return null;
        }
        if (
            (shipment.isDelivered || shipment.stage === 'delivered') &&
            latestEvent.stage === 'delivered'
        ) {
            return t('stages.delivered');
        }
        return latestEvent.title;
    })();

    function selectStage(stage: CustomerShipmentStage | null) {
        const next = selectedStage === stage ? null : stage;
        setSelectedStage(next);
        if (next) {
            const hasEvents = events.some(e => e.stage === next);
            if (hasEvents) {
                setHistoryExpanded(true);
                requestAnimationFrame(() => {
                    historySectionRef.current?.scrollIntoView({
                        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                            ? 'auto'
                            : 'smooth',
                        block: 'nearest',
                    });
                });
            }
        }
    }

    async function copyTracking() {
        if (!shipment.trackingNumber) {
            return;
        }
        try {
            await navigator.clipboard.writeText(shipment.trackingNumber);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            setCopied(false);
        }
    }

    const statusTone = shipment.isDelivered
        ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/25'
        : shipment.stage === 'exception' || shipment.stage === 'cancelled'
          ? 'bg-amber-500/15 text-amber-900 dark:text-amber-100 border-amber-500/25'
          : 'bg-sky-500/15 text-sky-900 dark:text-sky-100 border-sky-500/25';

    return (
        <Card
            className={cn(
                'overflow-hidden border-border/80 shadow-sm transition-[opacity,transform] duration-500',
                entered ? 'translate-y-0 opacity-100' : 'translate-y-1 opacity-0',
                'motion-reduce:translate-y-0 motion-reduce:opacity-100 motion-reduce:transition-none',
            )}
        >
            <CardContent className="space-y-5 p-5 sm:p-6">
                {/* Status + latest carrier update */}
                <div className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                                {total > 1
                                    ? t('shipmentN', {n: index + 1})
                                    : t('shipmentTracking')}
                            </p>
                            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                                {t(`stages.${shipment.stage}` as 'stages.delivered')}
                            </h2>
                            <p className="text-sm text-muted-foreground">
                                {t('orderRef', {code: orderCode})}
                                {shipment.carrierName ? ` · ${shipment.carrierName}` : ''}
                            </p>
                        </div>
                        <Badge
                            className={cn('border text-xs font-medium', statusTone)}
                            variant="secondary"
                        >
                            {shipment.statusLabel ||
                                t(`stages.${shipment.stage}` as 'stages.delivered')}
                        </Badge>
                    </div>

                    {latestEvent && latestHeadline ? (
                        <div className="rounded-xl border bg-muted/30 p-4">
                            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                                {t('latestUpdate')}
                            </p>
                            <p className="mt-1 text-sm font-semibold">{latestHeadline}</p>
                            {latestEvent.description &&
                                latestEvent.description !== latestHeadline &&
                                latestEvent.description !== latestEvent.title && (
                                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                                        {latestEvent.description}
                                    </p>
                                )}
                            {latestEvent.description &&
                                latestEvent.description === latestEvent.title &&
                                latestEvent.title !== latestHeadline && (
                                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                                        {latestEvent.description}
                                    </p>
                                )}
                            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                                {latestEvent.time && (
                                    <span>{formatEventDateTime(latestEvent.time, locale)}</span>
                                )}
                                {lastLocation && (
                                    <span className="inline-flex items-center gap-1">
                                        <MapPin className="h-3 w-3 shrink-0" aria-hidden />
                                        <span>
                                            {t('lastLocation')}: {lastLocation}
                                        </span>
                                    </span>
                                )}
                                {shipment.carrierName && (
                                    <span>
                                        {t('carrier')}: {shipment.carrierName}
                                    </span>
                                )}
                            </div>
                        </div>
                    ) : null}
                </div>

                <Separator />

                {/* Tracking number */}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                        <p className="text-xs text-muted-foreground">{t('trackingNumber')}</p>
                        <p className="font-mono text-sm font-medium tracking-wide">
                            {shipment.trackingNumber || t('trackingPending')}
                        </p>
                        {shipment.isDelivered && carrierDeliveredAt && (
                            <p className="text-xs text-muted-foreground">
                                {t('carrierDeliveredOn', {
                                    date: formatEventDate(carrierDeliveredAt, locale),
                                })}
                            </p>
                        )}
                        {!shipment.isDelivered && latestEvent?.time && (
                            <p className="text-xs text-muted-foreground">
                                {t('lastUpdate')}: {formatEventDateTime(latestEvent.time, locale)}
                            </p>
                        )}
                    </div>
                    {shipment.trackingNumber && (
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="shrink-0 transition-colors hover:bg-muted"
                            onClick={copyTracking}
                        >
                            {copied ? (
                                <>
                                    <Check className="me-1.5 h-3.5 w-3.5" />
                                    {t('copied')}
                                </>
                            ) : (
                                <>
                                    <Copy className="me-1.5 h-3.5 w-3.5" />
                                    {t('copyTracking')}
                                </>
                            )}
                        </Button>
                    )}
                </div>

                <Separator />

                <ShipmentTimeline
                    progressId={progressId}
                    currentStage={shipment.stage}
                    currentRank={currentRank}
                    progressPct={progressPct}
                    entered={entered}
                    selectedStage={selectedStage}
                    onSelect={selectStage}
                    orderCreatedAt={orderCreatedAt}
                    shipment={shipment}
                />

                {shipment.items.length > 0 && (
                    <>
                        <Separator />
                        <div>
                            <h3 className="mb-2 text-sm font-semibold">{t('inThisShipment')}</h3>
                            <ul className="space-y-1.5 text-sm text-muted-foreground">
                                {shipment.items.map(item => (
                                    <li
                                        key={`${shipment.id}-${item.orderLineId}`}
                                        className="flex justify-between gap-3"
                                    >
                                        <span className="text-foreground/90">{item.name}</span>
                                        <span className="shrink-0 tabular-nums">× {item.quantity}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </>
                )}

                <Separator />

                <div ref={historySectionRef}>
                    <TrackingHistory
                        events={visibleEvents}
                        allCount={highlightedEvents.length}
                        hasMore={hasMore}
                        expanded={historyExpanded}
                        onToggle={() => setHistoryExpanded(v => !v)}
                        selectedStage={selectedStage}
                        lastStatusAt={shipment.lastStatusAt}
                        showLatestHighlight={!selectedStage}
                    />
                </div>
            </CardContent>
        </Card>
    );
}

function ShipmentTimeline({
    progressId,
    currentStage,
    currentRank,
    progressPct,
    entered,
    selectedStage,
    onSelect,
    orderCreatedAt,
    shipment,
}: {
    progressId: string;
    currentStage: CustomerShipmentStage;
    currentRank: number;
    progressPct: number;
    entered: boolean;
    selectedStage: CustomerShipmentStage | null;
    onSelect: (stage: CustomerShipmentStage | null) => void;
    orderCreatedAt: string;
    shipment: BolesaCustomerShipment;
}) {
    const t = useTranslations('Account.tracking');
    const locale = useLocale();
    const isTerminalAlt =
        currentStage === 'cancelled' || currentStage === 'returned' || currentStage === 'exception';
    const isDelivered = shipment.isDelivered;

    return (
        <div>
            <h3 className="mb-4 text-sm font-semibold">{t('progress')}</h3>
            {isTerminalAlt && (
                <p className="mb-3 text-sm text-muted-foreground">
                    {t(`altNote.${currentStage}` as 'altNote.exception')}
                </p>
            )}
            {isDelivered && (
                <p className="mb-3 text-sm text-muted-foreground">{t('journeyComplete')}</p>
            )}

            <TooltipProvider delay={200}>
                <div className="relative -mx-1 hidden overflow-x-auto px-1 sm:block">
                    <div className="relative min-w-[28rem]">
                        <div
                            className="absolute top-4 start-6 end-6 h-0.5 rounded bg-muted"
                            aria-hidden
                        />
                        <div
                            id={progressId}
                            className={cn(
                                'absolute top-4 start-6 h-0.5 rounded bg-primary transition-[width] duration-700 ease-out',
                                'motion-reduce:transition-none',
                            )}
                            style={{
                                width: entered
                                    ? `calc((100% - 3rem) * ${progressPct / 100})`
                                    : '0px',
                            }}
                            aria-hidden
                        />
                        <ol className="relative z-10 flex justify-between">
                            {TIMELINE_STAGES.map(stage => {
                                const state = stageState(
                                    stage,
                                    currentStage,
                                    currentRank,
                                    isDelivered,
                                );
                                const selected = selectedStage === stage;
                                const stageEvent = eventForStage(shipment.trackingEvents, stage);
                                const carrierReported = Boolean(stageEvent) || stage === 'placed';
                                const dateLabel =
                                    stage === 'placed'
                                        ? formatEventDate(orderCreatedAt, locale)
                                        : stageEvent?.time
                                          ? formatEventDate(stageEvent.time, locale)
                                          : '';

                                return (
                                    <li
                                        key={stage}
                                        className="flex w-1/5 flex-col items-center px-1 text-center"
                                    >
                                        <Tooltip>
                                            <TooltipTrigger
                                                render={
                                                    <button
                                                        type="button"
                                                        className={cn(
                                                            'relative flex h-8 w-8 items-center justify-center rounded-full border-2 transition-[transform,box-shadow,background-color,border-color] duration-200',
                                                            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                                                            'hover:scale-105 motion-reduce:hover:scale-100',
                                                            state === 'complete' &&
                                                                'border-primary bg-primary text-primary-foreground',
                                                            state === 'current' &&
                                                                'border-primary bg-background text-primary shadow-[0_0_0_4px] shadow-primary/25',
                                                            state === 'upcoming' &&
                                                                'border-muted-foreground/25 bg-muted/60 text-muted-foreground',
                                                            selected &&
                                                                'ring-2 ring-ring ring-offset-2 ring-offset-background',
                                                            'motion-reduce:transition-none',
                                                        )}
                                                        aria-pressed={selected}
                                                        aria-current={
                                                            state === 'current' ? 'step' : undefined
                                                        }
                                                        aria-label={t(
                                                            `stages.${stage}` as 'stages.placed',
                                                        )}
                                                        onClick={() => onSelect(stage)}
                                                    >
                                                        {state === 'complete' ? (
                                                            stage === 'delivered' ? (
                                                                <CheckCircle2 className="h-4 w-4" />
                                                            ) : (
                                                                <Check className="h-3.5 w-3.5" />
                                                            )
                                                        ) : (
                                                            stageIcon(stage, 'h-3.5 w-3.5')
                                                        )}
                                                        {state === 'current' && !isDelivered && (
                                                            <span className="pointer-events-none absolute inset-0 animate-ping rounded-full bg-primary/25 motion-reduce:hidden" />
                                                        )}
                                                    </button>
                                                }
                                            />
                                            <TooltipContent className="max-w-xs text-start">
                                                <p className="font-medium">
                                                    {t(`stages.${stage}` as 'stages.placed')}
                                                </p>
                                                <p className="text-[10px] uppercase tracking-wide opacity-80">
                                                    {state === 'complete'
                                                        ? t('stageComplete')
                                                        : state === 'current'
                                                          ? t('stageCurrent')
                                                          : t('stageUpcoming')}
                                                    {!carrierReported && state !== 'upcoming'
                                                        ? ` · ${t('stageInferred')}`
                                                        : ''}
                                                </p>
                                                {dateLabel && (
                                                    <p className="mt-1 text-xs opacity-90">
                                                        {dateLabel}
                                                    </p>
                                                )}
                                                {stageEvent?.location && (
                                                    <p className="mt-0.5 text-xs opacity-90">
                                                        {t('lastLocation')}: {stageEvent.location}
                                                    </p>
                                                )}
                                                {stageEvent?.description && (
                                                    <p className="mt-1 text-xs opacity-90">
                                                        {stageEvent.description}
                                                    </p>
                                                )}
                                            </TooltipContent>
                                        </Tooltip>
                                        <button
                                            type="button"
                                            className={cn(
                                                'mt-2 text-xs font-medium transition-colors',
                                                state === 'complete' && 'text-foreground',
                                                state === 'current' && 'text-primary',
                                                state === 'upcoming' && 'text-muted-foreground',
                                                selected && 'underline underline-offset-2',
                                            )}
                                            onClick={() => onSelect(stage)}
                                        >
                                            {t(`stages.${stage}` as 'stages.placed')}
                                        </button>
                                        {dateLabel ? (
                                            <p className="mt-0.5 max-w-[6.5rem] text-[10px] leading-tight text-muted-foreground">
                                                {dateLabel}
                                            </p>
                                        ) : state !== 'upcoming' && !carrierReported ? (
                                            <p className="mt-0.5 text-[10px] text-muted-foreground/80">
                                                {t('stageInferred')}
                                            </p>
                                        ) : null}
                                    </li>
                                );
                            })}
                        </ol>
                    </div>
                </div>
            </TooltipProvider>

            <ol className="space-y-0 sm:hidden">
                {TIMELINE_STAGES.map((stage, i) => {
                    const state = stageState(stage, currentStage, currentRank, isDelivered);
                    const selected = selectedStage === stage;
                    const stageEvent = eventForStage(shipment.trackingEvents, stage);
                    const carrierReported = Boolean(stageEvent) || stage === 'placed';
                    return (
                        <li key={stage} className="flex gap-3">
                            <div className="flex flex-col items-center">
                                <button
                                    type="button"
                                    className={cn(
                                        'relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2',
                                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                        state === 'complete' &&
                                            'border-primary bg-primary text-primary-foreground',
                                        state === 'current' &&
                                            'border-primary bg-background text-primary shadow-[0_0_0_3px] shadow-primary/20',
                                        state === 'upcoming' &&
                                            'border-muted-foreground/30 text-muted-foreground',
                                        selected && 'ring-2 ring-ring',
                                    )}
                                    onClick={() => onSelect(stage)}
                                    aria-pressed={selected}
                                    aria-current={state === 'current' ? 'step' : undefined}
                                >
                                    {state === 'complete' ? (
                                        stage === 'delivered' ? (
                                            <CheckCircle2 className="h-3.5 w-3.5" />
                                        ) : (
                                            <Check className="h-3 w-3" />
                                        )
                                    ) : (
                                        stageIcon(stage, 'h-3 w-3')
                                    )}
                                    {state === 'current' && !isDelivered && (
                                        <span className="pointer-events-none absolute inset-0 animate-ping rounded-full bg-primary/25 motion-reduce:hidden" />
                                    )}
                                </button>
                                {i < TIMELINE_STAGES.length - 1 && (
                                    <div
                                        className={cn(
                                            'my-1 w-0.5 min-h-5 flex-1',
                                            state === 'complete' || STAGE_RANK[stage] < currentRank
                                                ? 'bg-primary'
                                                : 'bg-muted',
                                        )}
                                    />
                                )}
                            </div>
                            <button
                                type="button"
                                className="pb-4 text-start"
                                onClick={() => onSelect(stage)}
                            >
                                <p
                                    className={cn(
                                        'text-sm font-medium',
                                        state === 'current' && 'text-primary',
                                        state === 'upcoming' && 'text-muted-foreground',
                                    )}
                                >
                                    {t(`stages.${stage}` as 'stages.placed')}
                                </p>
                                <p className="text-[11px] text-muted-foreground">
                                    {state === 'complete'
                                        ? t('stageComplete')
                                        : state === 'current'
                                          ? t('stageCurrent')
                                          : t('stageUpcoming')}
                                    {!carrierReported && state !== 'upcoming'
                                        ? ` · ${t('stageInferred')}`
                                        : ''}
                                </p>
                            </button>
                        </li>
                    );
                })}
            </ol>
        </div>
    );
}

function TrackingHistory({
    events,
    allCount,
    hasMore,
    expanded,
    onToggle,
    selectedStage,
    lastStatusAt,
    showLatestHighlight,
}: {
    events: BolesaCustomerTrackingEvent[];
    allCount: number;
    hasMore: boolean;
    expanded: boolean;
    onToggle: () => void;
    selectedStage: CustomerShipmentStage | null;
    lastStatusAt: string | null;
    showLatestHighlight: boolean;
}) {
    const t = useTranslations('Account.tracking');
    const locale = useLocale();
    const [openId, setOpenId] = useState<string | null>(null);

    return (
        <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">{t('history')}</h3>
                {lastStatusAt && (
                    <p className="text-xs text-muted-foreground">
                        {t('syncedAt', {date: formatEventDateTime(lastStatusAt, locale)})}
                    </p>
                )}
            </div>

            {selectedStage && (
                <p className="mb-3 text-xs text-muted-foreground">
                    {t('filteredByStage', {
                        stage: t(`stages.${selectedStage}` as 'stages.placed'),
                    })}
                </p>
            )}

            {events.length === 0 ? (
                <div className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                    {t('historyEmpty')}
                </div>
            ) : (
                <ol className="relative ms-3 border-s border-border/80">
                    {events.map((event, idx) => {
                        const id = `${event.time}-${event.title}-${idx}`;
                        const isLatest = showLatestHighlight && idx === 0 && !selectedStage;
                        const isMatch = selectedStage
                            ? event.stage === selectedStage
                            : isLatest;
                        const canExpand =
                            Boolean(event.description) &&
                            event.description !== event.title;
                        const isOpen = openId === id;

                        return (
                            <li key={id} className="relative ms-5 pb-4 last:pb-0">
                                <span
                                    className={cn(
                                        'absolute -start-[1.6rem] top-1 flex h-6 w-6 items-center justify-center rounded-full border bg-background',
                                        isLatest
                                            ? 'border-primary bg-primary text-primary-foreground'
                                            : isMatch
                                              ? 'border-primary text-primary'
                                              : 'border-border text-muted-foreground',
                                    )}
                                >
                                    {eventIcon(event)}
                                </span>
                                <div
                                    className={cn(
                                        'rounded-lg px-3 py-2 transition-colors',
                                        isLatest && 'bg-primary/5 ring-1 ring-primary/15',
                                        isMatch && !isLatest && 'bg-muted/40',
                                    )}
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            {isLatest && (
                                                <p className="mb-0.5 text-[10px] font-semibold tracking-wide text-primary uppercase">
                                                    {t('latestEvent')}
                                                </p>
                                            )}
                                            <p className="text-sm font-medium leading-snug">
                                                {event.title}
                                            </p>
                                            {canExpand && isLatest && !isOpen && (
                                                <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                                                    {event.description}
                                                </p>
                                            )}
                                            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                                                {event.time && (
                                                    <time dateTime={event.time}>
                                                        {formatEventDateTime(event.time, locale)}
                                                    </time>
                                                )}
                                                {event.location && (
                                                    <span className="inline-flex items-center gap-1">
                                                        <MapPin className="h-3 w-3" aria-hidden />
                                                        {event.location}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                        {canExpand && (
                                            <button
                                                type="button"
                                                className="inline-flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                                aria-expanded={isOpen}
                                                onClick={() => setOpenId(isOpen ? null : id)}
                                            >
                                                {isOpen ? t('hideDetails') : t('showDetails')}
                                                <ChevronDown
                                                    className={cn(
                                                        'h-3.5 w-3.5 transition-transform motion-reduce:transition-none',
                                                        isOpen && 'rotate-180',
                                                    )}
                                                />
                                            </button>
                                        )}
                                    </div>
                                    {canExpand && isOpen && (
                                        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                                            {event.description}
                                        </p>
                                    )}
                                </div>
                            </li>
                        );
                    })}
                </ol>
            )}

            {hasMore && (
                <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={onToggle}>
                    {expanded
                        ? t('showLess')
                        : t('showMore', {count: allCount - HISTORY_PREVIEW})}
                </Button>
            )}
        </div>
    );
}
