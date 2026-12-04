import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import ArrowBackOutlinedIcon from '@mui/icons-material/ArrowBackOutlined';
import ArrowForwardOutlinedIcon from '@mui/icons-material/ArrowForwardOutlined';
import SearchOutlinedIcon from '@mui/icons-material/SearchOutlined';
import { api, describeError } from '../api/client';
import { tenantQueryKey } from '../api/queryKeys';
import { useAuth } from '../auth/AuthContext';
import { PageHeader } from '../components/common/PageHeader';
import { StatusChip } from '../components/common/StatusChip';
import { EmptyState } from '../components/listing/EmptyState';
import { ErrorState } from '../components/listing/ErrorState';
import { ListingCards } from '../components/listing/ListingCards';
import { ListingSkeleton } from '../components/listing/ListingSkeleton';
import { formatDateTime } from '../utils/format';
import { OperationalReferenceSelect } from '../components/enterprise/OperationalReferenceSelect';
import { accessReasonLabel } from '../features/access/accessLabels';

interface AccessAttempt {
  id: number;
  eventId: number;
  parkingFacilityId: number;
  actorId: number;
  credentialId?: number;
  operation: 'VALIDACAO' | 'CHECKIN' | 'CHECKOUT';
  direction?: string;
  readSource: string;
  lane: string;
  decision: 'AUTORIZADA' | 'RECUSADA';
  reasonCode: string;
  resultingOccupancy?: number;
  receivedAt: string;
  decidedAt: string;
}

interface AccessAttemptPage {
  items: AccessAttempt[];
  nextCursor?: number;
  hasMore: boolean;
}

interface Filters {
  eventId: string;
  decision: string;
  reason: string;
}

const reasons = [
  'AUTORIZADA',
  'CREDENCIAL_INVALIDA',
  'CREDENCIAL_INATIVA',
  'FORA_DA_JANELA',
  'EVENTO_FORA_DE_OPERACAO',
  'PATIO_INCORRETO',
  'ENTRADA_DUPLICADA',
  'PATIO_LOTADO',
  'PRESENCA_INEXISTENTE',
  'SAIDA_DUPLICADA',
];

const emptyFilters: Filters = { eventId: '', decision: '', reason: '' };

const operationLabels: Record<AccessAttempt['operation'], string> = {
  VALIDACAO: 'Validação',
  CHECKIN: 'Entrada',
  CHECKOUT: 'Saída',
};

