// « 12 subscriptions · 1 checkout »: what still uses a payment connection, the parts at zero left
// out.
export function usePaymentUsage() {
  const { t } = useI18n();
  return ({ subscriptions, checkouts }: { subscriptions: number; checkouts: number }): string =>
    [
      subscriptions > 0
        ? t('payments.previous.subscriptions', { count: subscriptions }, subscriptions)
        : undefined,
      checkouts > 0 ? t('payments.previous.checkouts', { count: checkouts }, checkouts) : undefined,
    ]
      .filter(Boolean)
      .join(' · ');
}
