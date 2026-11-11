export const LABELS: Record<string, [string, string]> = {
  'orders.status.pending': ['En attente', 'Pending'],
  'orders.status.paid': ['Payée', 'Paid'],
  'orders.status.preparing': ['En préparation', 'Preparing'],
  'orders.status.shipped': ['Expédiée', 'Shipped'],
  'orders.status.delivered': ['Livrée', 'Delivered'],
  'orders.status.cancelled': ['Annulée', 'Cancelled'],
  'orders.status.returned': ['Retournée', 'Returned'],
  'orders.status.refunded': ['Remboursée', 'Refunded'],
  'orders.count': ['{count} commandes', '{count} orders'],
  'orders.countOne': ['1 commande', '1 order'],
  'orders.inProgress': ['En cours', 'In progress'],
  'orders.finished': ['Terminées', 'Finished'],
  'orders.title': ['Mes commandes', 'My orders'],
  'orders.filter': ['Filtrer par statut', 'Filter by status'],
  'orders.all': ['Toutes', 'All'],
  'orders.empty': ['Vous n’avez pas encore passé de commande.', 'You have not placed an order yet.'],
  'orders.orderedOn': ['Commandé le {date}', 'Ordered on {date}'],
  'orders.pagination': ['Pagination', 'Pagination'],
}

export const viewKey = (status: string | null, page: number) => `${status ?? ''}|${page}`
