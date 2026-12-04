import type { PrepareBillingChange, PrepareBillingSale } from '@pilo/catalog';
import type {
  BillingCatalogChange,
  BillingCatalogSale,
  BillingCatalogSales,
} from '@pilo/billing';

// Connects the billing domain to the catalog: what an organization may buy now, and whether a
// paid subscription may move to another plan.
export class CatalogBillingSales implements BillingCatalogSales {
  constructor(
    private readonly prepareSale: PrepareBillingSale,
    private readonly prepareBillingChange: PrepareBillingChange,
  ) {}

  prepareChange(input: {
    organizationId: string;
    reference: string;
    priceId: string;
    quantity?: number;
  }): Promise<BillingCatalogChange> {
    return this.prepareBillingChange.execute(input);
  }

  async prepare(
    organizationId: string,
    priceId: string,
    viaLink: boolean,
  ): Promise<BillingCatalogSale> {
    const sale = await this.prepareSale.execute({ organizationId, priceId, viaLink });
    if (!sale.sellable) {
      return sale;
    }
    return {
      sellable: true,
      productId: sale.productId,
      productName: sale.productName,
      revisionId: sale.revisionId,
      priceId: sale.priceId,
      type: sale.type,
      amount: sale.amount,
      currency: sale.currency,
      interval: sale.interval,
      intervalCount: sale.intervalCount,
      trialDays: sale.trialDays,
    };
  }
}
