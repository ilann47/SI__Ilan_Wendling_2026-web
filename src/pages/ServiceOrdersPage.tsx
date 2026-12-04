import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import CancelOutlinedIcon from '@mui/icons-material/CancelOutlined';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import PlayArrowOutlinedIcon from '@mui/icons-material/PlayArrowOutlined';
import { Alert, Box, Button, Card, Chip, MenuItem, Stack, Table, TextField,
  TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material';
import { EmptyState } from '../components/listing/EmptyState';
import { ErrorState } from '../components/listing/ErrorState';
import { ListingSkeleton } from '../components/listing/ListingSkeleton';
import { ListingToolbar } from '../components/listing/ListingToolbar';
import { AppliedFilterChips } from '../components/listing/AppliedFilterChips';
import { ListPagination, ListSort } from '../components/listing/ListViewControls';
import { useCorrectListPage, useListView } from '../components/listing/useListView';
import type { FilterConfig } from '../components/crud/resourceConfig';
import { ListingCards } from '../components/listing/ListingCards';
import { SecondaryActionsMenu, type SecondaryAction } from '../components/listing/SecondaryActionsMenu';
import { useLinkedDetail } from '../hooks/useLinkedDetail';
import { RecordDetailPage } from '../components/listing/RecordDetailPage';
import { PrimaryButton } from '../components/listing/PrimaryButton';
import { RelatedItemsTable } from '../components/listing/ResourceDetailBody';
import { ServiceOrderDocuments } from '../components/sales/ServiceOrderDocuments';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { buildServiceOrderPayload, serviceOrdersApi, type ServiceOrder } from '../api/serviceOrders';
import { describeError } from '../api/client';
import { tenantQueryKey } from '../api/queryKeys';
import { useAuth } from '../auth/AuthContext';
import { allowsAccess } from '../auth/accessPolicy';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { PageHeader } from '../components/common/PageHeader';
import { ResourceFormDialog } from '../components/form/ResourceFormDialog';
import { ResourceFormPage } from '../components/form/ResourceFormPage';
import { serviceNoteFormName, useFormPageLocation } from '../components/form/useFormPageLocation';
import type { FieldConfig } from '../components/form/fieldConfig';
import { useSnackbar } from '../components/SnackbarProvider';
import { formatCurrency, formatDate, formatStatusLabel } from '../utils/format';
import { DECIMAL_STEP } from '../utils/fixedDecimal';
import { validateDateNotBefore } from '../utils/formValidation';

const orderSorts = [
  { value: 'dataAbertura,desc', label: 'Abertura mais recente' },
  { value: 'dataAbertura,asc', label: 'Abertura mais antiga' },
];
const statusOptions = ['RASCUNHO', 'EM_EXECUCAO', 'CONCLUIDA', 'CANCELADA']
  .map((value) => ({ value, label: formatStatusLabel(value) }));
const orderFilters: FilterConfig[] = [{ name: 'status', label: 'Situação', type: 'select', options: statusOptions }];

const itemFields: FieldConfig[] = [
  { name: 'servicoId', label: 'Serviço', type: 'reference', required: true, cols: 5,
    reference: { basePath: '/api/servicos', labelField: 'nome', params: { ativo: true } } },
  { name: 'quantidade', label: 'Quantidade', type: 'number', required: true, cols: 2, min: DECIMAL_STEP },
  { name: 'valorUnitario', label: 'Valor unitário', type: 'money', required: true, cols: 3 },
  { name: 'valorDesconto', label: 'Desconto', type: 'money', cols: 2 },
];
const fields: FieldConfig[] = [
  { name: 'numero', label: 'Número', type: 'text', required: true, cols: 4 },
  { name: 'clienteId', label: 'Cliente', type: 'reference', required: true, cols: 8,
    reference: { basePath: '/api/clientes', labelField: 'nome', params: { ativo: true } } },
  { name: 'dataAbertura', label: 'Abertura', type: 'date', cols: 4 },
  {
    name: 'previsaoConclusao',
    label: 'Previsão de conclusão',
    type: 'date',
    cols: 4,
    dependsOn: ['dataAbertura'],
    validate: validateDateNotBefore('dataAbertura', 'A previsão de conclusão não pode ser anterior à abertura.'),
  },
  { name: 'moeda', label: 'Moeda', type: 'text', cols: 2, defaultValue: 'BRL' },
  { name: 'valorDesconto', label: 'Desconto', type: 'money', cols: 2, defaultValue: 0 },
  { name: 'observacao', label: 'Observação', type: 'textarea' },
  { name: 'itens', label: 'Serviços da ordem', type: 'subitems', subFields: itemFields },
];

function toForm(order: ServiceOrder) {
  return { numero: order.numero, clienteId: order.clienteId,
    dataAbertura: order.dataAbertura, previsaoConclusao: order.previsaoConclusao ?? '',
    moeda: order.moeda, valorDesconto: order.valorDesconto,
    observacao: order.observacao ?? '', itens: order.itens.map((item) => ({
      servicoId: item.servicoId, quantidade: item.quantidade,
      valorUnitario: item.valorUnitario, valorDesconto: item.valorDesconto,
    })) };
}

export function ServiceOrdersPage() {
  const { activeOrganization, permissions } = useAuth();
  const orgId = activeOrganization?.organizationId;
  return <ServiceOrdersWorkspace key={orgId ?? 'global'} orgId={orgId} permissions={permissions} />;
}

function ServiceOrdersWorkspace({ orgId, permissions }: { orgId?: number; permissions: string[] }) {
  const canManage = permissions.includes('service_orders:manage');
  const canEditOrder = allowsAccess(permissions, { allOf: ['service_orders:manage', 'customers:read', 'catalog:read'] });
  const queryClient = useQueryClient();
  const { notify } = useSnackbar();
  const [editing, setEditing] = useState<ServiceOrder | null | undefined>(undefined);
  const [starting, setStarting] = useState<ServiceOrder | null>(null);
  const [completing, setCompleting] = useState<ServiceOrder | null>(null);
  const [cancelling, setCancelling] = useState<ServiceOrder | null>(null);
  const [params, setSearchParams] = useSearchParams();
  const formLocation = useFormPageLocation();
  const linked = useLinkedDetail(orgId, 'service-orders', serviceOrdersApi.get, permissions.includes('service_orders:read'), true,
    { listPath: '/app/ordens-servico' });
  const details = linked.data;
  const setDetails = (order: ServiceOrder) => linked.open(order.id);
  const closeDetails = linked.close;
  const createIntent = useRef<{ fingerprint: string; key: string } | null>(null);
  const openForm = (order: ServiceOrder | null) => {
    save.reset();
    setEditing(order);
    formLocation.open(order ? `editar-${order.id}` : 'novo');
  };
  const closeForm = () => { formLocation.close(); setEditing(undefined); };
  const view = useListView(orderSorts);
  const { page, size, sort } = view;
  const search = params.get('numero') ?? '';
  const status = statusOptions.find((option) => option.value === params.get('status'))?.value ?? '';
  const queryKey = orgId ? tenantQueryKey(orgId, 'service-orders', page, size, sort, search.trim(), status) : ['service-orders'];
  const list = useQuery({ queryKey, queryFn: () => serviceOrdersApi.list({
    page, size, sort, ...(search.trim() ? { numero: search.trim() } : {}), ...(status ? { status } : {}),
  }), enabled: !!orgId && permissions.includes('service_orders:read') });
  useCorrectListPage(view, list.data?.totalElements);
  const done = (message: string, updated: ServiceOrder) => { notify(message, 'success');
    if (orgId) {
      queryClient.setQueryData(tenantQueryKey(orgId, 'linked-detail', 'service-orders', updated.id), updated);
      void queryClient.invalidateQueries({ queryKey: tenantQueryKey(orgId, 'service-orders') });
      void queryClient.invalidateQueries({ queryKey: tenantQueryKey(orgId, 'dashboard', 'service-orders') });
    } };
  const fail = (error: unknown) => notify(describeError(error), 'error');
  const save = useMutation({ mutationFn: (values: Record<string, unknown>) => {
    const body = buildServiceOrderPayload(values);
    if (editing) return serviceOrdersApi.update(editing.id, body, editing.version);
    const fingerprint = JSON.stringify(body);
    if (!createIntent.current || createIntent.current.fingerprint !== fingerprint) {
      createIntent.current = { fingerprint, key: crypto.randomUUID() };
    }
    return serviceOrdersApi.create(body, createIntent.current.key);
  }, onSuccess: (updated) => { createIntent.current = null;
    done('Ordem de serviço salva.', updated); }, onError: fail });
  const start = useMutation({ mutationFn: (order: ServiceOrder) =>
    serviceOrdersApi.start(order.id, order.version), onSuccess: (updated) => {
      setStarting(null); done('Execução iniciada.', updated); }, onError: fail });
  const complete = useMutation({ mutationFn: (order: ServiceOrder) =>
    serviceOrdersApi.complete(order.id, order.version), onSuccess: (updated) => {
      setCompleting(null); done('Ordem concluída. Prepare a nota para faturar.', updated); }, onError: fail });
  const cancel = useMutation({ mutationFn: (values: Record<string, unknown>) =>
    serviceOrdersApi.cancel(cancelling!.id, String(values.motivo ?? '').trim(),
      cancelling!.version), onSuccess: (updated) => { setCancelling(null); done('Ordem cancelada.', updated); }, onError: fail });

  if (!orgId || !permissions.includes('service_orders:read')) {
    return <Alert severity="warning">Seu contexto não possui permissão para ordens de serviço.</Alert>;
  }
  if (canEditOrder && editing !== undefined && formLocation.name === (editing ? `editar-${editing.id}` : 'novo')) {
    return <ResourceFormPage title={editing ? 'Editar ordem' : 'Nova ordem'} fields={fields}
      initialValues={editing ? toForm(editing) : undefined} submitting={save.isPending}
      error={save.error ? describeError(save.error) : null} apiError={save.error} onClose={closeForm} onSubmit={async (values) => save.mutateAsync(values)}
      onSaved={(updated) => {
        setEditing(undefined);
        setSearchParams((current) => {
          const next = new URLSearchParams(current);
          next.delete('formulario'); next.set('detail', String(updated.id));
          return next;
        }, { replace: true });
      }} />;
  }
  const orders = list.data?.content ?? [];
  const preparingNote = !!details && details.movimentacaoPatioId == null
    && details.status === 'CONCLUIDA' && permissions.includes('fiscal:manage')
    && formLocation.name === serviceNoteFormName(details.id);
  const primaryAction = (order: ServiceOrder) => {
    if (!canManage || order.movimentacaoPatioId != null) return null;
    if (order.status === 'RASCUNHO') return <PrimaryButton size="small" startIcon={<PlayArrowOutlinedIcon />}
      onClick={() => setStarting(order)}>Iniciar serviço</PrimaryButton>;
    if (order.status === 'EM_EXECUCAO') return <PrimaryButton size="small" startIcon={<CheckCircleOutlineIcon />}
      onClick={() => setCompleting(order)}>Concluir serviço</PrimaryButton>;
    return null;
  };
  const secondaryActions = (order: ServiceOrder): SecondaryAction[] => [
    { key: 'details', label: 'Ver detalhes', onClick: () => setDetails(order) },
    ...(canEditOrder && order.movimentacaoPatioId == null && order.status === 'RASCUNHO' ? [{ key: 'edit', label: 'Editar ordem', icon: <EditOutlinedIcon />,
      onClick: () => openForm(order) }] : []),
    ...(canManage && order.movimentacaoPatioId == null && (order.status === 'RASCUNHO' || order.status === 'EM_EXECUCAO') ? [{ key: 'cancel', label: 'Cancelar ordem', danger: true, icon: <CancelOutlinedIcon />,
      onClick: () => setCancelling(order) }] : []),
  ];
  return <Box>{!linked.requested && <><PageHeader title="Ordens de Serviço"
    subtitle="Execução de serviços com ciclo operacional e faturamento por Nota de Serviço."
    count={list.data?.totalElements}
    action={canEditOrder ? <PrimaryButton startIcon={<AddOutlinedIcon />}
      onClick={() => openForm(null)}>Nova ordem</PrimaryButton> : undefined} />
    <ListingToolbar searchValue={search} searchLabel="Buscar por número"
      onSearchChange={(numero) => view.change({ numero, page: null })}
      sortControl={<ListSort options={orderSorts} value={sort} onChange={view.setSort} />}
      appliedCount={status ? 1 : 0} onClear={() => view.change({ status: null, page: null })}
      filterForm={<TextField select label="Situação" value={status} fullWidth
        onChange={(event) => view.change({ status: event.target.value, page: null })}>
        <MenuItem value="">Todas</MenuItem>
        {statusOptions.map((option) => <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>)}
      </TextField>} />
    <AppliedFilterChips filters={orderFilters} values={{ status }}
      onRemove={() => view.change({ status: null, page: null })} onClear={() => view.change({ status: null, page: null })} />
    {list.isLoading && <ListingSkeleton />}
    {list.isError && <ErrorState message={describeError(list.error)} onRetry={() => void list.refetch()} />}
    {!list.isLoading && !list.isError && orders.length === 0 && (
      <EmptyState title="Nenhuma ordem de serviço encontrada" description="Abra uma ordem ou ajuste a busca." />
    )}
    {orders.length > 0 && <Card sx={{ display: { xs: 'none', md: 'block' } }}><TableContainer><Table size="small" stickyHeader><TableHead><TableRow>
      <TableCell>Número</TableCell><TableCell>Cliente</TableCell><TableCell>Abertura</TableCell>
      <TableCell>Situação</TableCell><TableCell align="right">Total</TableCell><TableCell>Ações</TableCell>
    </TableRow></TableHead><TableBody>{orders.map((order) => <TableRow key={order.id} hover
      onClick={() => setDetails(order)} sx={{ cursor: 'pointer' }}>
      <TableCell><Button size="small" onClick={(event) => { event.stopPropagation(); setDetails(order); }}>{order.numero}</Button></TableCell><TableCell>{order.clienteNome ?? 'Estacionamento de evento'}</TableCell>
      <TableCell>{formatDate(order.dataAbertura)}</TableCell><TableCell><Chip size="small"
        color={order.status === 'CONCLUIDA' ? 'success' : order.status === 'CANCELADA'
          ? 'error' : order.status === 'EM_EXECUCAO' ? 'info' : 'default'}
        label={formatStatusLabel(order.status)} /></TableCell><TableCell align="right">{formatCurrency(order.valorTotal)}</TableCell>
      <TableCell onClick={(event) => event.stopPropagation()}><Stack direction="row" spacing={0.5}>
        {primaryAction(order)}<SecondaryActionsMenu actions={secondaryActions(order)} />
      </Stack></TableCell>
    </TableRow>)}</TableBody></Table></TableContainer></Card>}
    {orders.length > 0 && <ListingCards rows={orders} getKey={(order) => order.id} getTitle={(order) => order.numero}
      onOpen={setDetails} getActions={secondaryActions} getFields={(order) => [
        { label: order.movimentacaoPatioId == null ? 'Cliente' : 'Origem',
          value: order.clienteNome ?? 'Estacionamento de evento' }, { label: 'Situação', value: formatStatusLabel(order.status) },
        { label: 'Abertura', value: formatDate(order.dataAbertura) }, { label: 'Total', value: formatCurrency(order.valorTotal) },
      ]} />}
    <ListPagination view={view} total={list.data?.totalElements} />
    </>}
    {linked.requested && <RecordDetailPage presentingForm={preparingNote} title={details ? `Ordem ${details.numero}` : 'Ordem de serviço'}
      subtitle={details?.movimentacaoPatioId != null ? `Estacionamento de evento · Estadia ${details.movimentacaoPatioId}` : details?.clienteNome ?? undefined}
      onBack={closeDetails} actions={details ? <Stack direction="row" spacing={1}>
        {primaryAction(details)}<SecondaryActionsMenu actions={secondaryActions(details).filter((action) => action.key !== 'details')} />
      </Stack> : undefined}>
      {linked.isPending && <ListingSkeleton />}
      {linked.isError && <ErrorState message={describeError(linked.error)} onRetry={() => void linked.refetch()} />}
      {details && <Stack spacing={2.5}>
        {!preparingNote && <>
        <Box><Typography variant="overline" color="text.secondary">Situação</Typography>
          <Box><Chip size="small" label={formatStatusLabel(details.status)} /></Box></Box>
        <Box sx={{ overflowX: 'auto' }}><RelatedItemsTable title="Serviços" items={details.itens} /></Box>
        <Box><Typography variant="overline" color="text.secondary">Datas</Typography>
          <Typography variant="body2">Abertura: {formatDate(details.dataAbertura)}</Typography>
          <Typography variant="body2">Previsão: {details.previsaoConclusao ? formatDate(details.previsaoConclusao) : '—'}</Typography>
          <Typography variant="body2">Iniciada: {details.iniciadaEm ? formatDate(details.iniciadaEm) : '—'}</Typography>
          <Typography variant="body2">Concluída: {details.concluidaEm ? formatDate(details.concluidaEm) : '—'}</Typography>
        </Box>
        <Box><Typography variant="overline" color="text.secondary">Valor</Typography>
          <Typography variant="body2">Subtotal: {formatCurrency(details.subtotal)}</Typography>
          <Typography variant="body2">Desconto da ordem: {formatCurrency(details.valorDesconto)}</Typography>
          <Typography variant="h6">{formatCurrency(details.valorTotal)}</Typography></Box>
        <Alert severity="info">Concluir a ordem não gera contas a receber. A cobrança acontece somente ao emitir internamente a nota de serviço.</Alert>
        </>}
        <ServiceOrderDocuments key={details.id} order={details} organizationId={orgId} permissions={permissions} />
        {!preparingNote && details.observacao && <Typography variant="body2">{details.observacao}</Typography>}
        {!preparingNote && details.motivoCancelamento && <Alert severity="error">{details.motivoCancelamento}</Alert>}
      </Stack>}
    </RecordDetailPage>}
    <ConfirmDialog open={!!starting} title="Iniciar execução"
      message="A ordem deixará de permitir edição após o início. Nenhuma cobrança será gerada nesta etapa."
      confirmLabel="Iniciar" loading={start.isPending} onClose={() => !start.isPending && setStarting(null)}
      onConfirm={() => starting && start.mutate(starting)} />
    <ConfirmDialog open={!!completing} title="Concluir ordem"
      message="A conclusão torna a ordem disponível para preparar a nota de serviço. Não gera contas a receber: a cobrança ocorrerá na emissão interna da nota."
      confirmLabel="Concluir" loading={complete.isPending} onClose={() => !complete.isPending && setCompleting(null)}
      onConfirm={() => completing && complete.mutate(completing)} />
    <ResourceFormDialog open={!!cancelling} title="Cancelar ordem" fields={[
      { name: 'motivo', label: 'Motivo', type: 'textarea', required: true },
    ]} submitting={cancel.isPending} apiError={cancel.error} onClose={() => setCancelling(null)}
      onSubmit={(values) => cancel.mutateAsync(values)} />
  </Box>;
}
