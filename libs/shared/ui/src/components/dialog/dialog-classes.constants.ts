// The close button of Dialog, DialogScrollContent and Sheet: the ghost icon button (the hover fill every other icon
// button has), on the logical end so it mirrors in RTL. Its control-sm box (32px at the regular density) keeps the
// cross where the bare 16px icon sat, and ::after widens the hit area to 44px.
import { buttonVariants } from '../button';

export const DIALOG_CLOSE = `${buttonVariants({ variant: 'ghost', size: null })} size-control-sm absolute top-2 end-2 text-muted-foreground after:absolute after:-inset-1.5`;
