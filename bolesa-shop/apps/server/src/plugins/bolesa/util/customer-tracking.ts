/**
 * Customer-facing shipment stage + labels for the Shop API.
 * Maps Partner / Bolesa status codes without exposing internal sync fields.
 */

export type CustomerShipmentStage =
    | 'placed'
    | 'created'
    | 'in_transit'
    | 'out_for_delivery'
    | 'delivered'
    | 'returned'
    | 'cancelled'
    | 'exception';

/** Horizontal timeline stages shown to customers (excludes exception/returned/cancelled). */
export const CUSTOMER_TIMELINE_STAGES: CustomerShipmentStage[] = [
    'placed',
    'created',
    'in_transit',
    'out_for_delivery',
    'delivered',
];

const STAGE_RANK: Record<CustomerShipmentStage, number> = {
    placed: 0,
    created: 1,
    in_transit: 2,
    out_for_delivery: 3,
    delivered: 4,
    exception: 2,
    returned: 4,
    cancelled: 4,
};

const STATUS_LABEL: Record<string, string> = {
    'NO STATUS': 'Preparing your shipment',
    'READY FOR SHIPMENT': 'Ready for shipment',
    'PICKED UP': 'Picked up by carrier',
    'IN TRANSIT': 'In transit',
    'OUT FOR DELIVERY': 'Out for delivery',
    'TRIAL FAILURE': 'Delivery attempt unsuccessful',
    'DELIVERY FAILURE': 'Delivery attempt unsuccessful',
    ABNORMAL: 'Delivery issue',
    'LOST DAMAGED': 'Delivery issue',
    COMPENSATED: 'Resolved by carrier',
    'OTHER STATUS': 'Shipment update',
    DELIVERED: 'Delivered',
    RETURNING: 'Returning to sender',
    'RETURN PROCESS STARTED': 'Return in progress',
    RETURNED: 'Returned',
    CANCELED: 'Cancelled',
};

export function customerStatusLabel(statusCode: string | null | undefined): string {
    if (!statusCode) {
        return 'Preparing your shipment';
    }
    const key = statusCode.toUpperCase().trim();
    return STATUS_LABEL[key] ?? titleCase(statusCode);
}

export function mapStatusToCustomerStage(input: {
    statusCode: string | null | undefined;
    syncStatus: string | null | undefined;
    trackingNumber: string | null | undefined;
    isDelivered: boolean;
}): CustomerShipmentStage {
    if (input.isDelivered) {
        return 'delivered';
    }
    const s = (input.statusCode ?? '').toUpperCase().trim();
    if (s === 'DELIVERED') {
        return 'delivered';
    }
    if (s === 'CANCELED') {
        return 'cancelled';
    }
    if (s === 'RETURNED' || s === 'RETURNING' || s === 'RETURN PROCESS STARTED') {
        return 'returned';
    }
    if (
        s === 'TRIAL FAILURE' ||
        s === 'DELIVERY FAILURE' ||
        s === 'ABNORMAL' ||
        s === 'LOST DAMAGED' ||
        s === 'COMPENSATED'
    ) {
        return 'exception';
    }
    if (s === 'OUT FOR DELIVERY') {
        return 'out_for_delivery';
    }
    if (s === 'IN TRANSIT' || s === 'PICKED UP') {
        return 'in_transit';
    }
    if (s === 'READY FOR SHIPMENT' || s === 'OTHER STATUS') {
        return 'created';
    }
    const sync = (input.syncStatus ?? '').toLowerCase();
    if (input.trackingNumber && (sync === 'created' || sync === 'cancel_requested')) {
        return 'created';
    }
    if (sync === 'requested' || sync === 'awaiting_bolesa' || sync === 'failed' || sync === 'retry_exhausted') {
        return 'placed';
    }
    if (input.trackingNumber) {
        return 'created';
    }
    return 'placed';
}

export function stageRank(stage: CustomerShipmentStage): number {
    return STAGE_RANK[stage] ?? 0;
}

/**
 * Prefer readable carrier/Bolesa labels over numeric placeholder codes.
 * Carrier jargon like "Collected:" for a successful delivery is rewritten to "Delivered"
 * so the latest-update panel stays consistent with shipment status.
 */
