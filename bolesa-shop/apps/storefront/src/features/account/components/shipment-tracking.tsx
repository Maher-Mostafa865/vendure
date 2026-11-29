'use client';

import {useEffect, useId, useMemo, useState} from 'react';
import {
    Check,
    CheckCircle2,
    Circle,
    Copy,
    MapPin,
    Package,
    PackageCheck,
    Truck,
    AlertTriangle,
} from 'lucide-react';
import {useLocale, useTranslations} from 'next-intl';
import {Badge} from '@/components/ui/badge';
import {Button} from '@/components/ui/button';
import {Card, CardContent, CardHeader, CardTitle} from '@/components/ui/card';
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import {cn} from '@/lib/utils';
import {formatDate} from '@/platform/i18n/format';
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

function formatEventTime(value: string | null | undefined, locale: string): string {
    if (!value) {
        return '';
    }
    const ms = Date.parse(value);
    if (!Number.isFinite(ms)) {
        return value;
    }
    return formatDate(new Date(ms).toISOString(), 'long', locale);
}

function stageIcon(stage: CustomerShipmentStage, className?: string) {
    const cls = cn('h-4 w-4', className);
    switch (stage) {
        case 'placed':
            return <Package className={cls} />;
        case 'created':
            return <PackageCheck className={cls} />;
        case 'in_transit':
            return <Truck className={cls} />;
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
    const progressId = useId();

    const currentRank = STAGE_RANK[shipment.stage] ?? 0;
    const progressPct = Math.min(100, Math.max(0, (currentRank / (TIMELINE_STAGES.length - 1)) * 100));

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
    const highlightedEvents = useMemo(() => {
        if (!selectedStage) {
            return events;
        }
        const matching = events.filter(e => e.stage === selectedStage);
        return matching.length ? matching : events;
    }, [events, selectedStage]);

    const [historyExpanded, setHistoryExpanded] = useState(false);
    const visibleEvents = historyExpanded ? highlightedEvents : highlightedEvents.slice(0, 4);
    const hasMore = highlightedEvents.length > 4;

    const lastLocation = events.find(e => e.location?.trim())?.location ?? null;
    const lastUpdate = shipment.lastStatusAt || events[0]?.time || null;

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
        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
        : shipment.stage === 'exception' || shipment.stage === 'cancelled'
          ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
          : 'bg-sky-500/15 text-sky-800 dark:text-sky-200';

    return (
        <Card
            className={cn(
                'overflow-hidden transition-all duration-500',
                entered ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0',
                'motion-reduce:translate-y-0 motion-reduce:opacity-100 motion-reduce:transition-none',
            )}
        >
            <CardHeader className="space-y-3 pb-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <CardTitle className="text-lg">
                            {total > 1
                                ? t('shipmentN', {n: index + 1})
                                : t('shipmentTracking')}
                        </CardTitle>
                        <p className="mt-1 text-sm text-muted-foreground">
                            {t('orderRef', {code: orderCode})}
                        </p>
                    </div>
                    <Badge className={cn('text-xs font-medium', statusTone)} variant="secondary">
                        {t(`stages.${shipment.stage}` as 'stages.delivered')}
                    </Badge>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <Meta
                        label={t('status')}
                        value={t(`stages.${shipment.stage}` as 'stages.delivered')}
                        hint={shipment.statusLabel}
                    />
                    <Meta
                        label={t('carrier')}
                        value={shipment.carrierName || t('carrierUnknown')}
                    />
                    <Meta
                        label={t('trackingNumber')}
                        value={shipment.trackingNumber || t('trackingPending')}
                        mono={Boolean(shipment.trackingNumber)}
                    />
                    <Meta
                        label={shipment.isDelivered ? t('deliveredOn') : t('lastUpdate')}
                        value={
                            lastUpdate
                                ? formatEventTime(lastUpdate, locale)
                                : formatEventTime(orderCreatedAt, locale)
                        }
                    />
                </div>

                {lastLocation && (
                    <p className="flex items-start gap-2 text-sm text-muted-foreground">
                        <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>
                            <span className="font-medium text-foreground">{t('lastLocation')}: </span>
                            {lastLocation}
                        </span>
                    </p>
                )}

                <div className="flex flex-wrap gap-2">
                    {shipment.trackingNumber && (
                        <Button type="button" size="sm" variant="outline" onClick={copyTracking}>
                            {copied ? (
                                <>
                                    <Check className="mr-1.5 h-3.5 w-3.5" />
                                    {t('copied')}
                                </>
                            ) : (
                                <>
                                    <Copy className="mr-1.5 h-3.5 w-3.5" />
                                    {t('copyTracking')}
                                </>
                            )}
                        </Button>
                    )}
                </div>
            </CardHeader>

            <CardContent className="space-y-6">
                <ShipmentTimeline
                    progressId={progressId}
                    currentStage={shipment.stage}
                    currentRank={currentRank}
                    progressPct={progressPct}
                    entered={entered}
                    selectedStage={selectedStage}
                    onSelect={setSelectedStage}
                    orderCreatedAt={orderCreatedAt}
                    shipment={shipment}
                />

                {shipment.items.length > 0 && (
                    <div>
                        <h3 className="mb-2 text-sm font-semibold">{t('inThisShipment')}</h3>
                        <ul className="space-y-1 text-sm text-muted-foreground">
                            {shipment.items.map(item => (
                                <li key={`${shipment.id}-${item.orderLineId}`}>
                                    {item.name}
                                    <span className="text-foreground/70"> × {item.quantity}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}

                <TrackingHistory
                    events={visibleEvents}
                    allCount={highlightedEvents.length}
                    hasMore={hasMore}
                    expanded={historyExpanded}
                    onToggle={() => setHistoryExpanded(v => !v)}
                    selectedStage={selectedStage}
                    lastStatusAt={shipment.lastStatusAt}
                />
            </CardContent>
        </Card>
    );
}

function Meta({
    label,
    value,
    hint,
    mono,
}: {
    label: string;
    value: string;
    hint?: string;
    mono?: boolean;
}) {
    return (
        <div className="rounded-lg bg-muted/40 px-3 py-2">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className={cn('mt-0.5 text-sm font-medium', mono && 'font-mono text-xs sm:text-sm')}>
                {value}
            </p>
            {hint && hint !== value && (
                <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
            )}
        </div>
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

    return (
        <div>
            <h3 className="mb-4 text-sm font-semibold">{t('progress')}</h3>
            {isTerminalAlt && (
                <p className="mb-3 text-sm text-muted-foreground">
                    {t(`altNote.${currentStage}` as 'altNote.exception')}
                </p>
            )}

            {/* Desktop / tablet horizontal */}
            <TooltipProvider delay={200}>
                <div className="relative hidden sm:block">
                    <div className="absolute top-4 right-4 left-4 h-0.5 rounded bg-muted" aria-hidden />
                    <div
                        id={progressId}
                        className={cn(
                            'absolute top-4 left-4 h-0.5 rounded bg-primary transition-[width] duration-700 ease-out',
                            'motion-reduce:transition-none',
                        )}
                        style={{width: `calc(${entered ? progressPct : 0}% - 0px)`, maxWidth: 'calc(100% - 2rem)'}}
                        aria-hidden
                    />
                    <ol className="relative z-10 flex justify-between gap-1">
                        {TIMELINE_STAGES.map(stage => {
                            const rank = STAGE_RANK[stage];
                            const complete = rank < currentRank || (rank === currentRank && shipment.isDelivered && stage === 'delivered');
                            const current = stage === currentStage || (currentStage === 'exception' && stage === 'in_transit' && rank === currentRank);
                            const upcoming = rank > currentRank;
                            const selected = selectedStage === stage;
                            const stageEvent = shipment.trackingEvents.find(e => e.stage === stage);
                            const dateLabel =
                                stage === 'placed'
                                    ? formatEventTime(orderCreatedAt, locale)
                                    : stageEvent?.time
                                      ? formatEventTime(stageEvent.time, locale)
                                      : current && shipment.lastStatusAt
                                        ? formatEventTime(shipment.lastStatusAt, locale)
                                        : '';

                            return (
                                <li key={stage} className="flex w-1/5 flex-col items-center text-center">
                                    <Tooltip>
                                        <TooltipTrigger
                                            render={
                                                <button
                                                    type="button"
                                                    className={cn(
                                                        'relative flex h-8 w-8 items-center justify-center rounded-full border-2 transition-transform',
                                                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                                        complete && 'border-primary bg-primary text-primary-foreground',
                                                        current &&
                                                            !complete &&
                                                            'border-primary bg-background text-primary shadow-[0_0_0_4px] shadow-primary/20',
                                                        upcoming && 'border-muted-foreground/30 bg-muted text-muted-foreground',
                                                        selected && 'scale-110',
                                                        'motion-reduce:transition-none',
                                                    )}
                                                    aria-pressed={selected}
                                                    aria-label={t(`stages.${stage}` as 'stages.placed')}
                                                    onClick={() =>
                                                        onSelect(selectedStage === stage ? null : stage)
                                                    }
                                                >
                                                    {complete ? (
                                                        <Check className="h-3.5 w-3.5" />
                                                    ) : (
                                                        stageIcon(stage, 'h-3.5 w-3.5')
                                                    )}
                                                    {current && !complete && (
                                                        <span className="pointer-events-none absolute inset-0 animate-ping rounded-full bg-primary/30 motion-reduce:hidden" />
                                                    )}
                                                </button>
                                            }
                                        />
                                        <TooltipContent className="max-w-xs text-left">
                                            <p className="font-medium">
                                                {t(`stages.${stage}` as 'stages.placed')}
                                            </p>
                                            {dateLabel && (
                                                <p className="text-xs opacity-90">{dateLabel}</p>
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
                                            'mt-2 text-xs font-medium',
                                            (complete || current) && 'text-foreground',
                                            upcoming && 'text-muted-foreground',
                                            selected && 'underline',
                                        )}
                                        onClick={() =>
                                            onSelect(selectedStage === stage ? null : stage)
                                        }
                                    >
                                        {t(`stages.${stage}` as 'stages.placed')}
                                    </button>
                                    {dateLabel && (
                                        <p className="mt-0.5 max-w-[7rem] text-[10px] leading-tight text-muted-foreground">
                                            {dateLabel}
                                        </p>
                                    )}
                                </li>
                            );
                        })}
                    </ol>
                </div>
            </TooltipProvider>

            {/* Mobile vertical */}
            <ol className="space-y-0 sm:hidden">
                {TIMELINE_STAGES.map((stage, i) => {
                    const rank = STAGE_RANK[stage];
                    const complete = rank < currentRank || (shipment.isDelivered && stage === 'delivered');
                    const current = stage === currentStage;
                    const selected = selectedStage === stage;
                    return (
                        <li key={stage} className="flex gap-3">
                            <div className="flex flex-col items-center">
                                <button
                                    type="button"
                                    className={cn(
                                        'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2',
                                        complete && 'border-primary bg-primary text-primary-foreground',
                                        current && !complete && 'border-primary text-primary',
                                        !complete && !current && 'border-muted-foreground/30 text-muted-foreground',
                                        selected && 'ring-2 ring-ring',
                                    )}
                                    onClick={() => onSelect(selectedStage === stage ? null : stage)}
                                    aria-pressed={selected}
                                >
                                    {complete ? (
                                        <Check className="h-3 w-3" />
                                    ) : (
                                        stageIcon(stage, 'h-3 w-3')
                                    )}
                                </button>
                                {i < TIMELINE_STAGES.length - 1 && (
                                    <div
                                        className={cn(
                                            'my-1 w-0.5 flex-1 min-h-6',
                                            rank < currentRank ? 'bg-primary' : 'bg-muted',
                                        )}
                                    />
                                )}
                            </div>
                            <button
                                type="button"
                                className="pb-4 text-left"
                                onClick={() => onSelect(selectedStage === stage ? null : stage)}
                            >
                                <p
                                    className={cn(
                                        'text-sm font-medium',
                                        !complete && !current && 'text-muted-foreground',
                                    )}
                                >
                                    {t(`stages.${stage}` as 'stages.placed')}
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
}: {
    events: BolesaCustomerTrackingEvent[];
    allCount: number;
    hasMore: boolean;
    expanded: boolean;
    onToggle: () => void;
    selectedStage: CustomerShipmentStage | null;
    lastStatusAt: string | null;
}) {
    const t = useTranslations('Account.tracking');
    const locale = useLocale();

    return (
        <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">{t('history')}</h3>
                {lastStatusAt && (
                    <p className="text-xs text-muted-foreground">
                        {t('syncedAt', {date: formatEventTime(lastStatusAt, locale)})}
                    </p>
                )}
            </div>

            {events.length === 0 ? (
                <div className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                    {t('historyEmpty')}
                </div>
            ) : (
                <ol className="relative space-y-0 border-s border-border ms-3">
                    {events.map((event, idx) => {
                        const isLatest = idx === 0 && !selectedStage;
                        const isMatch = selectedStage ? event.stage === selectedStage : isLatest;
                        return (
                            <li
                                key={`${event.time}-${event.title}-${idx}`}
                                className={cn(
                                    'relative ms-6 pb-5 last:pb-0',
                                    isMatch && 'rounded-md bg-muted/50 -ms-1 ps-7 pe-3 pt-2',
                                )}
                            >
                                <span
                                    className={cn(
                                        'absolute -start-[1.55rem] top-2 flex h-5 w-5 items-center justify-center rounded-full border bg-background',
                                        isMatch
                                            ? 'border-primary text-primary'
                                            : 'border-muted-foreground/40 text-muted-foreground',
                                    )}
                                >
                                    {stageIcon(event.stage, 'h-3 w-3')}
                                </span>
                                <p className="text-sm font-medium">{event.title}</p>
                                {event.description && event.description !== event.title && (
                                    <p className="mt-0.5 text-sm text-muted-foreground">
                                        {event.description}
                                    </p>
                                )}
                                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                                    {event.time && <span>{formatEventTime(event.time, locale)}</span>}
                                    {event.location && (
                                        <span className="inline-flex items-center gap-1">
                                            <MapPin className="h-3 w-3" />
                                            {event.location}
                                        </span>
                                    )}
                                </div>
                            </li>
                        );
                    })}
                </ol>
            )}

            {hasMore && (
                <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={onToggle}>
                    {expanded ? t('showLess') : t('showMore', {count: allCount - 4})}
                </Button>
            )}
        </div>
    );
}