export function AccessAttemptsPage() {
  const { activeOrganization, permissions } = useAuth();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [draft, setDraft] = useState<Filters>(emptyFilters);
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [cursorHistory, setCursorHistory] = useState<(number | null)[]>([null]);
  const cursor = cursorHistory[cursorHistory.length - 1] ?? null;
  const canRead = permissions.includes('audit:read');

  const query = useQuery({
    queryKey: tenantQueryKey(activeOrganization?.organizationId, 'access-attempts', cursor, filters),
    enabled: canRead && !!activeOrganization,
    queryFn: () => api.get<AccessAttemptPage>('/api/v1/access-attempts', {
      params: {
        cursor: cursor ?? undefined,
        eventId: filters.eventId ? Number(filters.eventId) : undefined,
        decision: filters.decision || undefined,
        reason: filters.reason || undefined,
        limit: 50,
      },
    }).then((response) => response.data),
  });

  if (!canRead) {
    return <Alert severity="warning">Seu contexto não possui permissão de auditoria.</Alert>;
  }

  const applyFilters = (event: FormEvent) => {
    event.preventDefault();
    setFilters(draft);
    setCursorHistory([null]);
  };

  return (
    <Box>
      <PageHeader
        title="Tentativas de acesso"
        subtitle="Feed auditável do tenant ativo, sem exposição do token ou hash do QR."
        count={query.data?.items.length}
      />

      <Card sx={{ mb: 2 }}>
        <CardContent>
          <Box component="form" onSubmit={applyFilters}>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <OperationalReferenceSelect kind="audit-events" label="Evento" value={draft.eventId} onChange={(eventId) => setDraft({ ...draft, eventId })} required={false} />
              <TextField
                select
                label="Decisão"
                value={draft.decision}
                onChange={(event) => setDraft({ ...draft, decision: event.target.value })}
                fullWidth
              >
                <MenuItem value="">Todas</MenuItem>
                <MenuItem value="AUTORIZADA">Autorizada</MenuItem>
                <MenuItem value="RECUSADA">Recusada</MenuItem>
              </TextField>
              <TextField
                select
                label="Motivo"
                value={draft.reason}
                onChange={(event) => setDraft({ ...draft, reason: event.target.value })}
                fullWidth
              >
                <MenuItem value="">Todos</MenuItem>
                {reasons.map((reason) => (
                  <MenuItem key={reason} value={reason}>{accessReasonLabel(reason)}</MenuItem>
                ))}
              </TextField>
              <Button type="submit" variant="contained" startIcon={<SearchOutlinedIcon />}>
                Filtrar
              </Button>
            </Stack>
          </Box>
        </CardContent>
      </Card>

      {query.isError && <Box sx={{ mb: 2 }}><ErrorState message={describeError(query.error)} onRetry={() => void query.refetch()} /></Box>}
      {query.isLoading ? (
        <ListingSkeleton />
      ) : (query.data?.items.length === 0 ? (
        <EmptyState title="Nenhuma tentativa encontrada" description="Ajuste os filtros de evento, decisão ou motivo." />
      ) : (
        <>
          {isMobile && (
            <ListingCards
              rows={query.data?.items ?? []}
              getKey={(attempt) => attempt.id}
              getTitle={(attempt) => `${operationLabels[attempt.operation]} · #${attempt.id}`}
              getFields={(attempt) => [
                { label: 'Decisão', value: <StatusChip status={attempt.decision} /> },
                { label: 'Motivo', value: accessReasonLabel(attempt.reasonCode) },
                { label: 'Evento / Pátio', value: `${attempt.eventId} / ${attempt.parkingFacilityId}` },
                { label: 'Faixa', value: attempt.lane },
                { label: 'Credencial', value: attempt.credentialId ?? '—' },
                { label: 'Decidida em', value: formatDateTime(attempt.decidedAt) },
              ]}
            />
          )}
          <Card sx={{ display: { xs: 'none', md: 'block' } }}>
            <TableContainer>
              <Table size="small" aria-label="Tentativas de acesso">
                <TableHead>
                  <TableRow>
                    <TableCell>ID</TableCell>
                    <TableCell>Decisão</TableCell>
                    <TableCell>Operação</TableCell>
                    <TableCell>Motivo</TableCell>
                    <TableCell>Evento / Pátio</TableCell>
                    <TableCell>Faixa</TableCell>
                    <TableCell>Credencial</TableCell>
                    <TableCell>Decidida em</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {(query.data?.items ?? []).map((attempt) => (
                    <TableRow key={attempt.id} hover>
                      <TableCell>{attempt.id}</TableCell>
                      <TableCell><StatusChip status={attempt.decision} /></TableCell>
                      <TableCell>{operationLabels[attempt.operation]}</TableCell>
                      <TableCell>{accessReasonLabel(attempt.reasonCode)}</TableCell>
                      <TableCell>{attempt.eventId} / {attempt.parkingFacilityId}</TableCell>
                      <TableCell>{attempt.lane}</TableCell>
                      <TableCell>{attempt.credentialId ?? '—'}</TableCell>
                      <TableCell>{formatDateTime(attempt.decidedAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Card>
          <Card sx={{ mt: { xs: 2, md: 0 }, borderTopLeftRadius: { md: 0 }, borderTopRightRadius: { md: 0 } }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ p: 2 }}>
              <Button
                startIcon={<ArrowBackOutlinedIcon />}
                disabled={cursorHistory.length === 1 || query.isFetching}
                onClick={() => setCursorHistory((history) => history.slice(0, -1))}
              >
                Anterior
              </Button>
              <Typography variant="body2" color="text.secondary">
                {query.isFetching ? 'Atualizando…' : `${query.data?.items.length ?? 0} registros nesta página`}
              </Typography>
              <Button
                endIcon={<ArrowForwardOutlinedIcon />}
                disabled={!query.data?.hasMore || !query.data.nextCursor || query.isFetching}
                onClick={() => query.data?.nextCursor
                  && setCursorHistory((history) => [...history, query.data!.nextCursor!])}
              >
                Próxima
              </Button>
            </Stack>
          </Card>
        </>
      ))}
    </Box>
  );
}