export function customerEventTitle(event: {
    statusCode?: string | null;
    carrierStatus?: string | null;
    description?: string | null;
}): string {
    const stage = mapEventToStage(event);
    if (stage === 'delivered') {
        return 'Delivered';
    }
    if (stage === 'out_for_delivery') {
        return 'Out for delivery';
    }

    const code = event.statusCode?.trim();
    if (code && !/^\d+$/.test(code)) {
        return customerStatusLabel(code);
    }
    const carrier = event.carrierStatus?.trim();
    if (carrier && !/^\d+$/.test(carrier)) {
        return carrier;
    }
    const description = event.description?.trim();
    if (description) {
        const colon = description.indexOf(':');
        if (colon > 0 && colon < 48) {
            return description.slice(0, colon).trim();
        }
        return description;
    }
    if (code) {
        return customerStatusLabel(code);
    }
    return 'Shipment update';
}

export function mapEventToStage(event: {
    statusCode?: string | null;
    carrierStatus?: string | null;
    description?: string | null;
}): CustomerShipmentStage {
    const statusCode = event.statusCode?.trim();
    if (statusCode && !/^\d+$/.test(statusCode)) {
        return mapStatusToCustomerStage({
            statusCode,
            syncStatus: null,
            trackingNumber: 'x',
            isDelivered: statusCode.toUpperCase() === 'DELIVERED',
        });
    }

    const carrier = (event.carrierStatus ?? '').trim();
    // Common numeric carrier progress codes observed on Partner tracking payloads.
    if (carrier === '5') {
        return 'delivered';
    }
    if (carrier === '4') {
        return 'out_for_delivery';
    }
    if (carrier === '1' || carrier === '2' || carrier === '3') {
        return 'in_transit';
    }

    const description = (event.description ?? '').toLowerCase();
    if (
        description.includes('successfully delivered') ||
        description.startsWith('collected:') ||
        description.includes('has been successfully delivered')
    ) {
        return 'delivered';
    }
    if (description.startsWith('delivering:') || description.includes('out for delivery')) {
        return 'out_for_delivery';
    }
    if (
        description.startsWith('picked up') ||
        description.includes('departure') ||
        description.includes('arrival') ||
        description.includes('in transit')
    ) {
        return 'in_transit';
    }
    return 'created';
}

export function humanizeCarrierSlug(slug: string | null | undefined): string | null {
    if (!slug) {
        return null;
    }
    const parts = slug.split(/[_-]/).filter(Boolean);
    if (!parts.length) {
        return slug;
    }
    return parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
}

/**
 * Some carriers embed a site name in the description (e.g. 【DC-Cairo】)
 * when the dedicated location field is empty. Prefer the explicit field.
 */
export function resolveEventLocation(
    location: string | null | undefined,
    description: string | null | undefined,
): string | null {
    const explicit = location?.trim();
    if (explicit) {
        return explicit;
    }
    const desc = description ?? '';
    const inOrAt = desc.match(/\b(?:in|at)\s*【([^】]+)】/i);
    if (inOrAt?.[1]?.trim() && isUsefulLocation(inOrAt[1])) {
        return inOrAt[1].trim();
    }
    const brackets = [...desc.matchAll(/【([^】]+)】/g)]
        .map(m => m[1]?.trim())
        .filter((v): v is string => Boolean(v) && isUsefulLocation(v));
    if (brackets.length) {
        return brackets[brackets.length - 1];
    }
    return null;
}

function isUsefulLocation(value: string): boolean {
    const v = value.trim();
    if (!v || v.length > 64) {
        return false;
    }
    // Masked courier ids like OS****** are not locations.
    if (/^OS\*+/i.test(v) || /^\*+$/.test(v) || /^\d+$/.test(v)) {
        return false;
    }
    return /[A-Za-z\u0600-\u06FF]/.test(v);
}

function titleCase(value: string): string {
    return value
        .toLowerCase()
        .split(/[\s_]+/)
        .filter(Boolean)
        .map(w => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
}
