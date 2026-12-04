import { api, getHttpStatus } from '../../api/client';
import type { Page } from '../../api/resource';
import type { RefOption } from '../form/ReferencePickerDialog';
import { ReferenceSelect } from '../form/ReferenceSelect';

type LookupKind = 'events' | 'access-events' | 'audit-events' | 'access-facilities' | 'blocking-credentials' | 'sales-products'
  | 'sales-holds' | 'ordering-holds' | 'sales-orders' | 'issuing-orders' | 'sales-credentials' | 'memberships';

interface EventCatalogItem {
  id: number;
  name: string;
}

interface Props {
  kind: LookupKind;
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  eventId?: string;
  disabled?: boolean;
  onCreate?: { label: string; run: () => void };
}

export function OperationalReferenceSelect({ kind, label, value, onChange, required = true, eventId, disabled, onCreate }: Props) {
  const basePath = `/api/v1/operational-options/${kind}`;
  const scope = eventId ? { eventId: Number(eventId) } : {};
  return <ReferenceSelect
    label={label}
    value={value ? Number(value) : null}
    onChange={(id) => onChange(id == null ? '' : String(id))}
    required={required}
    disabled={disabled}
    reference={{ basePath, labelField: 'label', searchField: 'q', searchOnServer: true, maxSearchLength: 100, params: { size: 20, ...scope } }}
    source={{
      ...(kind === 'events' ? {
        list: async (term, signal) => {
          try {
            const { data } = await api.get<Page<RefOption>>(basePath, { params: { q: term, size: 20, ...scope }, signal });
            return { content: data.content, totalElements: data.totalElements };
          } catch (error) {
            if (getHttpStatus(error) !== 404) throw error;
            const { data } = await api.get<Page<EventCatalogItem>>('/api/v1/events', {
              params: { size: 50, sort: 'inicio,desc' },
              signal,
            });
            const needle = term.trim().toLocaleLowerCase('pt-BR');
            const filtered = data.content
              .filter((item) => !needle || item.name.toLocaleLowerCase('pt-BR').includes(needle) || String(item.id) === needle)
              .map((item) => ({ id: item.id, label: item.name }));
            return { content: filtered, totalElements: filtered.length };
          }
        },
      } : {}),
      lookup: async (id, signal) => {
        try {
          const { data } = await api.get<Page<RefOption>>(basePath, { params: { id, size: 1, ...scope }, signal });
          return data.content[0];
        } catch (error) {
          if (kind !== 'events' || getHttpStatus(error) !== 404) throw error;
          const { data } = await api.get<EventCatalogItem>(`/api/v1/events/${id}`, { signal });
          return data?.id ? { id: data.id, label: data.name } : undefined;
        }
      },
      onCreate,
    }}
    allowCatalogChanges={!!onCreate}
  />;
}
