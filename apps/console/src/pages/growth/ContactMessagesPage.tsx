import { Button } from '@shadcnstack/react/components/button';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@shadcnstack/react/components/sheet';
import { Mail, MessageSquare, Settings } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { DataTable } from '@/components/patterns/DataTable';
import { DetailsList } from '@/components/patterns/DetailsList';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { LoadMore } from '@/components/patterns/ListToolbar';
import { Page } from '@/components/patterns/Page';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { formatDateTime } from '@/lib/format';
import { useContactMessages, useContactTopics } from './growth.queries';
import type { ContactMessage } from './growth.types';

// The messages sent through the contact form, newest first, filtered by topic: who wrote, about
// what, the start of the message and when. A row opens the whole message, with a reply by email.
// The form's topics and who is told of new messages are in its settings.
export function ContactMessagesPage() {
  const { t, locale } = useI18n();
  const [topic, setTopic] = useState('');
  const [open, setOpen] = useState<ContactMessage>();
  const topics = useContactTopics();
  const query = useContactMessages(topic);
  const rows = query.data?.pages.flatMap((page) => page.items);

  const columns: DataColumn<ContactMessage>[] = [
    {
      id: 'from',
      header: t('contact.messages.columns.from'),
      className: 'w-56',
      cell: (one) => (
        <button
          type="button"
          onClick={() => setOpen(one)}
          className="flex min-w-0 flex-col items-start gap-0.5 text-left"
        >
          <span className="max-w-52 truncate font-medium">{one.name ?? one.email}</span>
          {one.name && (
            <span className="max-w-52 truncate text-xs text-foreground-secondary">{one.email}</span>
          )}
        </button>
      ),
    },
    {
      id: 'topic',
      header: t('contact.messages.columns.topic'),
      className: 'hidden w-40 sm:table-cell',
      cell: (one) => <span className="font-mono text-xs">{one.topic}</span>,
    },
    {
      id: 'message',
      header: t('contact.messages.columns.message'),
      cell: (one) => (
        <span className="line-clamp-2 max-w-xl text-pretty text-foreground-secondary">
          {one.message}
        </span>
      ),
    },
    {
      id: 'received',
      header: t('contact.messages.columns.received'),
      className: 'hidden w-44 whitespace-nowrap md:table-cell',
      cell: (one) => (
        <span className="text-foreground-secondary tabular-nums">
          {formatDateTime(locale, one.createdAt)}
        </span>
      ),
    },
  ];

  return (
    <Page
      title={t('contact.messages.title')}
      description={t('contact.messages.lead')}
      actions={
        <Button variant="outline" asChild>
          <Link to={routePath('contactSettings')}>
            <Settings aria-hidden="true" />
            {t('contact.messages.settings')}
          </Link>
        </Button>
      }
    >
      <div className="flex items-center gap-2">
        <NativeSelect
          aria-label={t('contact.messages.topic')}
          value={topic}
          onChange={(event) => setTopic(event.target.value)}
          size="sm"
        >
          <NativeSelectOption value="">{t('contact.messages.allTopics')}</NativeSelectOption>
          {(topics.list.data ?? []).map((one) => (
            <NativeSelectOption key={one.code} value={one.code}>
              {one.code}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      {query.isError ? (
        <ErrorAlert error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(one) => one.id}
          onRowClick={setOpen}
          loading={query.isPending}
          empty={{
            icon: MessageSquare,
            title: t(
              topic ? 'contact.messages.empty.filteredTitle' : 'contact.messages.empty.title',
            ),
            description: t(
              topic ? 'contact.messages.empty.filteredLead' : 'contact.messages.empty.lead',
            ),
          }}
        />
      )}
      <LoadMore
        hasMore={query.hasNextPage}
        loading={query.isFetchingNextPage}
        onLoad={() => void query.fetchNextPage()}
      />
      <MessageSheet message={open} onClose={() => setOpen(undefined)} />
    </Page>
  );
}

// One message whole, with who sent it, about what and when, and a reply in the admin's mail app.
function MessageSheet({
  message,
  onClose,
}: {
  message: ContactMessage | undefined;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  return (
    <Sheet open={message !== undefined} onOpenChange={(value) => !value && onClose()}>
      <SheetContent closeLabel={t('patterns.close')} className="w-full sm:max-w-lg">
        {message && (
          <>
            <SheetHeader className="border-b border-border pr-12 pb-5">
              <SheetTitle>{message.name ?? message.email}</SheetTitle>
              <SheetDescription>
                {t('contact.messages.sheet.received', {
                  date: formatDateTime(locale, message.createdAt),
                })}
              </SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-6 overflow-y-auto px-4">
              <p className="text-sm leading-6 whitespace-pre-wrap text-pretty">{message.message}</p>
              <DetailsList
                title={t('contact.messages.sheet.details')}
                items={[
                  {
                    id: 'email',
                    label: t('contact.messages.sheet.email'),
                    value: message.email,
                    copy: message.email,
                  },
                  {
                    id: 'topic',
                    label: t('contact.messages.sheet.topic'),
                    value: <span className="font-mono text-xs">{message.topic}</span>,
                  },
                  {
                    id: 'id',
                    label: t('contact.messages.sheet.id'),
                    value: <span className="font-mono text-xs">{message.id}</span>,
                    copy: message.id,
                  },
                ]}
              />
            </div>
            <SheetFooter className="border-t border-border">
              <Button asChild>
                <a href={`mailto:${message.email}`}>
                  <Mail aria-hidden="true" />
                  {t('contact.messages.sheet.reply')}
                </a>
              </Button>
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
