'use client';

import {use} from 'react';
import {ChevronLeft} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Card, CardContent, CardHeader, CardTitle} from '@/components/ui/card';
import {Separator} from '@/components/ui/separator';
import {Badge} from '@/components/ui/badge';
import Image from 'next/image';
import {Link} from '@/platform/i18n/navigation';
import {Price} from '@/features/pricing/price';
import {OrderStatusBadge} from '@/features/orders/order-status-badge';
import {formatDate} from '@/platform/i18n/format';
import {useLocale, useTranslations} from 'next-intl';
import type {ResultOf} from '@/platform/vendure/graphql';
import type {GetOrderDetailQuery} from '@/features/account/graphql';
import {VariantChoice} from '@/features/products/variant-choice';
import {isBolesaShippingCode} from '@/features/checkout/routes/bolesa-choices';
import type {BolesaCustomerShipment} from '@/features/account/bolesa-shipments-types';
import {ShipmentTracking} from '@/features/account/components/shipment-tracking';

type OrderByCode = NonNullable<ResultOf<typeof GetOrderDetailQuery>['orderByCode']>;
type OrderLineItem = OrderByCode['lines'][number];
type OrderDiscount = OrderByCode['discounts'][number];
type OrderPayment = NonNullable<OrderByCode['payments']>[number];
type OrderShippingLine = NonNullable<OrderByCode['shippingLines']>[number];

interface OrderDetailProps {
    orderPromise: Promise<{ data: ResultOf<typeof GetOrderDetailQuery>; token?: string }>;
    shipmentsPromise: Promise<BolesaCustomerShipment[]>;
}

