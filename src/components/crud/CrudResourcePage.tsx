import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import { Box, Card, Stack, useMediaQuery } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import {
  type GridColDef,
  type GridPaginationModel,
  type GridSortModel,
} from '@mui/x-data-grid';
import { ptBR } from '@mui/x-data-grid/locales';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLinkedDetail } from '../../hooks/useLinkedDetail';
import { describeError, getHttpStatus } from '../../api/client';
import {
  createResourceApi,
  isResourcePreconditionConflict,
  type Page,
  type PageParams,
} from '../../api/resource';
import { useAuth } from '../../auth/AuthContext';
import { canDeleteLegacyResource } from '../../auth/administrationAccess';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { PageHeader } from '../common/PageHeader';
import { ResourceFormPage } from '../form/ResourceFormPage';
import { useFormPageLocation } from '../form/useFormPageLocation';
import { AppliedFilterChips } from '../listing/AppliedFilterChips';
import { RecordDetailPage } from '../listing/RecordDetailPage';
import { EmptyState, EmptyStateAction } from '../listing/EmptyState';
import { ErrorState } from '../listing/ErrorState';
import { ListingCards } from '../listing/ListingCards';
import { ListingSkeleton } from '../listing/ListingSkeleton';
import { ListSort } from '../listing/ListViewControls';
import { OperationalDataGrid } from '../listing/OperationalDataGrid';
import { ListingToolbar } from '../listing/ListingToolbar';
import { countAppliedFilters, formatDetailValue, primarySearchFilter } from '../listing/listingUtils';
import type { ListSortOption } from '../listing/useListView';
import { PrimaryButton } from '../listing/PrimaryButton';
import { ResourceDetailBody } from '../listing/ResourceDetailBody';
import { DocumentOriginLinks } from '../listing/DocumentOriginLinks';
import { SecondaryActionsMenu, type SecondaryAction } from '../listing/SecondaryActionsMenu';
import { useSnackbar } from '../SnackbarProvider';
import { ActionRunner } from './ActionRunner';
import { FilterBar } from './FilterBar';
import {
  hasResourceActionPermission,
  resourceQueryKey,
  type FilterConfig,
  type ResourceConfig,
  newResourceLabel,
  resourceNotFoundLabel,
  type RowAction,
} from './resourceConfig';

const gridLocale = ptBR.components.MuiDataGrid.defaultProps.localeText;

type ResourceRow = Record<string, unknown> & { id: number };

export function operationalColumns(columns: GridColDef[]): GridColDef[] {
  return columns.filter((column) => column.field !== 'id');
}

export function operationalFilters(filters: FilterConfig[]): FilterConfig[] {
  return filters.filter((filter) => filter.name !== 'id');
}

export function parseSortParam(sort?: string): GridSortModel {
  if (!sort) return [];
  const [field, direction] = sort.split(',');
  if (!field || (direction !== 'asc' && direction !== 'desc')) return [];
  return [{ field, sort: direction }];
}

export function formatSortModel(model: GridSortModel, fallback?: string): string | undefined {
  const first = model[0];
  if (first?.field && (first.sort === 'asc' || first.sort === 'desc')) {
    return `${first.field},${first.sort}`;
  }
  return fallback;
}

export function buildSortOptions(columns: GridColDef[], defaultSort?: string): ListSortOption[] {
  const sortable = operationalColumns(columns).filter(
    (column) => column.sortable !== false && column.field !== '__actions',
  );
  if (sortable.length === 0) return [];
  const options: ListSortOption[] = [];
  for (const column of sortable) {
    const label = String(column.headerName ?? column.field);
    options.push(
      { value: `${column.field},asc`, label: `${label} (crescente)` },
      { value: `${column.field},desc`, label: `${label} (decrescente)` },
    );
  }
  if (defaultSort && !options.some((opt) => opt.value === defaultSort)) {
    options.unshift({ value: defaultSort, label: 'Ordenação padrão' });
  }
  return options;
}

function pageVazia(size: number): Page<ResourceRow> {
  return {
    content: [], totalElements: 0, totalPages: 0, number: 0, size,
    first: true, last: true, numberOfElements: 0, empty: true,
  };
}

