import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import dayjs, { type Dayjs } from 'dayjs';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import PaidIcon from '@mui/icons-material/Paid';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import StorefrontIcon from '@mui/icons-material/Storefront';
import DesignServicesIcon from '@mui/icons-material/DesignServices';
import { api, describeError, getHttpStatus } from '../api/client';
import { ErrorState } from '../components/listing/ErrorState';
import { ListingCards } from '../components/listing/ListingCards';
import { ListingSkeleton } from '../components/listing/ListingSkeleton';
import { tenantQueryKey } from '../api/queryKeys';
import { useAuth } from '../auth/AuthContext';
import { allowsAccess, REPORTS } from '../auth/accessPolicy';
import { PageHeader } from '../components/common/PageHeader';
import { KpiCard } from '../components/common/KpiCard';
import { StatusChip } from '../components/common/StatusChip';
import { formatCurrency, formatDate, formatNumber } from '../utils/format';
import type {
  ContasAVencerResponse,
  EstoqueMinimoResponse,
  FaturamentoDiaResponse,
  MensalistasAtivosResponse,
  Titulo,
} from '../types';

const kpiGrid = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
  gap: 2,
} as const;

export function tituloOrigemLabel(origem: string): string {
  return ({
    CONTA_PAGAR: 'Conta a pagar',
    CONTA_RECEBER: 'Conta a receber',
  } as Record<string, string>)[origem] ?? origem.replace(/_/g, ' ').toLocaleLowerCase('pt-BR');
}

