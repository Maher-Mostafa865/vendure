import {Badge} from '@/components/ui/badge';
import {
    ShoppingCart,
    CreditCard,
    Clock,
    CheckCircle,
    Truck,
    PackageCheck,
    Package,
    XCircle,
    type LucideIcon,
} from 'lucide-react';
import {useTranslations} from 'next-intl';

const STATUS_CONFIG: Record<string, { color: string; icon: LucideIcon }> = {
    AddingItems: {color: 'bg-muted text-muted-foreground', icon: ShoppingCart},
    ArrangingPayment: {color: 'bg-warning/15 text-warning', icon: CreditCard},
    PaymentAuthorized: {color: 'bg-accent text-accent-foreground', icon: Clock},
    PaymentSettled: {color: 'bg-success/15 text-success', icon: CheckCircle},
    PartiallyShipped: {color: 'bg-primary/10 text-primary', icon: Package},
    Shipped: {color: 'bg-primary/15 text-primary', icon: Truck},
    PartiallyDelivered: {color: 'bg-primary/20 text-primary', icon: PackageCheck},
    Delivered: {color: 'bg-success/15 text-success', icon: PackageCheck},
    Cancelled: {color: 'bg-destructive/10 text-destructive', icon: XCircle},
};

interface OrderStatusBadgeProps {
    state: string;
}

export function OrderStatusBadge({state}: OrderStatusBadgeProps) {
    const t = useTranslations('OrderStatus');
    const config = STATUS_CONFIG[state] || {color: 'bg-muted text-muted-foreground', icon: Clock};
    const Icon = config.icon;
    const label = state in STATUS_CONFIG ? t(state as 'AddingItems' | 'ArrangingPayment' | 'PaymentAuthorized' | 'PaymentSettled' | 'PartiallyShipped' | 'Shipped' | 'PartiallyDelivered' | 'Delivered' | 'Cancelled') : state;

    return (
        <Badge className={config.color} variant="secondary">
            <Icon className="h-3 w-3 mr-1"/>
            {label}
        </Badge>
    );
}