export function OrderDetail({orderPromise, shipmentsPromise}: OrderDetailProps) {
    const {data} = use(orderPromise);
    const shipments = use(shipmentsPromise);
    const locale = useLocale();
    const t = useTranslations('Account');
    const checkout = useTranslations('Checkout');
    const order = data.orderByCode;

    if (!order) {
        return (
            <div className="py-12 text-center">
                <h1 className="text-2xl font-bold">{t('orderNotFoundTitle')}</h1>
                <p className="mt-2 text-muted-foreground">{t('orderNotFoundDescription')}</p>
                <Button render={<Link href="/account/orders" />} nativeButton={false} className="mt-6">
                    {t('backToOrders')}
                </Button>
            </div>
        );
    }

    return (
        <div className="mx-auto w-full max-w-5xl space-y-6">
            <div>
                <Button
                    render={<Link href="/account/orders" />}
                    nativeButton={false}
                    variant="ghost"
                    size="sm"
                    className="mb-3 -ms-2"
                >
                    <ChevronLeft className="me-1 h-4 w-4" />
                    {t('backToOrders')}
                </Button>
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                            {t('order', {code: order.code})}
                        </h1>
                        <p className="mt-1 text-sm text-muted-foreground">
                            {t('placedOn', {date: formatDate(order.createdAt, 'long', locale)})}
                        </p>
                    </div>
                    <OrderStatusBadge state={order.state} />
                </div>
            </div>

            <ShipmentTracking
                shipments={shipments}
                orderCode={order.code}
                orderCreatedAt={order.createdAt}
            />

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-5 lg:gap-5">
                <div className="space-y-4 lg:col-span-3">
                    <Card className="shadow-sm">
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base">{t('orderItems')}</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="space-y-4">
                                {order.lines.map((line: OrderLineItem) => (
                                    <div key={line.id} className="flex gap-3 sm:gap-4">
                                        <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-md bg-muted sm:h-20 sm:w-20">
                                            {line.productVariant.product.featuredAsset && (
                                                <Image
                                                    src={line.productVariant.product.featuredAsset.preview}
                                                    alt={line.productVariant.name}
                                                    fill
                                                    className="object-cover"
                                                />
                                            )}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <Link
                                                href={`/product/${line.productVariant.product.slug}`}
                                                className="font-medium hover:underline"
                                            >
                                                {line.productVariant.product.name}
                                            </Link>
                                            <VariantChoice
                                                name={line.productVariant.name}
                                                productName={line.productVariant.product.name}
                                                options={line.productVariant.options}
                                            />
                                            <p className="text-sm text-muted-foreground">
                                                {t('skuLabel', {sku: line.productVariant.sku})}
                                            </p>
                                        </div>
                                        <div className="shrink-0 text-end">
                                            <p className="font-medium">
                                                <Price
                                                    value={line.linePriceWithTax}
                                                    currencyCode={order.currencyCode}
                                                />
                                            </p>
                                            <p className="text-sm text-muted-foreground">
                                                {t('qty', {quantity: line.quantity})} ×{' '}
                                                <Price
                                                    value={line.unitPriceWithTax}
                                                    currencyCode={order.currencyCode}
                                                />
                                            </p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="shadow-sm">
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base">{t('orderSummary')}</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="space-y-2">
                                <div className="flex justify-between text-sm">
                                    <span className="text-muted-foreground">{t('subtotal')}</span>
                                    <span>
                                        <Price
                                            value={order.subTotalWithTax}
                                            currencyCode={order.currencyCode}
                                        />
                                    </span>
                                </div>
                                <div className="flex justify-between text-sm">
                                    <span className="text-muted-foreground">{t('shipping')}</span>
                                    <span>
                                        <Price
                                            value={order.shippingWithTax}
                                            currencyCode={order.currencyCode}
                                        />
                                    </span>
                                </div>
                                {order.discounts?.length > 0 &&
                                    order.discounts.map((discount: OrderDiscount, idx: number) => (
                                        <div key={idx} className="flex justify-between text-sm">
                                            <span className="text-muted-foreground">
                                                {discount.description}
                                            </span>
                                            <span className="text-green-600 dark:text-green-400">
                                                -
                                                <Price
                                                    value={discount.amountWithTax}
                                                    currencyCode={order.currencyCode}
                                                />
                                            </span>
                                        </div>
                                    ))}
                                <Separator className="my-2" />
                                <div className="flex justify-between text-base font-semibold">
                                    <span>{t('total')}</span>
                                    <span>
                                        <Price
                                            value={order.totalWithTax}
                                            currencyCode={order.currencyCode}
                                        />
                                    </span>
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                </div>

                <div className="space-y-4 lg:col-span-2">
                    <Card className="shadow-sm">
                        <CardHeader className="pb-2">
                            <CardTitle className="text-base">{t('deliveryAndPayment')}</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4 text-sm">
                            {order.shippingAddress && (
                                <div>
                                    <p className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                                        {t('shippingAddress')}
                                    </p>
                                    <p className="font-medium">{order.shippingAddress.fullName}</p>
                                    {order.shippingAddress.company && (
                                        <p>{order.shippingAddress.company}</p>
                                    )}
                                    <p>{order.shippingAddress.streetLine1}</p>
                                    {order.shippingAddress.streetLine2 && (
                                        <p>{order.shippingAddress.streetLine2}</p>
                                    )}
                                    <p>
                                        {order.shippingAddress.city}, {order.shippingAddress.province}{' '}
                                        {order.shippingAddress.postalCode}
                                    </p>
                                    <p>{order.shippingAddress.country}</p>
                                    {order.shippingAddress.phoneNumber && (
                                        <p className="mt-1">{order.shippingAddress.phoneNumber}</p>
                                    )}
                                </div>
                            )}

                            {order.billingAddress && (
                                <>
                                    <Separator />
                                    <div>
                                        <p className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                                            {t('billingAddress')}
                                        </p>
                                        <p className="font-medium">{order.billingAddress.fullName}</p>
                                        {order.billingAddress.company && (
                                            <p>{order.billingAddress.company}</p>
                                        )}
                                        <p>{order.billingAddress.streetLine1}</p>
                                        {order.billingAddress.streetLine2 && (
                                            <p>{order.billingAddress.streetLine2}</p>
                                        )}
                                        <p>
                                            {order.billingAddress.city}, {order.billingAddress.province}{' '}
                                            {order.billingAddress.postalCode}
                                        </p>
                                        <p>{order.billingAddress.country}</p>
                                        {order.billingAddress.phoneNumber && (
                                            <p className="mt-1">{order.billingAddress.phoneNumber}</p>
                                        )}
                                    </div>
                                </>
                            )}

                            {order.payments && order.payments.length > 0 && (
                                <>
                                    <Separator />
                                    <div>
                                        <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                                            {t('payment')}
                                        </p>
                                        {order.payments.map((payment: OrderPayment) => (
                                            <div key={payment.id} className="space-y-1">
                                                <div className="flex justify-between gap-2">
                                                    <span className="text-muted-foreground">
                                                        {t('method')}
                                                    </span>
                                                    <span className="font-medium">{payment.method}</span>
                                                </div>
                                                <div className="flex justify-between gap-2">
                                                    <span className="text-muted-foreground">
                                                        {t('amount')}
                                                    </span>
                                                    <span>
                                                        <Price
                                                            value={payment.amount}
                                                            currencyCode={order.currencyCode}
                                                        />
                                                    </span>
                                                </div>
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="text-muted-foreground">
                                                        {t('paymentStatus')}
                                                    </span>
                                                    <Badge variant="secondary" className="text-xs">
                                                        {payment.state}
                                                    </Badge>
                                                </div>
                                                {payment.transactionId && (
                                                    <div className="flex justify-between gap-2">
                                                        <span className="text-muted-foreground">
                                                            {t('transactionId')}
                                                        </span>
                                                        <span className="font-mono text-xs">
                                                            {payment.transactionId}
                                                        </span>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </>
                            )}

                            {order.shippingLines?.length > 0 && (
                                <>
                                    <Separator />
                                    <div>
                                        <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                                            {t('shippingMethod')}
                                        </p>
                                        {order.shippingLines.map(
                                            (line: OrderShippingLine, idx: number) => (
                                                <div key={idx} className="space-y-1">
                                                    <p className="font-medium">
                                                        {isBolesaShippingCode(line.shippingMethod.code)
                                                            ? checkout('standardShipping')
                                                            : line.shippingMethod.name}
                                                    </p>
                                                    {!isBolesaShippingCode(
                                                        line.shippingMethod.code,
                                                    ) &&
                                                        line.shippingMethod.description && (
                                                            <p className="text-muted-foreground">
                                                                {line.shippingMethod.description}
                                                            </p>
                                                        )}
                                                    <p className="font-medium">
                                                        <Price
                                                            value={line.priceWithTax}
                                                            currencyCode={order.currencyCode}
                                                        />
                                                    </p>
                                                </div>
                                            ),
                                        )}
                                    </div>
                                </>
                            )}
                        </CardContent>
                    </Card>
                </div>
            </div>
        </div>
    );
}
