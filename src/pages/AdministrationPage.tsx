import AdminPanelSettingsOutlinedIcon from '@mui/icons-material/AdminPanelSettingsOutlined';
import GroupAddOutlinedIcon from '@mui/icons-material/GroupAddOutlined';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';
import SearchOutlinedIcon from '@mui/icons-material/SearchOutlined';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  MenuItem,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, describeError, ifMatchHeaders } from '../api/client';
import { tenantQueryKey } from '../api/queryKeys';
import { useAuth } from '../auth/AuthContext';
import { allowsAccess, MEMBERSHIP_INVITE_ACCESS } from '../auth/accessPolicy';
import { AppDialog } from '../components/common/AppDialog';
import { OperationCard } from '../components/enterprise/OperationCard';
import { OperationalReferenceSelect } from '../components/enterprise/OperationalReferenceSelect';
import { ResourceSnapshot } from '../components/enterprise/ResourceSnapshot';
import { ReferenceSelect } from '../components/form/ReferenceSelect';
import { OperationalFormDialog } from '../components/form/OperationalFormDialog';
import { RecordDetailPage } from '../components/listing/RecordDetailPage';
import { PageHeader } from '../components/common/PageHeader';
import { useSnackbar } from '../components/SnackbarProvider';
import { currencyChoices, planChoices, regionChoices, timeZoneChoices } from '../features/organizations/organizationChoices';
import { formatDateTime } from '../utils/format';
import { extractApiFieldErrors } from '../utils/formValidation';
import { useOperationalWorkspace } from '../workspace/OperationalWorkspaceContext';

interface OrganizationResponse {
  id: number;
  document: string;
  legalName: string;
  tradeName?: string | null;
  currency: string;
  timeZone: string;
  region: string;
  plan: string;
  status: string;
  version: number;
}

interface MembershipResponse {
  id: number;
  organizationId: number;
  userId: number;
  status: 'ATIVO' | 'SUSPENSO' | 'ENCERRADO';
  origin: string;
  version: number;
  joinedAt: string;
}

export interface RoleAssignmentRecord {
  id: number;
  membershipId: number;
  organizationId: number;
  roleCode: string;
  scopeType: string;
  scopeId: number | null;
  grantedAt: string;
  validFrom: string | null;
  validUntil: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
  version: number;
}