function pageUnica(row: ResourceRow, size: number): Page<ResourceRow> {
  return {
    content: [row], totalElements: 1, totalPages: 1, number: 0, size,
    first: true, last: true, numberOfElements: 1, empty: false,
  };
}

function asRow(value: unknown): ResourceRow | null {
  if (!value || typeof value !== 'object' || !('id' in value)) return null;
  const id = Number((value as { id: unknown }).id);
  if (!Number.isFinite(id)) return null;
  return { ...(value as Record<string, unknown>), id };
}

export async function loadResourcePageById(
  get: (id: number) => Promise<unknown>,
  rawId: string,
  pageSize: number,
): Promise<Page<ResourceRow>> {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) return pageVazia(pageSize);
  try {
    const row = asRow(await get(id));
    return row ? pageUnica(row, pageSize) : pageVazia(pageSize);
  } catch (error) {
    if (getHttpStatus(error) === 404) return pageVazia(pageSize);
    throw error;
  }
}

export function CrudResourcePage({ config, onOpenDetail, afterListHeader }: {
  config: ResourceConfig;
  onOpenDetail?: (id: number, replace?: boolean) => void;
  afterListHeader?: ReactNode;
}) {
  const queryClient = useQueryClient();
  const { notify } = useSnackbar();
  const { activeOrganization, permissions, user } = useAuth();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [searchParams] = useSearchParams();
  const formLocation = useFormPageLocation();
  const resource = useMemo(() => createResourceApi<ResourceRow, Record<string, unknown>>(config.basePath), [config.basePath]);

  const filterParams = new URLSearchParams(searchParams);
  filterParams.delete('detail');
  filterParams.delete('formulario');
  const filterSearch = filterParams.toString();
  const initialFilters = useMemo(() => {
    const next: Record<string, unknown> = {};
    const known = new Set((config.filters ?? []).map((filter) => filter.name));
    new URLSearchParams(filterSearch).forEach((value, key) => {
      if (!known.has(key) || !value) return;
      next[key] = value;
    });
    return next;
  }, [config.filters, filterSearch]);

  const [pagination, setPagination] = useState<GridPaginationModel>({ page: 0, pageSize: 10 });
  const [customSort, setCustomSort] = useState<string | undefined>(undefined);
  const [filters, setFilters] = useState<Record<string, unknown>>(initialFilters);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ResourceRow | null>(null);
  const [editingVersion, setEditingVersion] = useState<number | null>(null);
  const [editConflict, setEditConflict] = useState<string | null>(null);
  const [formRevision, setFormRevision] = useState(0);
  const [reloadingEdit, setReloadingEdit] = useState(false);
  const [deleting, setDeleting] = useState<ResourceRow | null>(null);
  const [deletingVersion, setDeletingVersion] = useState<number | null>(null);
  const [deleteConflict, setDeleteConflict] = useState(false);
  const [running, setRunning] = useState<{ action: RowAction; row: ResourceRow } | null>(null);
  const linked = useLinkedDetail(activeOrganization?.organizationId, config.key, resource.get,
    hasResourceActionPermission(config, 'read', permissions), true,
    onOpenDetail ? undefined : { listPath: `/app/${config.key}` });
  const detail = linked.data ? asRow(linked.data) : null;
  const openDetail = (row: ResourceRow) => onOpenDetail ? onOpenDetail(row.id) : linked.open(row.id);

  useEffect(() => {
    setFilters(initialFilters);
  }, [initialFilters]);

  const canCreate = config.canCreate !== false
    && hasResourceActionPermission(config, 'create', permissions);
  const canEdit = config.canEdit !== false
    && hasResourceActionPermission(config, 'update', permissions);
  const canDelete = config.canDelete !== false
    && canDeleteLegacyResource(config.key, user?.perfil)
    && hasResourceActionPermission(config, 'delete', permissions);

  const operationalFilterConfigs = useMemo<FilterConfig[]>(
    () => operationalFilters(config.filters ?? []),
    [config.filters],
  );
  const searchFilter = useMemo(
    () => config.searchFilter
      ? operationalFilterConfigs.find((filter) => filter.name === config.searchFilter)
      : primarySearchFilter(operationalFilterConfigs),
    [config.searchFilter, operationalFilterConfigs],
  );
  const advancedFilters = useMemo(
    () => operationalFilterConfigs.filter((filter) => filter.name !== searchFilter?.name),
    [operationalFilterConfigs, searchFilter],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 400);
    return () => window.clearTimeout(timer);
  }, [search]);

  const queryFilters = useMemo(() => {
    const next = { ...filters };
    if (searchFilter && debouncedSearch) next[searchFilter.name] = debouncedSearch;
    return next;
  }, [debouncedSearch, filters, searchFilter]);

  const sortOptions = useMemo(
    () => buildSortOptions(config.columns, config.defaultSort),
    [config.columns, config.defaultSort],
  );
  const effectiveSort = customSort ?? config.defaultSort ?? sortOptions[0]?.value;
  const sortModel = useMemo(() => parseSortParam(effectiveSort), [effectiveSort]);

  const params: PageParams = {
    page: pagination.page,
    size: pagination.pageSize,
    ...(effectiveSort ? { sort: effectiveSort } : {}),
    ...queryFilters,
  };

  const buscaId = queryFilters.id != null && `${queryFilters.id}`.trim() !== ''
    ? `${queryFilters.id}`.trim() : null;

  const listQuery = useQuery({
    queryKey: resourceQueryKey(
      config,
      activeOrganization?.organizationId,
      'list',
      config.basePath,
      pagination,
      queryFilters,
      ...(customSort ? [customSort] : []),
    ),
    queryFn: async (): Promise<Page<ResourceRow>> => {
      if (buscaId !== null) {
        return loadResourcePageById(resource.get, buscaId, pagination.pageSize);
      }
      const page = await resource.list(params);
      return { ...page, content: page.content.map((row) => asRow(row)).filter((row): row is ResourceRow => !!row) };
    },
    placeholderData: keepPreviousData,
  });

  const invalidate = () => Promise.all([queryClient.invalidateQueries({
    queryKey: resourceQueryKey(config, activeOrganization?.organizationId, 'list', config.basePath),
  }), ...(linked.requested ? [linked.refetch()] : [])]);

  const expectedVersion = (version: number | null) => {
    if (version === null) throw new Error('A versão esperada do recurso não está disponível.');
    return version;
  };

  const loadEditing = async (row: ResourceRow) => {
    saveMutation.reset();
    if (!config.optimisticLocking) {
      setEditing(row);
      setEditingVersion(null);
      setEditConflict(null);
      setFormOpen(true);
      formLocation.open(`editar-${row.id}`);
      return;
    }
    try {
      const current = await resource.getVersioned(row.id);
      const next = asRow(current.data);
      if (!next) throw new Error('Registro inválido.');
      setEditing(next);
      setEditingVersion(current.version);
      setEditConflict(null);
      setFormRevision((revision) => revision + 1);
      setFormOpen(true);
      formLocation.open(`editar-${row.id}`);
    } catch (error) {
      notify(describeError(error), 'error');
    }
  };

  const reloadEditing = async () => {
    if (!editing) return;
    setReloadingEdit(true);
    try {
      const current = await resource.getVersioned(editing.id);
      const next = asRow(current.data);
      if (!next) throw new Error('Registro inválido.');
      setEditing(next);
      setEditingVersion(current.version);
      setEditConflict(null);
      setFormRevision((revision) => revision + 1);
      saveMutation.reset();
    } catch (error) {
      notify(describeError(error), 'error');
    } finally {
      setReloadingEdit(false);
    }
  };

  const loadDeleting = async (row: ResourceRow) => {
    if (!config.optimisticLocking) {
      setDeleting(row);
      setDeletingVersion(null);
      setDeleteConflict(false);
      return;
    }
    try {
      const current = await resource.getVersioned(row.id);
      const next = asRow(current.data);
      if (!next) throw new Error('Registro inválido.');
      setDeleting(next);
      setDeletingVersion(current.version);
      setDeleteConflict(false);
    } catch (error) {
      notify(describeError(error), 'error');
    }
  };

  const clearForm = () => {
    setFormOpen(false);
    setEditing(null);
    setEditingVersion(null);
    setEditConflict(null);
  };

  const saveMutation = useMutation({
    mutationFn: async (values: Record<string, unknown>) => {
      if (editing) {
        if (config.optimisticLocking) {
          await resource.updateVersioned(editing.id, values, expectedVersion(editingVersion));
        } else {
          await resource.update(editing.id, values);
        }
        return;
      }
      return config.optimisticLocking
        ? (await resource.createVersioned(values)).data
        : await resource.create(values);
    },
    onSuccess: () => {
      notify(`${config.singular} salvo com sucesso.`, 'success');
      invalidate();
    },
    onError: (error) => {
      if (config.optimisticLocking && editing && isResourcePreconditionConflict(error)) {
        setEditConflict(
          'Este registro foi alterado desde que você abriu o formulário. Recarregue os dados antes de tentar novamente.',
        );
        void invalidate();
        return;
      }
      notify(describeError(error), 'error');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (row: ResourceRow) => config.optimisticLocking
      ? resource.removeVersioned(row.id, expectedVersion(deletingVersion))
      : resource.remove(row.id),
    onSuccess: () => {
      notify(`${config.singular} excluído.`, 'success');
      setDeleting(null);
      setDeletingVersion(null);
      setDeleteConflict(false);
      if (linked.requested) linked.close();
      invalidate();
    },
    onError: async (error) => {
      if (config.optimisticLocking && deleting && isResourcePreconditionConflict(error)) {
        notify(describeError(error), 'warning');
        try {
          const current = await resource.getVersioned(deleting.id);
          const next = asRow(current.data);
          if (!next) throw new Error('Registro inválido.');
          setDeleting(next);
          setDeletingVersion(current.version);
          setDeleteConflict(true);
          void invalidate();
        } catch (reloadError) {
          notify(describeError(reloadError), 'error');
          setDeleting(null);
          setDeletingVersion(null);
          setDeleteConflict(false);
        }
        return;
      }
      notify(describeError(error), 'error');
      setDeleting(null);
      setDeletingVersion(null);
      setDeleteConflict(false);
    },
  });

  const visibleActions = (row: ResourceRow): SecondaryAction[] => {
    const items: SecondaryAction[] = [];
    if (canEdit) {
      items.push({
        key: 'edit',
        label: 'Editar',
        icon: <EditOutlinedIcon fontSize="small" />,
        onClick: () => void loadEditing(row),
      });
    }
    (config.rowActions ?? []).forEach((action) => {
      if (config.rowActionPermissions?.some((permission) => !permissions.includes(permission))) return;
      if (action.visible && !action.visible(row)) return;
      items.push({
        key: action.key,
        label: action.label,
        icon: action.icon,
        danger: action.color === 'error',
        onClick: () => setRunning({ action, row }),
      });
    });
    if (canDelete) {
      items.push({
        key: 'delete',
        label: 'Excluir',
        icon: <DeleteOutlineIcon fontSize="small" />,
        danger: true,
        onClick: () => void loadDeleting(row),
      });
    }
    return items;
  };

  const actionsCol: GridColDef = {
    field: '__actions',
    headerName: 'Ações',
    width: 72,
    sortable: false,
    filterable: false,
    disableColumnMenu: true,
    align: 'right',
    headerAlign: 'right',
    renderCell: (params) => (
      <SecondaryActionsMenu actions={visibleActions(params.row as ResourceRow)} />
    ),
  };
  const columns: GridColDef[] = [
    ...operationalColumns(config.columns),
    ...(!onOpenDetail || canEdit || canDelete || config.rowActions?.length ? [actionsCol] : []),
  ];

  const rows = listQuery.data?.content ?? [];
  const appliedFilters = { ...filters, ...(searchFilter && debouncedSearch ? { [searchFilter.name]: debouncedSearch } : {}) };
  const appliedCount = countAppliedFilters(filters);
  const clearFilters = () => {
    setFilters({});
    setSearch('');
    setDebouncedSearch('');
    setPagination((current) => ({ ...current, page: 0 }));
  };
  const removeFilter = (name: string) => {
    if (name === searchFilter?.name) {
      setSearch('');
      setDebouncedSearch('');
    }
    setFilters((current) => ({ ...current, [name]: undefined }));
    setPagination((current) => ({ ...current, page: 0 }));
  };
  const openCreate = () => {
    saveMutation.reset();
    setEditing(null);
    setEditingVersion(null);
    setEditConflict(null);
    setFormOpen(true);
    formLocation.open('novo');
  };
  const cardFields = (row: ResourceRow) => config.columns
    .filter((column) => column.field !== 'id' && column.field !== '__actions')
    .slice(0, 4)
    .map((column) => ({
      label: String(column.headerName ?? column.field),
      value: formatDetailValue(row[column.field], column.field),
    }));

  const initialValues = editing ? (config.toFormValues ? config.toFormValues(editing) : editing) : null;
  const detailRow = detail;
  const canShowForm = formOpen && (editing ? canEdit : canCreate);
  if (canShowForm && formLocation.name === (editing ? `editar-${editing.id}` : 'novo')) {
    const close = () => { formLocation.close(); clearForm(); };
    return <ResourceFormPage
      title={editing ? `Editar ${config.singular}` : newResourceLabel(config)}
      fields={config.fields} initialValues={initialValues} submitting={saveMutation.isPending}
      error={editConflict ?? (saveMutation.error ? describeError(saveMutation.error) : null)}
      apiError={saveMutation.error}
      onReload={config.optimisticLocking && editing && editConflict ? () => void reloadEditing() : undefined}
      reloading={reloadingEdit} resetKey={formRevision} onClose={close}
      onSubmit={saveMutation.mutateAsync}
      onSaved={(created) => {
        if (created && onOpenDetail) { clearForm(); onOpenDetail(created.id, true); }
        else close();
      }} />;
  }

  return (
    <Box>
      {!linked.requested && <>
      <PageHeader
        title={config.plural}
        subtitle={config.subtitle}
        count={listQuery.data?.totalElements}
        action={canCreate ? (
          <PrimaryButton startIcon={<AddIcon />} onClick={openCreate}>
            {newResourceLabel(config)}
          </PrimaryButton>
        ) : undefined}
      />

      {afterListHeader}
      <ListingToolbar
        searchValue={search}
        searchLabel={searchFilter ? `Buscar por ${searchFilter.label.toLowerCase()}` : 'Buscar'}
        onSearchChange={(value) => {
          setSearch(value);
          setPagination((current) => ({ ...current, page: 0 }));
        }}
        sortControl={sortOptions.length > 0 && effectiveSort ? (
          <ListSort
            options={sortOptions}
            value={effectiveSort}
            onChange={(nextSort) => {
              setCustomSort(nextSort === config.defaultSort ? undefined : nextSort);
              setPagination((current) => ({ ...current, page: 0 }));
            }}
          />
        ) : undefined}
        filterForm={<FilterBar filters={advancedFilters} values={filters} onChange={(value) => {
          setFilters(value);
          setPagination((current) => ({ ...current, page: 0 }));
        }} />}
        appliedCount={appliedCount}
        onClear={clearFilters}
      />
      <AppliedFilterChips
        filters={operationalFilterConfigs}
        values={appliedFilters}
        onRemove={removeFilter}
        onClear={clearFilters}
      />

      {listQuery.isError && (
        <Box sx={{ mb: 2 }}>
          <ErrorState message={describeError(listQuery.error)} onRetry={() => void listQuery.refetch()} />
        </Box>
      )}
      {listQuery.isLoading && !listQuery.data && <ListingSkeleton />}
      {!listQuery.isLoading && !listQuery.isError && rows.length === 0 && (
        <EmptyState
          title={resourceNotFoundLabel(config)}
          description={appliedCount > 0 || debouncedSearch
            ? 'Nenhum registro corresponde aos filtros atuais.'
            : `Ainda não há ${config.plural.toLowerCase()} neste contexto.`}
          action={canCreate && !debouncedSearch && appliedCount === 0
            ? <EmptyStateAction label={newResourceLabel(config)} onClick={openCreate} />
            : undefined}
        />
      )}
      {rows.length > 0 && (
        <>
          <ListingCards
            rows={rows}
            getKey={(row) => row.id}
            getTitle={(row) => String(row.nome ?? row.numero ?? row.placa ?? row.descricao ?? config.singular)}
            getFields={cardFields}
            getActions={visibleActions}
            onOpen={openDetail}
          />
          <Card sx={{ display: { xs: 'none', md: 'block' } }}>
            <OperationalDataGrid
              identityField={columns.find((column) => column.field !== '__actions' && !column.renderCell)?.field ?? columns[0]?.field}
              autoHeight
              rows={rows}
              columns={columns}
              getRowId={(row) => row.id}
              loading={listQuery.isFetching}
              localeText={gridLocale}
              rowCount={listQuery.data?.totalElements ?? 0}
              paginationMode="server"
              sortingMode="server"
              sortModel={sortModel}
              onSortModelChange={(model) => {
                const next = formatSortModel(model, config.defaultSort);
                setCustomSort(next === config.defaultSort ? undefined : next);
                setPagination((current) => ({ ...current, page: 0 }));
              }}
              paginationModel={pagination}
              onPaginationModelChange={setPagination}
              pageSizeOptions={[10, 25, 50]}
              disableRowSelectionOnClick
              disableColumnMenu
              onRowClick={(params) => openDetail(params.row as ResourceRow)}
              sx={{
                border: 0,
                '--DataGrid-overlayHeight': '280px',
                '& .MuiDataGrid-columnHeaders': { position: 'sticky', top: 0, zIndex: 1 },
                '& .MuiDataGrid-row': { cursor: 'pointer' },
              }}
            />
          </Card>
          {isMobile && (
            <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
              <PrimaryButton
                variant="outlined"
                color="inherit"
                fullWidth
                disabled={pagination.page === 0}
                onClick={() => setPagination((current) => ({ ...current, page: current.page - 1 }))}
              >
                Anterior
              </PrimaryButton>
              <PrimaryButton
                variant="outlined"
                color="inherit"
                fullWidth
                disabled={(listQuery.data?.last ?? true)}
                onClick={() => setPagination((current) => ({ ...current, page: current.page + 1 }))}
              >
                Próxima
              </PrimaryButton>
            </Stack>
          )}
        </>
      )}

      </>}
      {linked.requested && <RecordDetailPage
        title={detail
          ? String(detail.nome ?? detail.numero ?? detail.placa ?? detail.descricao ?? config.singular)
          : config.singular}
        subtitle={detail ? `Código interno ${detail.id}` : undefined}
        onBack={linked.close}
        actions={detail ? (
          <Stack direction="row" spacing={1} flexWrap="wrap">
            {visibleActions(detail).map((action) => (
              <PrimaryButton
                key={action.key}
                variant={action.danger ? 'outlined' : 'contained'}
                color={action.danger ? 'error' : 'primary'}
                onClick={action.onClick}
              >
                {action.label}
              </PrimaryButton>
            ))}
          </Stack>
        ) : undefined}
      >
        {linked.isLoading && <ListingSkeleton />}
        {linked.isError && <ErrorState message={describeError(linked.error)} onRetry={() => void linked.refetch()} />}
        {detailRow && (
          <ResourceDetailBody
            row={Object.fromEntries(Object.entries(detailRow).filter(([field]) => !config.detailLinks?.some((link) => link.field === field)))}
            extra={<DocumentOriginLinks row={detailRow} links={config.detailLinks ?? []} permissions={permissions} />}
            unavailable={config.unavailableRelations ?? []}
          />
        )}
      </RecordDetailPage>}

      <ConfirmDialog
        open={!!deleting}
        title={`Excluir ${config.singular}`}
        message={deleteConflict
          ? 'Este registro foi alterado. A versão atual foi recarregada; revise e confirme novamente a exclusão.'
          : 'Tem certeza que deseja excluir este registro? Esta ação não pode ser desfeita.'}
        confirmLabel={deleteConflict ? 'Tentar novamente' : 'Excluir'}
        confirmColor="error"
        loading={deleteMutation.isPending}
        onConfirm={() => deleting && deleteMutation.mutate(deleting)}
        onClose={() => {
          setDeleting(null);
          setDeletingVersion(null);
          setDeleteConflict(false);
        }}
      />

      {running && !config.rowActionPermissions?.some((permission) => !permissions.includes(permission)) && (
        <ActionRunner
          basePath={config.basePath}
          action={running.action}
          row={running.row}
          onClose={() => setRunning(null)}
          onDone={() => {
            setRunning(null);
            invalidate();
          }}
        />
      )}
    </Box>
  );
}