export function buildCsvContent(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  const escapeCell = (value: string | number | null | undefined): string => {
    const raw = value == null ? '' : String(value);
    if (/[";\r\n]/.test(raw)) return `"${raw.replace(/"/g, '""')}"`;
    return raw;
  };
  const lines = [headers.map(escapeCell).join(';'), ...rows.map((r) => r.map(escapeCell).join(';'))];
  return `\uFEFF${lines.join('\r\n')}`;
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>): void {
  const csv = buildCsvContent(headers, rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function ReportActions({ onExportCsv, exportDisabled }: { onExportCsv: () => void; exportDisabled?: boolean }) {
  return (
    <Stack direction="row" spacing={1} flexWrap="wrap">
      <Button size="small" variant="outlined" startIcon={<DownloadOutlinedIcon />} disabled={exportDisabled} onClick={onExportCsv}>
        Exportar CSV
      </Button>
      <Button size="small" variant="outlined" startIcon={<PrintOutlinedIcon />} onClick={() => window.print()}>
        Imprimir
      </Button>
    </Stack>
  );
}

function ReportError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorState message={describeError(error)} onRetry={getHttpStatus(error) === 403 ? undefined : retry} />;
}

function FaturamentoTab({ organizationId }: { organizationId: number }) {
  const [inicio, setInicio] = useState<Dayjs>(dayjs());
  const [fim, setFim] = useState<Dayjs>(dayjs());
  const invalidRange = fim.isBefore(inicio, 'day');
  const query = useQuery({
    queryKey: tenantQueryKey(organizationId, 'rel', 'faturamento', inicio.format('YYYY-MM-DD'), fim.format('YYYY-MM-DD')),
    enabled: !invalidRange,
    queryFn: () =>
      api
        .get<FaturamentoDiaResponse>('/api/relatorios/faturamento', {
          params: { inicio: inicio.format('YYYY-MM-DD'), fim: fim.format('YYYY-MM-DD') },
        })
        .then((r) => r.data),
  });
  const { data } = query;
  if (query.isError) return <ReportError error={query.error} retry={() => void query.refetch()} />;
  if (query.isPending && !invalidRange) return <ListingSkeleton />;

  const exportCsv = () => {
    if (!data) return;
    downloadCsv(
      `faturamento-${inicio.format('YYYY-MM-DD')}-a-${fim.format('YYYY-MM-DD')}.csv`,
      ['Início', 'Fim', 'Estacionamento', 'Vendas (conveniência)', 'Serviços', 'Total faturado', 'Recebimentos'],
      [[
        inicio.format('YYYY-MM-DD'),
        fim.format('YYYY-MM-DD'),
        formatCurrency(data.estacionamento),
        formatCurrency(data.vendas),
        formatCurrency(data.servicos),
        formatCurrency(data.totalFaturado),
        formatCurrency(data.recebimentos),
      ]],
    );
  };

  return (
    <Stack spacing={3}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'flex-start' }} spacing={2}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
          <DatePicker label="Início" value={inicio} onChange={(d) => d && d.isValid() && setInicio(d)} slotProps={{ textField: { size: 'small' } }} />
          <DatePicker
            label="Fim"
            value={fim}
            onChange={(d) => d && d.isValid() && setFim(d)}
            slotProps={{
              textField: {
                size: 'small',
                error: invalidRange,
                helperText: invalidRange ? 'A data final não pode ser anterior à inicial.' : undefined,
              },
            }}
          />
        </Stack>
        <ReportActions onExportCsv={exportCsv} exportDisabled={invalidRange || !data} />
      </Stack>
      {invalidRange ? (
        <Alert severity="warning">A data final não pode ser anterior à data inicial.</Alert>
      ) : (
        <Box sx={kpiGrid}>
          <KpiCard title="Estacionamento" value={formatCurrency(data?.estacionamento)} icon={<PaidIcon />} />
          <KpiCard title="Vendas (conveniência)" value={formatCurrency(data?.vendas)} icon={<StorefrontIcon />} color="secondary.main" />
          <KpiCard title="Serviços" value={formatCurrency(data?.servicos)} icon={<DesignServicesIcon />} color="info.main" />
          <KpiCard title="Total faturado" value={formatCurrency(data?.totalFaturado)} subtitle={`Recebido: ${formatCurrency(data?.recebimentos)}`} icon={<TrendingUpIcon />} color="success.main" />
        </Box>
      )}
    </Stack>
  );
}

function TitulosTable({ titulos, isMobile }: { titulos: Titulo[]; isMobile: boolean }) {
  if (titulos.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
        Nenhum título no período.
      </Typography>
    );
  }
  if (isMobile) {
    return (
      <ListingCards
        rows={titulos}
        getKey={(t) => `${t.origem}-${t.id}`}
        getTitle={(t) => t.contraparte}
        getFields={(t) => [
          { label: 'Origem', value: tituloOrigemLabel(t.origem) },
          {
            label: 'Vencimento',
            value: (
              <>
                {formatDate(t.vencimento)} {t.vencido && <Chip size="small" color="error" label="vencido" sx={{ ml: 0.5 }} />}
              </>
            ),
          },
          { label: 'Saldo', value: formatCurrency(t.saldo) },
          { label: 'Situação', value: <StatusChip status={t.situacao} /> },
        ]}
      />
    );
  }
  return (
    <TableContainer>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>Origem</TableCell>
            <TableCell>Contraparte</TableCell>
            <TableCell>Vencimento</TableCell>
            <TableCell align="right">Saldo</TableCell>
            <TableCell>Situação</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {titulos.map((t) => (
            <TableRow key={`${t.origem}-${t.id}`}>
              <TableCell>{tituloOrigemLabel(t.origem)}</TableCell>
              <TableCell>{t.contraparte}</TableCell>
              <TableCell>
                {formatDate(t.vencimento)} {t.vencido && <Chip size="small" color="error" label="vencido" sx={{ ml: 1 }} />}
              </TableCell>
              <TableCell align="right">{formatCurrency(t.saldo)}</TableCell>
              <TableCell>
                <StatusChip status={t.situacao} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

function ContasAVencerTab({ organizationId, isMobile }: { organizationId: number; isMobile: boolean }) {
  const [inicio, setInicio] = useState<Dayjs>(dayjs());
  const [fim, setFim] = useState<Dayjs>(dayjs().add(30, 'day'));
  const invalidRange = fim.isBefore(inicio, 'day');
  const query = useQuery({
    queryKey: tenantQueryKey(organizationId, 'rel', 'contas-a-vencer', inicio.format('YYYY-MM-DD'), fim.format('YYYY-MM-DD')),
    enabled: !invalidRange,
    queryFn: () =>
      api
        .get<ContasAVencerResponse>('/api/relatorios/contas-a-vencer', {
          params: { inicio: inicio.format('YYYY-MM-DD'), fim: fim.format('YYYY-MM-DD') },
        })
        .then((r) => r.data),
  });
  const { data } = query;
  if (query.isError) return <ReportError error={query.error} retry={() => void query.refetch()} />;
  if (query.isPending && !invalidRange) return <ListingSkeleton />;

  const exportCsv = () => {
    if (!data) return;
    const all = [...(data.aPagar ?? []), ...(data.aReceber ?? [])];
    downloadCsv(
      `contas-a-vencer-${inicio.format('YYYY-MM-DD')}-a-${fim.format('YYYY-MM-DD')}.csv`,
      ['Tipo', 'Contraparte', 'Vencimento', 'Vencido', 'Saldo', 'Situação'],
      all.map((t) => [
        tituloOrigemLabel(t.origem),
        t.contraparte,
        formatDate(t.vencimento),
        t.vencido ? 'Sim' : 'Não',
        formatCurrency(t.saldo),
        t.situacao,
      ]),
    );
  };

  return (
    <Stack spacing={3}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'flex-start' }} spacing={2}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
          <DatePicker label="Início" value={inicio} onChange={(d) => d && d.isValid() && setInicio(d)} slotProps={{ textField: { size: 'small' } }} />
          <DatePicker
            label="Fim"
            value={fim}
            onChange={(d) => d && d.isValid() && setFim(d)}
            slotProps={{
              textField: {
                size: 'small',
                error: invalidRange,
                helperText: invalidRange ? 'A data final não pode ser anterior à inicial.' : undefined,
              },
            }}
          />
        </Stack>
        <ReportActions onExportCsv={exportCsv} exportDisabled={invalidRange || !data} />
      </Stack>
      {invalidRange ? (
        <Alert severity="warning">A data final não pode ser anterior à data inicial.</Alert>
      ) : (
        <>
          <Box sx={kpiGrid}>
            <KpiCard title="A pagar" value={formatCurrency(data?.totalAPagar)} subtitle={`Vencido: ${formatCurrency(data?.vencidoAPagar)}`} icon={<PaidIcon />} color="error.main" />
            <KpiCard title="A receber" value={formatCurrency(data?.totalAReceber)} subtitle={`Vencido: ${formatCurrency(data?.vencidoAReceber)}`} icon={<TrendingUpIcon />} color="success.main" />
          </Box>
          <Card>
            <CardContent>
              <Typography variant="subtitle1" sx={{ mb: 1 }}>
                Contas a pagar
              </Typography>
              <TitulosTable titulos={data?.aPagar ?? []} isMobile={isMobile} />
            </CardContent>
          </Card>
          <Card>
            <CardContent>
              <Typography variant="subtitle1" sx={{ mb: 1 }}>
                Contas a receber
              </Typography>
              <TitulosTable titulos={data?.aReceber ?? []} isMobile={isMobile} />
            </CardContent>
          </Card>
        </>
      )}
    </Stack>
  );
}

function EstoqueTab({ organizationId, isMobile }: { organizationId: number; isMobile: boolean }) {
  const query = useQuery({
    queryKey: tenantQueryKey(organizationId, 'rel', 'estoque'),
    queryFn: () => api.get<EstoqueMinimoResponse>('/api/relatorios/estoque-minimo').then((r) => r.data),
  });
  const { data } = query;
  if (query.isLoading) return <ListingSkeleton />;
  if (query.isError) return <ReportError error={query.error} retry={() => void query.refetch()} />;
  const itens = data?.itens ?? [];

  const exportCsv = () => {
    downloadCsv(
      'estoque-minimo.csv',
      ['Produto', 'Marca', 'Categoria', 'Estoque', 'Mínimo'],
      itens.map((it) => [
        it.produto,
        it.marca,
        it.categoria || '—',
        formatNumber(it.quantidade, 0, 6),
        formatNumber(it.quantidadeMinima, 0, 6),
      ]),
    );
  };

  return (
    <Stack spacing={2}>
      <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
        <ReportActions onExportCsv={exportCsv} exportDisabled={!data} />
      </Box>
      <Card>
        <CardContent>
          <Typography variant="subtitle1" sx={{ mb: 1 }}>
            {data?.total ?? 0} produto(s) no/abaixo do mínimo
          </Typography>
          {itens.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
              Estoque saudável.
            </Typography>
          ) : isMobile ? (
            <ListingCards
              rows={itens}
              getKey={(it) => it.produtoId}
              getTitle={(it) => it.produto}
              getFields={(it) => [
                { label: 'Marca', value: it.marca },
                { label: 'Categoria', value: it.categoria || '—' },
                { label: 'Estoque', value: formatNumber(it.quantidade, 0, 6) },
                { label: 'Mínimo', value: formatNumber(it.quantidadeMinima, 0, 6) },
              ]}
            />
          ) : (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Produto</TableCell>
                    <TableCell>Marca</TableCell>
                    <TableCell>Categoria</TableCell>
                    <TableCell align="right">Estoque</TableCell>
                    <TableCell align="right">Mínimo</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {itens.map((it) => (
                    <TableRow key={it.produtoId}>
                      <TableCell>{it.produto}</TableCell>
                      <TableCell>{it.marca}</TableCell>
                      <TableCell>{it.categoria || '—'}</TableCell>
                      <TableCell align="right">{formatNumber(it.quantidade, 0, 6)}</TableCell>
                      <TableCell align="right">{formatNumber(it.quantidadeMinima, 0, 6)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </CardContent>
      </Card>
    </Stack>
  );
}

function MensalistasTab({ organizationId, isMobile }: { organizationId: number; isMobile: boolean }) {
  const query = useQuery({
    queryKey: tenantQueryKey(organizationId, 'rel', 'mensalistas'),
    queryFn: () => api.get<MensalistasAtivosResponse>('/api/relatorios/mensalistas-ativos').then((r) => r.data),
  });
  const { data } = query;
  if (query.isError) return <ReportError error={query.error} retry={() => void query.refetch()} />;
  if (query.isPending) return <ListingSkeleton />;
  const itens = data?.itens ?? [];

  const exportCsv = () => {
    downloadCsv(
      'mensalistas-ativos.csv',
      ['Cliente', 'Veículo', 'Modelo', 'Mensalidade', 'Início'],
      itens.map((it) => [
        it.cliente,
        it.placa,
        it.modelo || '—',
        formatCurrency(it.valorMensal),
        formatDate(it.dataInicio),
      ]),
    );
  };

  return (
    <Stack spacing={3}>
      <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
        <ReportActions onExportCsv={exportCsv} exportDisabled={!data} />
      </Box>
      <Box sx={kpiGrid}>
        <KpiCard title="Mensalistas ativos" value={data?.total ?? '—'} icon={<TrendingUpIcon />} />
        <KpiCard title="Receita recorrente" value={formatCurrency(data?.receitaMensalRecorrente)} icon={<PaidIcon />} color="success.main" />
      </Box>
      <Card>
        <CardContent>
          {itens.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
              Nenhum mensalista ativo.
            </Typography>
          ) : isMobile ? (
            <ListingCards
              rows={itens}
              getKey={(it) => it.mensalistaId}
              getTitle={(it) => it.cliente}
              getFields={(it) => [
                { label: 'Veículo', value: it.placa },
                { label: 'Modelo', value: it.modelo || '—' },
                { label: 'Mensalidade', value: formatCurrency(it.valorMensal) },
                { label: 'Início', value: formatDate(it.dataInicio) },
              ]}
            />
          ) : (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Cliente</TableCell>
                    <TableCell>Veículo</TableCell>
                    <TableCell>Modelo</TableCell>
                    <TableCell align="right">Mensalidade</TableCell>
                    <TableCell>Início</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {itens.map((it) => (
                    <TableRow key={it.mensalistaId}>
                      <TableCell>{it.cliente}</TableCell>
                      <TableCell>{it.placa}</TableCell>
                      <TableCell>{it.modelo || '—'}</TableCell>
                      <TableCell align="right">{formatCurrency(it.valorMensal)}</TableCell>
                      <TableCell>{formatDate(it.dataInicio)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </CardContent>
      </Card>
    </Stack>
  );
}

export function RelatoriosPage() {
  const [params, setParams] = useSearchParams();
  const { activeOrganization, permissions } = useAuth();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  void useQueryClient;
  const tabs = REPORTS.filter((report) => allowsAccess(permissions, report));
  const tab = tabs.find(({ id }) => id === params.get('tab'))?.id ?? tabs[0]?.id;
  if (!tab || !activeOrganization) return null;
  const organizationId = activeOrganization.organizationId;
  const panels: Record<typeof tab, ReactNode> = {
    faturamento: <FaturamentoTab organizationId={organizationId} />,
    contas: <ContasAVencerTab organizationId={organizationId} isMobile={isMobile} />,
    estoque: <EstoqueTab organizationId={organizationId} isMobile={isMobile} />,
    mensalistas: <MensalistasTab organizationId={organizationId} isMobile={isMobile} />,
  };
  return (
    <Box>
      <PageHeader title="Relatórios" subtitle="Consultas gerenciais consolidadas." />
      <Tabs value={tab} onChange={(_, v) => setParams((current) => {
        const next = new URLSearchParams(current); next.set('tab', v); return next;
      })} variant="scrollable" scrollButtons="auto" aria-label="Relatórios disponíveis">
        {tabs.map(({ id, label }) => <Tab key={id} id={`report-tab-${id}`} aria-controls={`report-panel-${id}`} value={id} label={label} />)}
      </Tabs>
      <Box key={tab} role="tabpanel" id={`report-panel-${tab}`} aria-labelledby={`report-tab-${tab}`} sx={{ pt: 3 }}>{panels[tab]}</Box>
    </Box>
  );
}
