import { Button } from '@shadcnstack/react/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@shadcnstack/react/components/dropdown-menu';
import { Ellipsis } from 'lucide-react';
import { Fragment } from 'react';
import type { RowAction } from './customers.types';

// A row's actions behind « … », as on Stripe's tables: each with its icon, the destructive ones
// last, apart below a hairline. Nothing when the row has none.
export function RowActions({ label, actions }: { label: string; actions: readonly RowAction[] }) {
  if (!actions.length) return null;
  const ordered = [
    ...actions.filter((action) => !action.destructive),
    ...actions.filter((action) => action.destructive),
  ];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          className="text-foreground-secondary data-[state=open]:bg-muted data-[state=open]:text-foreground"
        >
          <Ellipsis aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        {ordered.map((action, index) => {
          const Icon = action.icon;
          const apart = action.destructive && index > 0 && !ordered[index - 1]?.destructive;
          return (
            <Fragment key={action.id}>
              {apart && <DropdownMenuSeparator />}
              <DropdownMenuItem
                variant={action.destructive ? 'destructive' : 'default'}
                onSelect={action.onSelect}
              >
                {Icon && <Icon aria-hidden="true" />}
                {action.label}
              </DropdownMenuItem>
            </Fragment>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
