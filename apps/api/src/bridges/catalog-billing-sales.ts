import type { PrepareBillingSale } from '@pilo-platform/catalog';
import type { BillingCatalogSale, BillingCatalogSales } from '@pilo-platform/billing';

// Connects the billing domain to the catalog: what an organization may buy now.
export class CatalogBillingSales implements BillingCatalogSales {
  constructor(private readonly prepareSale: PrepareBillingSale) {}

  async prepare(organizationId: string, priceId: string): Promise<BillingCatalogSale> {
    const sale = await this.prepareSale.execute({ organizationId, priceId });
    if (!sale.sellable) {
      return sale;
    }
    return {
      sellable: true,
      offerName: sale.offerName,
      revisionId: sale.revisionId,
      priceId: sale.priceId,
      type: sale.type,
      amount: sale.amount,
      currency: sale.currency,
    };
  }
}