function OrganizationProfile() {
  const { activeOrganization, refreshOrganizations } = useAuth();
  const { notify } = useSnackbar();
  const queryClient = useQueryClient();
  const organizationId = activeOrganization!.organizationId;
  const queryKey = tenantQueryKey(organizationId, 'organization-profile');
  const query = useQuery({
    queryKey,
    queryFn: () => api.get<OrganizationResponse>(`/api/v1/organizations/${organizationId}`)
      .then((response) => response.data),
  });
  const [form, setForm] = useState({
    legalName: '', tradeName: '', currency: '', timeZone: '', region: '', plan: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!query.data) return;
    setForm({
      legalName: query.data.legalName,
      tradeName: query.data.tradeName ?? '',
      currency: query.data.currency,
      timeZone: query.data.timeZone,
      region: query.data.region,
      plan: query.data.plan,
    });
  }, [query.data]);

  const update = (name: keyof typeof form, value: string) => setForm((current) => ({
    ...current, [name]: value,
  }));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!query.data) return;
    setSaving(true);
    setError(null);
    try {
      const response = await api.patch<OrganizationResponse>(
        `/api/v1/organizations/${organizationId}`,
        { ...form, tradeName: form.tradeName.trim() || null },
        { headers: ifMatchHeaders(query.data.version) },
      );
      queryClient.setQueryData(queryKey, response.data);
      notify('Dados da organizacao atualizados.', 'success');
      if (response.data.timeZone !== query.data.timeZone) {
        void refreshOrganizations().catch(() => notify('Fuso salvo. Recarregue a página para atualizar o contexto.', 'warning'));
      }
    } catch (cause) {
      setError(describeError(cause));
    } finally {
      setSaving(false);
    }
  };

  if (query.isLoading) return <Box sx={{ py: 8, display: 'grid', placeItems: 'center' }}><CircularProgress /></Box>;
  if (query.isError) return <Alert severity="error">{describeError(query.error)}</Alert>;

  return (
    <OperationCard
      title="Dados empresariais"
      description="Atualize os dados usados nos documentos e rotinas da empresa."
      error={error}
    >
      <Stack component="form" spacing={2} onSubmit={(event) => void save(event)}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
          <TextField label="Documento" value={query.data?.document ?? ''} disabled fullWidth />
          <TextField label="Situação" value={query.data?.status ?? ''} disabled fullWidth />
        </Stack>
        <TextField label="Razão social" value={form.legalName} onChange={(event) => update('legalName', event.target.value)} required />
        <TextField label="Nome fantasia" value={form.tradeName} onChange={(event) => update('tradeName', event.target.value)} />
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
          <TextField
            label="Moeda padrão"
            select
            SelectProps={{ native: true }}
            disabled={saving}
            value={form.currency}
            onChange={(event) => update('currency', event.target.value.toUpperCase())}
            required
            fullWidth
            inputProps={{ 'aria-label': 'Moeda padrão' }}
          >
            {form.currency && !currencyChoices.some((c) => c.value === form.currency) && (
              <option value={form.currency}>{form.currency}</option>
            )}
            {currencyChoices.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </TextField>
          <TextField
            label="Região"
            select
            SelectProps={{ native: true }}
            disabled={saving}
            value={form.region}
            onChange={(event) => update('region', event.target.value.toUpperCase())}
            required
            fullWidth
            inputProps={{ 'aria-label': 'Região' }}
          >
            {form.region && !regionChoices.some((r) => r.value === form.region) && (
              <option value={form.region}>{form.region}</option>
            )}
            {regionChoices.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </TextField>
          <TextField
            label="Plano"
            select
            SelectProps={{ native: true }}
            disabled={saving}
            value={form.plan}
            onChange={(event) => update('plan', event.target.value.toUpperCase())}
            required
            fullWidth
            inputProps={{ 'aria-label': 'Plano' }}
          >
            {form.plan && !planChoices.some((p) => p.value === form.plan) && (
              <option value={form.plan}>{form.plan}</option>
            )}
            {planChoices.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </TextField>
        </Stack>
        <TextField
          label="Fuso horário"
          select
          SelectProps={{ native: true }}
          disabled={saving}
          value={form.timeZone}
          onChange={(event) => update('timeZone', event.target.value)}
          required
          fullWidth
          helperText="Selecione a cidade/fuso da organização."
          inputProps={{ 'aria-label': 'Fuso horário' }}
        >
          {form.timeZone && !timeZoneChoices.some((tz) => tz.value === form.timeZone) && (
            <option value={form.timeZone}>{form.timeZone}</option>
          )}
          <optgroup label="Brasil">
            {timeZoneChoices.filter(({ brazil }) => brazil).map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </optgroup>
          <optgroup label="Outros fusos">
            {timeZoneChoices.filter(({ brazil }) => !brazil).map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </optgroup>
        </TextField>
        <Button type="submit" variant="contained" disabled={saving} startIcon={saving ? <CircularProgress size={18} color="inherit" /> : <SaveOutlinedIcon />} sx={{ alignSelf: 'flex-start' }}>
          Salvar alterações
        </Button>
      </Stack>
    </OperationCard>
  );
}

const membershipListPath = '/app/administracao?tab=vinculos';
const validMembershipId = (value: string) => /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0;

function MembershipOperations({ canInvite, canManage }: { canInvite: boolean; canManage: boolean }) {
  const { activeOrganization } = useAuth();
  const { remember } = useOperationalWorkspace();
  const { notify } = useSnackbar();
  const navigate = useNavigate();
  const organizationId = activeOrganization!.organizationId;
  const [inviteOpen, setInviteOpen] = useState(false);
  const [userId, setUserId] = useState('');
  const [membershipId, setMembershipId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const invite = async () => {
    if (!canInvite || loading || !validMembershipId(userId)) return;
    setLoading(true);
    setError(null);
    try {
      const response = await api.post<MembershipResponse>(
        `/api/v1/organizations/${organizationId}/memberships`, { userId: Number(userId) });
      setMembershipId(String(response.data.id));
      remember('membership', {
        id: response.data.id,
        label: `Usuário ${response.data.userId}`,
        version: response.data.version,
      });
      notify('Usuário adicionado à organização.', 'success');
      setUserId('');
      setInviteOpen(false);
    } catch (cause) {
      setError(describeError(cause));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Stack spacing={2}>
      {canInvite && !canManage && <Button variant="contained" startIcon={<GroupAddOutlinedIcon />}
        onClick={() => { setError(null); setInviteOpen(true); }} sx={{ alignSelf: 'flex-start' }}>
        Adicionar usuário
      </Button>}
      {canInvite && <OperationalFormDialog open={inviteOpen} onClose={() => setInviteOpen(false)}
        title="Adicionar usuário" description="Cria um vínculo ativo com a organização atual."
        formId="membership-create-form" submitLabel="Criar vínculo" submitting={loading}
        submitDisabled={!userId} dirty={userId !== ''} error={error} maxWidth="sm"
        onSubmit={(event) => { event.preventDefault(); void invite(); }}>
        <ReferenceSelect
          label="Usuário"
          value={userId ? Number(userId) : null}
          onChange={(value) => setUserId(value ? String(value) : '')}
          reference={{ basePath: '/api/usuarios', labelField: 'nome' }}
          required
        />
      </OperationalFormDialog>}
      {canManage && <OperationCard
        title="Consultar vínculo"
        description="Busque pelo nome de um usuário vinculado à organização."
      >
        <Stack component="form" spacing={2} onSubmit={(event) => {
          event.preventDefault();
          if (validMembershipId(membershipId)) navigate(`/app/administracao/vinculos/${Number(membershipId)}`, { state: { fromMembershipLookup: true } });
        }}>
          <OperationalReferenceSelect kind="memberships" label="Vínculo" value={membershipId} onChange={setMembershipId}
            onCreate={canInvite ? { label: 'Adicionar usuário', run: () => { setError(null); setInviteOpen(true); } } : undefined} />
          <Button type="submit" variant="outlined" disabled={!validMembershipId(membershipId)} startIcon={<SearchOutlinedIcon />} sx={{ alignSelf: 'flex-start' }}>Abrir vínculo</Button>
        </Stack>
      </OperationCard>}
    </Stack>
  );
}

function MembershipDetailPage({ membershipId }: { membershipId: number }) {
  const { activeOrganization, permissions } = useAuth();
  const { remember } = useOperationalWorkspace();
  const { notify } = useSnackbar();
  const navigate = useNavigate();
  const { state } = useLocation();
  const queryClient = useQueryClient();
  const organizationId = activeOrganization!.organizationId;
  const canReadRoles = permissions.some((p) => ['organizations:admin', 'roles:grant', 'roles:revoke'].includes(p));
  const canRevoke = permissions.includes('roles:revoke');
  const path = `/api/v1/organizations/${organizationId}/memberships/${membershipId}`;
  const queryKey = tenantQueryKey(organizationId, 'membership-detail', membershipId);
  const query = useQuery({ queryKey, queryFn: () => api.get<MembershipResponse>(path).then((response) => response.data) });
  const membership = query.isError ? undefined : query.data;
  const [nextStatus, setNextStatus] = useState<MembershipResponse['status'] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (membership) remember('membership', { id: membership.id, label: `Usuário ${membership.userId}`, version: membership.version });
  }, [membership, remember]);

  const update = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || !membership || membership.status === 'ENCERRADO' || !nextStatus || membership.status === nextStatus) return;
    setSaving(true); setError(null);
    try {
      const { data } = await api.patch<MembershipResponse>(path, { status: nextStatus }, { headers: ifMatchHeaders(membership.version) });
      queryClient.setQueryData(queryKey, data);
      setNextStatus(null);
      notify('Estado do vínculo atualizado.', 'success');
    } catch (cause) { setError(describeError(cause)); } finally { setSaving(false); }
  };
  return <RecordDetailPage title={`Vínculo #${membershipId}`} subtitle="Consulte ou altere o estado do vínculo com a organização." onBack={() => state?.fromMembershipLookup ? navigate(-1) : navigate(membershipListPath, { replace: true })}>
    {query.isLoading && <CircularProgress size={24} />}
    {query.isError && <Alert severity="error" action={<Button onClick={() => void query.refetch()}>Tentar novamente</Button>}>{describeError(query.error)}</Alert>}
    {error && <Alert severity="error">{error}</Alert>}
    {membership && <ResourceSnapshot data={{ id: membership.id, userId: membership.userId, status: membership.status, origin: membership.origin, version: membership.version, joinedAt: membership.joinedAt }} />}
    {membership?.status === 'ENCERRADO' && <Alert severity="info">Um vínculo encerrado não pode ser reativado.</Alert>}
    {membership && membership.status !== 'ENCERRADO' && <Stack component="form" direction={{ xs: 'column', sm: 'row' }} spacing={2} onSubmit={(event) => void update(event)}>
      <TextField select label="Novo estado" value={nextStatus ?? membership.status} onChange={(event) => setNextStatus(event.target.value as MembershipResponse['status'])} fullWidth>
        <MenuItem value="ATIVO">Ativo</MenuItem>
        <MenuItem value="SUSPENSO">Suspenso</MenuItem>
        <MenuItem value="ENCERRADO">Encerrado</MenuItem>
      </TextField>
      <Button type="submit" variant="contained" disabled={saving || !nextStatus || membership.status === nextStatus} startIcon={<SaveOutlinedIcon />}>Alterar estado</Button>
    </Stack>}
    {membership && canReadRoles && (
      <MembershipRoleAssignmentsSection
        organizationId={organizationId}
        membershipId={membershipId}
        canRevoke={canRevoke}
      />
    )}
  </RecordDetailPage>;
}

const roleCodes = [
  'ADMIN_ORGANIZACAO', 'GESTOR', 'ORGANIZADOR', 'SUPERVISOR', 'OPERADOR', 'FISCAL_ACESSO', 'CAIXA_PATIO',
] as const;

const roleLabels: Record<(typeof roleCodes)[number], string> = {
  ADMIN_ORGANIZACAO: 'Administrador da organização',
  GESTOR: 'Gestor',
  ORGANIZADOR: 'Organizador',
  SUPERVISOR: 'Supervisor',
  OPERADOR: 'Operador',
  FISCAL_ACESSO: 'Fiscal de acesso',
  CAIXA_PATIO: 'Caixa do pátio',
};

function roleLabel(code: string): string {
  return roleLabels[code as keyof typeof roleLabels] ?? code;
}

function roleAssignmentsKey(organizationId: number, membershipId: number) {
  return tenantQueryKey(organizationId, 'role-assignments', membershipId);
}

function MembershipRoleAssignmentsSection({
  organizationId,
  membershipId,
  canRevoke,
}: {
  organizationId: number;
  membershipId: number;
  canRevoke: boolean;
}) {
  const queryClient = useQueryClient();
  const { notify } = useSnackbar();
  const [revoking, setRevoking] = useState<RoleAssignmentRecord | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [revokeAlert, setRevokeAlert] = useState<string | null>(null);
  const [submittingRevoke, setSubmittingRevoke] = useState(false);
  const revokeFormId = useId();

  const queryKey = roleAssignmentsKey(organizationId, membershipId);
  const assignmentsQuery = useQuery({
    queryKey,
    queryFn: () => api
      .get<RoleAssignmentRecord[]>(`/api/v1/organizations/${organizationId}/memberships/${membershipId}/role-assignments`)
      .then((response) => (Array.isArray(response.data) ? response.data : [])),
  });

  const openRevoke = (item: RoleAssignmentRecord) => {
    setRevoking(item);
    setReason('');
    setReasonError(null);
    setRevokeAlert(null);
  };

  const closeRevoke = () => {
    if (submittingRevoke) return;
    setRevoking(null);
  };

  const confirmRevoke = async (event: FormEvent) => {
    event.preventDefault();
    if (!revoking || submittingRevoke) return;
    const cleanReason = reason.trim();
    if (!cleanReason) {
      setReasonError('Informe o motivo da revogação.');
      return;
    }
    setSubmittingRevoke(true);
    setReasonError(null);
    setRevokeAlert(null);
    try {
      await api.delete(
        `/api/v1/organizations/${organizationId}/memberships/${membershipId}/role-assignments/${revoking.id}`,
        { headers: ifMatchHeaders(revoking.version), data: { reason: cleanReason } },
      );
      setRevoking(null);
      notify('Atribuição de papel revogada.', 'success');
      await queryClient.invalidateQueries({ queryKey });
    } catch (cause) {
      const fieldErrors = extractApiFieldErrors(cause);
      if (fieldErrors.reason) setReasonError(fieldErrors.reason);
      else setRevokeAlert(describeError(cause));
    } finally {
      setSubmittingRevoke(false);
    }
  };

  const items = assignmentsQuery.data ?? [];
  const activeItems = items.filter((item) => !item.revokedAt);

  return (
    <>
      <OperationCard
        title="Papéis atribuídos ao vínculo"
        description="Atribuições vigentes do usuário selecionado na organização ativa."
        error={assignmentsQuery.isError ? describeError(assignmentsQuery.error) : null}
      >
        {assignmentsQuery.isLoading ? (
          <CircularProgress size={24} />
        ) : activeItems.length === 0 ? (
          <Alert severity="info">Nenhuma atribuição de papel vigente para este vínculo.</Alert>
        ) : (
          <Stack spacing={1.5}>
            {activeItems.map((item) => (
              <Card key={item.id} variant="outlined">
                <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
                  <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1.5}>
                    <Box>
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                        <Typography variant="subtitle2" fontWeight={700}>{roleLabel(item.roleCode)}</Typography>
                        <Chip size="small" label={item.roleCode} variant="outlined" />
                        <Chip size="small" label={`Versão ${item.version}`} />
                      </Stack>
                      <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                        Concedido em {formatDateTime(item.grantedAt || item.validFrom || '')}
                        {item.validUntil ? ` · Vigente até ${formatDateTime(item.validUntil)}` : ' · Sem prazo final'}
                      </Typography>
                    </Box>
                    {canRevoke && (
                      <Button
                        variant="outlined"
                        color="error"
                        size="small"
                        aria-label={`Revogar ${roleLabel(item.roleCode)}`}
                        onClick={() => openRevoke(item)}
                      >
                        Revogar
                      </Button>
                    )}
                  </Stack>
                </CardContent>
              </Card>
            ))}
          </Stack>
        )}
      </OperationCard>
      <AppDialog
        open={!!revoking}
        onClose={closeRevoke}
        title="Revogar atribuição"
        maxWidth="sm"
        busy={submittingRevoke}
        actions={(
          <>
            <Button variant="outlined" onClick={closeRevoke} disabled={submittingRevoke}>
              Cancelar
            </Button>
            <Button form={revokeFormId} type="submit" color="error" variant="contained" disabled={submittingRevoke || !reason.trim()}>
              Confirmar revogação
            </Button>
          </>
        )}
      >
        <Stack component="form" id={revokeFormId} spacing={2} onSubmit={(e) => void confirmRevoke(e)} noValidate>
          {revoking && (
            <Typography variant="body2" color="text.secondary">
              Papel: <strong>{roleLabel(revoking.roleCode)}</strong> (versão {revoking.version})
            </Typography>
          )}
          {revokeAlert && <Alert severity="error">{revokeAlert}</Alert>}
          <TextField
            label="Motivo da revogação"
            value={reason}
            onChange={(event) => {
              setReasonError(null);
              setReason(event.target.value);
            }}
            error={Boolean(reasonError)}
            helperText={reasonError}
            inputProps={{ maxLength: 300 }}
            required
            multiline
            minRows={2}
            fullWidth
          />
        </Stack>
      </AppDialog>
    </>
  );
}

function RoleOperations({ canGrant, canRevoke }: { canGrant: boolean; canRevoke: boolean }) {
  const { activeOrganization } = useAuth();
  const queryClient = useQueryClient();
  const { notify } = useSnackbar();
  const organizationId = activeOrganization!.organizationId;
  const [membershipId, setMembershipId] = useState('');
  const [roleCode, setRoleCode] = useState<(typeof roleCodes)[number]>('OPERADOR');
  const [assignment, setAssignment] = useState<RoleAssignmentRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectedMembershipId = validMembershipId(membershipId) ? Number(membershipId) : null;

  const grant = async () => {
    if (!selectedMembershipId) return;
    setLoading(true);
    setError(null);
    try {
      const response = await api.post<RoleAssignmentRecord>(
        `/api/v1/organizations/${organizationId}/memberships/${selectedMembershipId}/role-assignments`,
        { roleCode, validFrom: null, validUntil: null },
      );
      setAssignment(response.data);
      notify('Papel concedido com sucesso.', 'success');
      await queryClient.invalidateQueries({ queryKey: roleAssignmentsKey(organizationId, selectedMembershipId) });
    } catch (cause) {
      setError(describeError(cause));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Stack spacing={2}>
      <OperationCard
        title="Selecionar vínculo"
        description="Escolha o vínculo da organização para consultar, conceder ou revogar papéis."
      >
        <OperationalReferenceSelect
          kind="memberships"
          label="Vínculo"
          value={membershipId}
          onChange={(next) => {
            setMembershipId(next);
            setAssignment(null);
            setError(null);
          }}
        />
      </OperationCard>
      {canGrant && <OperationCard
        title="Conceder papel"
        description="A permissão passa a valer na próxima ação do usuário, sem exigir novo login."
        error={error}
        result={assignment ? <ResourceSnapshot data={{ id: assignment.id, membershipId: assignment.membershipId, roleCode: assignment.roleCode, version: assignment.version, revokedAt: assignment.revokedAt }} /> : undefined}
      >
        <TextField select label="Papel" value={roleCode} onChange={(event) => setRoleCode(event.target.value as (typeof roleCodes)[number])}>
          {roleCodes.map((code) => <MenuItem key={code} value={code}>{roleLabels[code]}</MenuItem>)}
        </TextField>
        <Button variant="contained" disabled={loading || !selectedMembershipId} onClick={() => void grant()} startIcon={loading ? <CircularProgress size={18} color="inherit" /> : <AdminPanelSettingsOutlinedIcon />} sx={{ alignSelf: 'flex-start' }}>
          Conceder papel
        </Button>
      </OperationCard>}
      {selectedMembershipId !== null && (
        <MembershipRoleAssignmentsSection
          organizationId={organizationId}
          membershipId={selectedMembershipId}
          canRevoke={canRevoke}
        />
      )}
    </Stack>
  );
}

export function AdministrationPage() {
  const { activeOrganization, permissions, user } = useAuth();
  const navigate = useNavigate();
  const { membershipId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const canOrganization = permissions.includes('organizations:admin');
  const canInvite = allowsAccess(permissions, MEMBERSHIP_INVITE_ACCESS, user?.perfil);
  const canGrant = permissions.includes('roles:grant');
  const canRevoke = permissions.includes('roles:revoke');
  const available = [
    canOrganization && { id: 'organizacao', label: 'Organização', content: <OrganizationProfile /> },
    (canInvite || canOrganization) && {
      id: 'vinculos', label: 'Usuários e vínculos', content: <MembershipOperations canInvite={canInvite} canManage={canOrganization} />,
    },
    (canGrant || canRevoke) && {
      id: 'papeis', label: 'Papéis e acessos', content: <RoleOperations canGrant={canGrant} canRevoke={canRevoke} />,
    },
  ].filter(Boolean) as { id: string; label: string; content: ReactNode }[];

  const tab = available.find((item) => item.id === searchParams.get('tab')) ?? available[0];
  if (membershipId) {
    if (canOrganization && validMembershipId(membershipId)) return <MembershipDetailPage key={activeOrganization?.organizationId + ':' + membershipId} membershipId={Number(membershipId)} />;
    return <RecordDetailPage title="Vínculo indisponível" onBack={() => navigate(membershipListPath, { replace: true })}>
      <Alert severity="warning">Não foi possível abrir o vínculo com o acesso atual.</Alert>
    </RecordDetailPage>;
  }

  return (
    <Box>
      <PageHeader title="Administração" subtitle="Organização, usuários, vínculos e permissões do contexto atual." />
      <Tabs value={tab?.id ?? false} onChange={(_, value) => setSearchParams({ tab: value })} variant="scrollable"
        scrollButtons="auto" allowScrollButtonsMobile aria-label="Áreas administrativas" sx={{ mb: 2 }}>
        {available.map((item) => <Tab key={item.id} value={item.id} label={item.label} />)}
      </Tabs>
      {tab?.content ?? <Alert severity="warning">Nenhuma operação administrativa disponível.</Alert>}
    </Box>
  );
}
