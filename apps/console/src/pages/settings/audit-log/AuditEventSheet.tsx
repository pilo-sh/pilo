import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@shadcnstack/react/components/sheet';
import { DetailsList } from '@/components/patterns/DetailsList';
import { useI18n } from '@/i18n/i18n';
import type { AuditEvent } from './audit-log.types';

// One audit event in full, over the list: what was done, by whom, and what it recorded beside.
export function AuditEventSheet({
  event,
  actor,
  when,
  onClose,
}: {
  event: AuditEvent | undefined;
  actor: string;
  when: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <Sheet open={Boolean(event)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent closeLabel={t('patterns.close')} className="w-full sm:max-w-md">
        {event && (
          <>
            <SheetHeader className="border-b border-border pb-4">
              <SheetTitle className="font-mono text-base">{event.action}</SheetTitle>
              <SheetDescription>{when}</SheetDescription>
            </SheetHeader>
            <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-4">
              <DetailsList
                title={t('auditLog.event')}
                items={[
                  { id: 'event', label: t('auditLog.columns.event'), value: event.event },
                  {
                    id: 'result',
                    label: t('auditLog.columns.result'),
                    value: `${t(`auditLog.results.${event.result}`)} · ${event.status}`,
                  },
                  { id: 'actor', label: t('auditLog.columns.actor'), value: actor },
                  {
                    id: 'credential',
                    label: t('auditLog.credential'),
                    value: event.actor?.credential ?? '—',
                  },
                  {
                    id: 'scope',
                    label: t('auditLog.scope'),
                    value: event.requiredScope ?? '—',
                  },
                  {
                    id: 'resource',
                    label: t('auditLog.resource'),
                    value: event.resource ?? '—',
                    ...(event.resource ? { copy: event.resource } : {}),
                  },
                  {
                    id: 'request',
                    label: t('auditLog.request'),
                    value: event.requestId ?? '—',
                    ...(event.requestId ? { copy: event.requestId } : {}),
                  },
                  { id: 'id', label: t('auditLog.id'), value: event.id, copy: event.id },
                ]}
              />
              {Object.keys(event.details).length > 0 && (
                <section className="flex flex-col gap-3">
                  <h2 className="border-b border-border pb-2.5 text-base font-semibold">
                    {t('auditLog.details')}
                  </h2>
                  <pre className="overflow-x-auto rounded-control bg-muted p-3 font-mono text-xs">
                    {JSON.stringify(event.details, null, 2)}
                  </pre>
                </section>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
