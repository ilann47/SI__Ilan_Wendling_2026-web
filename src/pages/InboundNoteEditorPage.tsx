import AddIcon from '@mui/icons-material/Add';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Card,
  Chip,
  Divider,
  IconButton,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FormProvider, useFieldArray, useForm, useFormContext, useWatch } from 'react-hook-form';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { describeError } from '../api/client';
import {
  buildNotaEntradaPayload,
  canCorrectRejectedCreate,
  inboundNotesApi,
  inboundNoteVersion,
  itemSubtotal,
  noteTotals,
} from '../api/inboundNotes';
import { tenantQueryKey } from '../api/queryKeys';
import { useAuth } from '../auth/AuthContext';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { hasResourceActionPermission } from '../components/crud/resourceConfig';
import { FieldRenderer } from '../components/form/FieldRenderer';
import { defaultValueFor, type FieldConfig } from '../components/form/fieldConfig';
import { InboundNoteReview } from '../components/inboundNotes/InboundNoteReview';
import { ErrorState } from '../components/listing/ErrorState';
import { ListingSkeleton } from '../components/listing/ListingSkeleton';
import { useSnackbar } from '../components/SnackbarProvider';
import { useManagedFormBlocker } from '../context/formNavigationCore';
import { notaEntradaConfig } from '../resources/fiscal';
import { tipoFreteOptions } from '../resources/options';
import type { NotaEntradaRequest, NotaEntradaResponse } from '../types';
import { formatCurrencyMicros } from '../utils/format';
import { applyApiFieldErrors } from '../utils/formValidation';

type Values = Record<string, unknown>;
interface CreateAttempt { key: string; body: NotaEntradaRequest }

const round6 = (value: number) => Number(value.toFixed(6));

function formatTaxId(raw: unknown): string {
  const digits = typeof raw === 'string' ? raw.replace(/\D/g, '') : '';
  if (digits.length === 11) {
    return digits.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  }
  if (digits.length === 14) {
    return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  }
  return typeof raw === 'string' ? raw : '';
}

const initialValues = (): Values => ({
  numero: '',
  serie: '',
  modelo: '',
  fornecedorId: '',
  _fornecedorDocumento: '',
  dataEmissao: '',
  dataChegada: '',
  tipoFrete: 'CIF',
  localEstoqueId: '',
  condicaoPagamentoId: '',
  transportadoraId: '',
  valorFrete: 0,
  valorSeguro: 0,
  outrasDespesas: 0,
  valorDesconto: 0,
  observacao: '',
  observacaoInterna: '',
  itens: [],
});

export function inboundNoteFormValues(note: NotaEntradaResponse): Values {
  return {
    ...initialValues(),
    ...note,
    itens: note.itens.map((item) => ({
      produtoId: item.produtoId,
      quantidade: item.quantidade,
      // O valor monetário registrado é canônico; _discountSource='amount' exibe
      // o percentual na tela sem enviar os dois campos ao mesmo tempo.
      valorUnitario: item.valorUnitario,
      valorDesconto: item.valorDesconto,
      percentualDesconto: item.percentualDesconto ? round6(item.percentualDesconto) : '',
      _discountSource: 'amount',
      unidadeMedida: item.unidadeMedida ?? '',
    })),
  };
}

const requiredTrimmedText = (value: unknown) => (
  typeof value === 'string' && value.trim().length > 0 ? true : 'Campo obrigatório'
);

const hasNoteIdentity = (values: Values) => ['numero', 'serie', 'modelo']
  .every((key) => typeof values[key] === 'string' && String(values[key]).trim().length > 0);

function syncDiscountOnBaseChange(
  helpers: { getValues: (name: string) => unknown; setValue: (name: string, value: unknown) => void },
  prefix: string,
  nextQty?: unknown,
  nextUnit?: unknown,
) {
  const qty = Number(nextQty !== undefined ? nextQty : helpers.getValues(`${prefix}quantidade`));
  const unit = Number(nextUnit !== undefined ? nextUnit : helpers.getValues(`${prefix}valorUnitario`));
  const bruto = Number.isFinite(qty) && qty > 0 && Number.isFinite(unit) && unit > 0 ? qty * unit : 0;
  const source = helpers.getValues(`${prefix}_discountSource`);
  if (source === 'percent') {
    const pct = Number(helpers.getValues(`${prefix}percentualDesconto`));
    if (bruto > 0 && Number.isFinite(pct) && pct > 0) {
      helpers.setValue(`${prefix}valorDesconto`, round6((bruto * pct) / 100));
    } else if (bruto === 0) {
      helpers.setValue(`${prefix}valorDesconto`, 0);
    }
  } else {
    const amount = Number(helpers.getValues(`${prefix}valorDesconto`));
    if (bruto > 0 && Number.isFinite(amount) && amount > 0) {
      helpers.setValue(`${prefix}percentualDesconto`, round6((amount / bruto) * 100));
    } else {
      helpers.setValue(`${prefix}percentualDesconto`, '');
    }
  }
}

const itemSubFields: FieldConfig[] = [
  {
    name: 'produtoId',
    label: 'Produto',
    type: 'reference',
    required: true,
    reference: {
      basePath: '/api/produtos',
      labelField: 'nome',
      params: { ativo: true },
      readPermissions: ['catalog:read'],
      inheritFields: { unidadeMedidaSigla: 'unidadeMedida' },
    },
  },
  { name: 'unidadeMedida', label: 'Unidade', type: 'text', disabled: true },
  {
    name: 'quantidade',
    label: 'Quantidade',
    type: 'number',
    required: true,
    min: 0.000001,
    step: 0.000001,
    onValueChange: (val, helpers, prefix) => syncDiscountOnBaseChange(helpers, prefix, val, undefined),
  },
  {
    name: 'valorUnitario',
    label: 'Valor unitário',
    type: 'money',
    step: 0.000001,
    required: true,
    onValueChange: (val, helpers, prefix) => syncDiscountOnBaseChange(helpers, prefix, undefined, val),
  },
  {
    name: 'valorDesconto',
    label: 'Desconto do item',
    type: 'money',
    step: 0.000001,
    onValueChange: (val, helpers, prefix) => {
      helpers.setValue(`${prefix}_discountSource`, 'amount');
      const amount = Number(val);
      if (val === undefined || val === '' || !Number.isFinite(amount) || amount <= 0) {
        helpers.setValue(`${prefix}percentualDesconto`, '');
        return;
      }
      const qty = Number(helpers.getValues(`${prefix}quantidade`));
      const unit = Number(helpers.getValues(`${prefix}valorUnitario`));
      const bruto = Number.isFinite(qty) && qty > 0 && Number.isFinite(unit) && unit > 0 ? qty * unit : 0;
      if (bruto > 0) {
        helpers.setValue(`${prefix}percentualDesconto`, round6((amount / bruto) * 100));
      }
    },
  },
  {
    name: 'percentualDesconto',
    label: 'Desconto (%)',
    type: 'percent',
    step: 0.000001,
    onValueChange: (val, helpers, prefix) => {
      helpers.setValue(`${prefix}_discountSource`, 'percent');
      const pct = Number(val);
      if (val === undefined || val === '' || !Number.isFinite(pct) || pct <= 0) {
        helpers.setValue(`${prefix}valorDesconto`, 0);
        return;
      }
      const qty = Number(helpers.getValues(`${prefix}quantidade`));
      const unit = Number(helpers.getValues(`${prefix}valorUnitario`));
      const bruto = Number.isFinite(qty) && qty > 0 && Number.isFinite(unit) && unit > 0 ? qty * unit : 0;
      if (bruto > 0) {
        helpers.setValue(`${prefix}valorDesconto`, round6((bruto * pct) / 100));
      }
    },
  },
];

const serieField: FieldConfig = {
  name: 'serie', label: 'Série', type: 'text', required: true, maxLength: 10, validate: requiredTrimmedText,
};
const numeroField: FieldConfig = {
  name: 'numero', label: 'Número da nota', type: 'text', required: true, maxLength: 20, validate: requiredTrimmedText,
};
const modeloField: FieldConfig = {
  name: 'modelo', label: 'Modelo', type: 'text', required: true, maxLength: 10, validate: requiredTrimmedText,
};
const dataEmissaoField: FieldConfig = {
  name: 'dataEmissao',
  label: 'Emissão',
  type: 'date',
  required: true,
  disableFuture: true,
  validate: (value) => (
    typeof value === 'string' && value > dayjs().format('YYYY-MM-DD')
      ? 'A data de emissão não pode ser futura.'
      : true
  ),
};
const dataChegadaField: FieldConfig = {
  name: 'dataChegada',
  label: 'Chegada',
  type: 'date',
  disableFuture: true,
  minDateField: 'dataEmissao',
  dependsOn: ['dataEmissao'],
  validate: (value, allValues) => {
    if (typeof value !== 'string' || !value) return true;
    if (value > dayjs().format('YYYY-MM-DD')) return 'A data de chegada não pode ser futura.';
    const emissao = typeof allValues.dataEmissao === 'string' ? allValues.dataEmissao : '';
    if (emissao && value < emissao) return 'A chegada não pode ser anterior à emissão.';
    return true;
  },
};
const fornecedorField: FieldConfig = {
  name: 'fornecedorId',
  label: 'Fornecedor',
  type: 'reference',
  required: true,
  reference: {
    basePath: '/api/fornecedores',
    labelField: 'nome',
    secondaryField: 'documento',
    params: { ativo: true },
    readPermissions: ['suppliers:read'],
    inheritFields: {
      documento: '_fornecedorDocumento',
      condicaoPagamentoId: 'condicaoPagamentoId',
      transportadoraId: 'transportadoraId',
    },
  },
};
const localEstoqueField: FieldConfig = {
  name: 'localEstoqueId',
  label: 'Local de estoque',
  type: 'reference',
  required: true,
  reference: { basePath: '/api/v1/stock-locations', labelField: 'nome', params: { ativo: true }, readPermissions: ['stock:read'] },
};
const tipoFreteField: FieldConfig = {
  name: 'tipoFrete', label: 'Responsável pelo frete', type: 'select', required: true, options: tipoFreteOptions,
};
const transportadoraField: FieldConfig = {
  name: 'transportadoraId',
  label: 'Transportadora',
  type: 'reference',
  reference: { basePath: '/api/transportadoras', labelField: 'nome', params: { ativo: true }, readPermissions: ['logistics:read'] },
};
const condicaoPagamentoField: FieldConfig = {
  name: 'condicaoPagamentoId',
  label: 'Condição de pagamento',
  type: 'reference',
  reference: { basePath: '/api/condicoes-pagamento', labelField: 'nome', params: { ativo: true }, readPermissions: ['payments:read'] },
};
const valorFreteField: FieldConfig = { name: 'valorFrete', label: 'Frete', type: 'money', step: 0.000001 };
const valorSeguroField: FieldConfig = { name: 'valorSeguro', label: 'Seguro', type: 'money', step: 0.000001 };
const outrasDespesasField: FieldConfig = { name: 'outrasDespesas', label: 'Outras despesas', type: 'money', step: 0.000001 };
const valorDescontoField: FieldConfig = { name: 'valorDesconto', label: 'Desconto geral', type: 'money', step: 0.000001 };
const observacaoField: FieldConfig = { name: 'observacao', label: 'Observação', type: 'textarea' };
const observacaoInternaField: FieldConfig = { name: 'observacaoInterna', label: 'Observação interna', type: 'textarea' };

const allEditableFieldNames = [
  'fornecedorId', 'numero', 'serie', 'modelo', 'dataEmissao', 'dataChegada',
  'localEstoqueId', 'tipoFrete', 'condicaoPagamentoId', 'transportadoraId',
  'itens', 'valorFrete', 'valorSeguro', 'outrasDespesas', 'valorDesconto',
  'observacao', 'observacaoInterna',
];

interface LivePreviewCandidate {
  body: NotaEntradaRequest | null;
  fingerprint: string;
  hint: string | null;
}

function buildLivePreviewCandidate(values: Values): LivePreviewCandidate {
  const fingerprint = JSON.stringify(values);
  if (!hasNoteIdentity(values)) {
    return { body: null, fingerprint, hint: null };
  }
  const today = dayjs().format('YYYY-MM-DD');
  const emissao = typeof values.dataEmissao === 'string' ? values.dataEmissao.trim() : '';
  const chegada = typeof values.dataChegada === 'string' ? values.dataChegada.trim() : '';
  if (emissao && emissao > today) {
    return { body: null, fingerprint, hint: 'Corrija a data de emissão (não pode ser futura) para calcular a conferência.' };
  }
  if (chegada && chegada > today) {
    return { body: null, fingerprint, hint: 'Corrija a data de chegada (não pode ser futura) para calcular a conferência.' };
  }
  if (emissao && chegada && chegada < emissao) {
    return { body: null, fingerprint, hint: 'Corrija a data de chegada (não pode ser anterior à emissão) para calcular a conferência.' };
  }
  try {
    return { body: buildNotaEntradaPayload(values), fingerprint, hint: null };
  } catch {
    return {
      body: null,
      fingerprint,
      hint: 'Selecione o fornecedor, o local de estoque e inclua ao menos um item com quantidade e valor unitário para calcular rateios, custo médio e parcelas.',
    };
  }
}

function computePartialTotals(values: Values) {
  try {
    const rawItems = Array.isArray(values.itens) ? values.itens as Array<Record<string, unknown>> : [];
    const validItems = rawItems
      .map((item) => ({
        quantidade: Number(item.quantidade ?? 0),
        valorUnitario: Number(item.valorUnitario ?? 0),
        valorDesconto: Number(item.valorDesconto ?? 0),
      }))
      .filter((item) => Number.isFinite(item.quantidade) && item.quantidade > 0 && Number.isFinite(item.valorUnitario) && item.valorUnitario >= 0);
    return noteTotals({
      itens: validItems,
      valorFrete: Number(values.valorFrete ?? 0) || 0,
      valorSeguro: Number(values.valorSeguro ?? 0) || 0,
      outrasDespesas: Number(values.outrasDespesas ?? 0) || 0,
      valorDesconto: Number(values.valorDesconto ?? 0) || 0,
    });
  } catch {
    return { produtos: 0, total: 0 };
  }
}

function computeRowSubtotal(row: Record<string, unknown> | undefined): number {
  if (!row) return 0;
  try {
    const quantidade = Number(row.quantidade ?? 0);
    const valorUnitario = Number(row.valorUnitario ?? 0);
    if (!Number.isFinite(quantidade) || quantidade <= 0 || !Number.isFinite(valorUnitario) || valorUnitario < 0) return 0;
    const percentual = Number(row.percentualDesconto ?? 0);
    const bruto = quantidade * valorUnitario;
    const descontoInformado = row.valorDesconto !== '' && row.valorDesconto != null
      ? Number(row.valorDesconto)
      : Number.isFinite(percentual) && percentual > 0
        ? (bruto * percentual) / 100
        : 0;
    return itemSubtotal({
      quantidade,
      valorUnitario,
      valorDesconto: Number.isFinite(descontoInformado) && descontoInformado > 0 ? descontoInformado : 0,
    });
  } catch {
    return 0;
  }
}

function BlingSectionTitle({ children, action }: { children: string; action?: React.ReactNode }) {
  return (
    <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.5 }}>
      <Typography component="h2" variant="subtitle1" fontWeight={700} color="text.primary">
        {children}
      </Typography>
      {action}
    </Stack>
  );
}

function ReadOnlyTotalBox({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <Box>
      <Typography variant="caption" color={highlight ? 'primary.main' : 'text.secondary'} fontWeight={highlight ? 700 : 500} sx={{ display: 'block', mb: 0.5 }}>
        {label}
      </Typography>
      <Paper
        variant="outlined"
        sx={{
          px: 1.5,
          height: 40,
          display: 'flex',
          alignItems: 'center',
          bgcolor: 'action.hover',
          borderColor: highlight ? 'primary.main' : 'divider',
        }}
      >
        <Typography variant="body2" fontWeight={highlight ? 800 : 700} color={highlight ? 'primary.main' : 'text.primary'} noWrap>
          {value}
        </Typography>
      </Paper>
    </Box>
  );
}

function BlingItemsSection({ disabled }: { disabled: boolean }) {
  const { control } = useFormContext();
  const { fields, append, remove } = useFieldArray({ control, name: 'itens' });
  const watchedItems = useWatch({ control, name: 'itens' }) as Array<Record<string, unknown>> | undefined;

  const emptyRow = () => {
    const row: Record<string, unknown> = {};
    for (const sf of itemSubFields) row[sf.name] = defaultValueFor(sf);
    return row;
  };

  return (
    <Box>
      <BlingSectionTitle
        action={(
          <Button
            size="small"
            variant="outlined"
            startIcon={<AddIcon />}
            disabled={disabled}
            onClick={() => append(emptyRow())}
          >
            Adicionar
          </Button>
        )}
      >
        Itens da nota fiscal
      </BlingSectionTitle>

      {fields.length === 0 ? (
        <Paper
          variant="outlined"
          sx={{
            p: 2.5,
            textAlign: 'center',
            bgcolor: 'action.hover',
            borderStyle: 'dashed',
          }}
        >
          <Typography variant="body2" color="text.secondary">
            Nenhum item incluído na nota. Clique em <strong>+ Adicionar</strong> para lançar os produtos recebidos.
          </Typography>
        </Paper>
      ) : (
        <Stack spacing={1}>
          {fields.map((row, index) => {
            const subtotal = computeRowSubtotal(watchedItems?.[index]);
            return (
              <Paper key={row.id} variant="outlined" sx={{ p: 1.5, bgcolor: 'background.paper' }}>
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: {
                      xs: '1fr',
                      sm: 'repeat(6, minmax(0, 1fr))',
                      lg: '32px minmax(200px, 2.8fr) 82px minmax(105px, 1.2fr) minmax(120px, 1.4fr) minmax(115px, 1.3fr) minmax(100px, 1.1fr) minmax(115px, 1.2fr) 36px',
                    },
                    gap: 1.25,
                    alignItems: 'start',
                  }}
                >
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    fontWeight={700}
                    sx={{ display: { xs: 'none', lg: 'flex' }, height: 40, mt: '22px', alignItems: 'center', justifyContent: 'center' }}
                  >
                    {index + 1}
                  </Typography>
                  {itemSubFields.map((sf) => (
                    <Box key={sf.name} sx={{ gridColumn: { sm: sf.name === 'produtoId' ? 'span 4' : 'span 2', lg: 'span 1' }, minWidth: 0 }}>
                      <FieldRenderer
                        field={{ ...sf, disabled: disabled || sf.disabled }}
                        namePrefix={`itens.${index}.`}
                        dense
                      />
                    </Box>
                  ))}
                  <Box sx={{ gridColumn: { sm: 'span 2', lg: 'span 1' }, pt: { lg: '2px' } }}>
                    <ReadOnlyTotalBox label="Subtotal" value={formatCurrencyMicros(subtotal)} />
                  </Box>
                  <Box sx={{ display: 'flex', justifyContent: 'flex-end', pt: { xs: 0, lg: '24px' } }}>
                    <IconButton
                      size="small"
                      color="error"
                      disabled={disabled}
                      onClick={() => remove(index)}
                      aria-label={`Remover item ${index + 1}`}
                    >
                      <DeleteOutlineIcon fontSize="small" />
                    </IconButton>
                  </Box>
                </Box>
              </Paper>
            );
          })}
        </Stack>
      )}
    </Box>
  );
}

export function InboundNoteEditorPage() {
  const { activeOrganization, permissions } = useAuth();
  const { id } = useParams();
  if (!activeOrganization || !hasResourceActionPermission(notaEntradaConfig, 'create', permissions)) {
    return <Alert severity="warning">Criar ou editar notas exige gestão fiscal e leitura de fornecedores, catálogo e estoque.</Alert>;
  }
  return <InboundNoteEditor key={`${activeOrganization.organizationId}:${id ?? 'nova'}`} org={activeOrganization.organizationId} />;
}

function InboundNoteEditor({ org }: { org: number }) {
  const { id } = useParams();
  const requestedId = Number(id);
  const navigate = useNavigate();
  const { user } = useAuth();
  const { notify } = useSnackbar();
  const client = useQueryClient();
  const form = useForm<Values>({ defaultValues: initialValues(), mode: 'onChange' });
  const values = useWatch({ control: form.control });
  const savedValues = useRef(JSON.stringify(initialValues()));
  const resetValues = useCallback((next: Values) => {
    savedValues.current = JSON.stringify(next);
    form.reset(next);
  }, [form]);
  const [saved, setSaved] = useState<NotaEntradaResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmationUncertain, setConfirmationUncertain] = useState(false);
  const persistedBeforeConfirm = useRef<NotaEntradaResponse | null>(null);
  const storageKey = `kaneko.inbound.intent.${org}.${user?.login ?? 'sessao'}`;
  const [attempt, setAttempt] = useState<CreateAttempt | null>(() => {
    if (id) return null;
    try {
      const raw = sessionStorage.getItem(storageKey);
      return raw ? JSON.parse(raw) as CreateAttempt : null;
    } catch {
      return null;
    }
  });
  const initialized = useRef(false);
  const retryingUnknown = useRef(false);
  const detail = useQuery({
    queryKey: tenantQueryKey(org, 'notas-entrada', 'editar', requestedId),
    queryFn: () => inboundNotesApi.get(requestedId),
    enabled: !!id && Number.isSafeInteger(requestedId) && requestedId > 0,
  });

  useEffect(() => {
    if (detail.data && !initialized.current) {
      initialized.current = true;
      setSaved(detail.data);
      resetValues(inboundNoteFormValues(detail.data));
    }
  }, [detail.data, resetValues]);

  useEffect(() => {
    if (attempt && !initialized.current) {
      initialized.current = true;
      resetValues({ ...initialValues(), ...attempt.body });
    }
  }, [attempt, resetValues]);

  const dirty = form.formState.isDirty || JSON.stringify(values) !== savedValues.current;
  const navigationAfterSave = useRef(false);
  const blocker = useManagedFormBlocker(() => !navigationAfterSave.current && (JSON.stringify(form.getValues()) !== savedValues.current || !!attempt));

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty || attempt) event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, attempt]);

  const refresh = () => client.invalidateQueries({ queryKey: ['tenant', org] });
  const fail = (cause: unknown) => {
    setConfirming(false);
    applyApiFieldErrors(cause, form.setError, { allowedFields: allEditableFieldNames });
    setError(describeError(cause));
  };

  const validate = async (): Promise<NotaEntradaRequest> => {
    if (!await form.trigger()) throw new Error('Confira os campos destacados antes de continuar.');
    const data = form.getValues();
    if (!hasNoteIdentity(data)) throw new Error('Informe o número, a série e o modelo da nota antes de continuar.');
    const today = dayjs().format('YYYY-MM-DD');
    if (data.dataEmissao && String(data.dataEmissao) > today) throw new Error('A data de emissão não pode ser futura.');
    if (data.dataChegada && String(data.dataChegada) > today) throw new Error('A data de chegada não pode ser futura.');
    if (data.dataEmissao && data.dataChegada && String(data.dataChegada) < String(data.dataEmissao)) {
      throw new Error('A chegada não pode ser anterior à emissão.');
    }
    return buildNotaEntradaPayload(data);
  };

  const candidate = useMemo(() => buildLivePreviewCandidate(values as Values), [values]);
  const partialTotals = useMemo(() => computePartialTotals(values as Values), [values]);
  const [debouncedCandidate, setDebouncedCandidate] = useState<LivePreviewCandidate>(candidate);

  useEffect(() => {
    if (!dirty || !candidate.body) {
      setDebouncedCandidate(candidate);
      return undefined;
    }
    const timer = window.setTimeout(() => setDebouncedCandidate(candidate), 250);
    return () => window.clearTimeout(timer);
  }, [candidate, dirty]);

  const savedCleanVersion = saved && !dirty ? inboundNoteVersion(saved) : undefined;
  const previewQuery = useQuery({
    queryKey: tenantQueryKey(
      org,
      'notas-entrada',
      'auto-previa',
      saved?.id ?? 'nova',
      savedCleanVersion ?? 'dirty',
      debouncedCandidate.fingerprint,
    ),
    queryFn: () => (
      saved && !dirty
        ? inboundNotesApi.preview(debouncedCandidate.body!, saved.id, savedCleanVersion!)
        : inboundNotesApi.preview(debouncedCandidate.body!, undefined, undefined, saved?.id)
    ),
    enabled: !!debouncedCandidate.body && !attempt && !confirmationUncertain && (!saved || saved.situacao === 'PENDENTE'),
    staleTime: 10_000,
    placeholderData: (previous, query) => (
      query?.queryKey[1] === org && query?.queryKey[4] === (saved?.id ?? 'nova')
        ? keepPreviousData(previous)
        : undefined
    ),
  });

  const persistCurrentDraft = async (): Promise<NotaEntradaResponse> => {
    if (saved) {
      const updated = await inboundNotesApi.updateDraft(saved.id, await validate(), inboundNoteVersion(saved));
      setSaved(updated);
      resetValues(inboundNoteFormValues(updated));
      return updated;
    }
    retryingUnknown.current = !!attempt;
    const next = attempt ?? { key: crypto.randomUUID(), body: await validate() };
    sessionStorage.setItem(storageKey, JSON.stringify(next));
    setAttempt(next);
    const created = await inboundNotesApi.createIdempotent(next.body, next.key);
    sessionStorage.removeItem(storageKey);
    setAttempt(null);
    setSaved(created);
    resetValues(inboundNoteFormValues(created));
    return created;
  };

  const save = useMutation({
    mutationFn: persistCurrentDraft,
    onSuccess: (note) => {
      setError(null);
      void refresh();
      notify('Rascunho salvo.', 'success');
      if (!id) {
        navigationAfterSave.current = true;
        navigate(`/app/notas-entrada/${note.id}/editar`, { replace: true });
      }
    },
    onError: (cause) => {
      if (!saved && canCorrectRejectedCreate(cause, retryingUnknown.current)) {
        sessionStorage.removeItem(storageKey);
        setAttempt(null);
      }
      fail(cause);
    },
  });

  const requestConfirm = async () => {
    try {
      await validate();
      setError(null);
      setConfirming(true);
    } catch (cause) {
      fail(cause);
    }
  };

  const confirm = useMutation({
    mutationFn: async () => {
      if (confirmationUncertain) {
        throw new Error('Recarregue o rascunho antes de confirmar novamente.');
      }
      persistedBeforeConfirm.current = null;
      const target = saved && !dirty ? saved : await persistCurrentDraft();
      persistedBeforeConfirm.current = target;
      return inboundNotesApi.confirmRecoverable(target.id, inboundNoteVersion(target));
    },
    onSuccess: (note) => {
      setConfirming(false);
      setError(null);
      setSaved(note);
      navigationAfterSave.current = true;
      client.removeQueries({ queryKey: tenantQueryKey(org, 'notas-entrada', 'auto-previa') });
      navigate(`/app/notas-entrada/${note.id}`);
      void refresh();
      notify('Entrada confirmada. Consulte o estoque e os títulos da nota.', 'success');
    },
    onError: (cause) => {
      if (persistedBeforeConfirm.current) {
        setConfirmationUncertain(true);
        if (!id) {
          navigationAfterSave.current = true;
          navigate(`/app/notas-entrada/${persistedBeforeConfirm.current.id}/editar`, { replace: true });
        }
      } else if (!saved && canCorrectRejectedCreate(cause, retryingUnknown.current)) {
        sessionStorage.removeItem(storageKey);
        setAttempt(null);
      }
      fail(cause);
    },
  });

  const busy = save.isPending || confirm.isPending;
  const formLocked = busy || !!attempt || confirmationUncertain;
  const identityReady = hasNoteIdentity(values as Values);
  const bodyLocked = formLocked || !identityReady;
  const isDebouncing = candidate.fingerprint !== debouncedCandidate.fingerprint;
  const previewUpdating = isDebouncing || previewQuery.isFetching;
  const activeReview = debouncedCandidate.body && !previewQuery.isError && previewQuery.data?.nota ? previewQuery.data : null;
  const previewErrorMessage = previewQuery.isError ? describeError(previewQuery.error) : null;

  if (id && (!Number.isSafeInteger(requestedId) || requestedId <= 0)) {
    return <Alert severity="error">Identificador da nota inválido.</Alert>;
  }
  if (id && detail.isLoading) return <ListingSkeleton />;
  if (id && detail.isError) return <ErrorState message={describeError(detail.error)} onRetry={() => void detail.refetch()} />;
  if (saved && saved.situacao !== 'PENDENTE') {
    return (
      <Alert severity="info" action={<Button onClick={() => navigate(`/app/notas-entrada/${saved.id}`)}>Ver nota</Button>}>
        Esta nota não é mais um rascunho. Notas confirmadas não podem ser editadas ou canceladas.
      </Alert>
    );
  }

  const pageTitle = saved ? `Editar rascunho ${saved.numero}` : 'Nova Nota de Entrada';
  const displayedProdutos = activeReview?.nota.valorProdutos ?? partialTotals.produtos;
  const displayedTotalNota = activeReview?.valorObrigacao ?? partialTotals.total;

  return (
    <Box>
      {/* Topo compacto de migalha estilo Bling */}
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        flexWrap="wrap"
        gap={1}
        sx={{ mb: 1.5 }}
      >
        <Stack direction="row" alignItems="center" spacing={1}>
          <Button
            size="small"
            color="inherit"
            startIcon={<ArrowBackRoundedIcon fontSize="small" />}
            component={RouterLink}
            to="/app/notas-entrada"
            sx={{ minWidth: 0, px: 0.75, color: 'text.secondary', fontWeight: 600 }}
          >
            Notas Fiscais de Entrada
          </Button>
          <Typography variant="body2" color="text.secondary">›</Typography>
          <Typography component="h1" variant="body2" fontWeight={700} color="text.primary">
            {pageTitle}
          </Typography>
        </Stack>
        {dirty && (
          <Chip size="small" color="warning" variant="outlined" role="status" label="Alterações não salvas" />
        )}
      </Stack>

      {error && (
        <Alert
          severity="error"
          sx={{ mb: 2 }}
          action={saved ? (
            <Button
              disabled={busy}
              onClick={async () => {
                try {
                  const note = await inboundNotesApi.get(saved.id);
                  setSaved(note);
                  resetValues(inboundNoteFormValues(note));
                  setConfirmationUncertain(false);
                  setError(null);
                } catch (cause) {
                  fail(cause);
                }
              }}
            >
              Recarregar rascunho
            </Button>
          ) : undefined}
        >
          {error}
        </Alert>
      )}
      {attempt && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Há uma tentativa de gravação preservada. Reconciliar reutiliza exatamente os mesmos dados e a mesma chave para recuperar o rascunho sem duplicá-lo.
        </Alert>
      )}
      {confirmationUncertain && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Consulte o rascunho pelo botão Recarregar antes de tentar confirmar novamente. O resultado da tentativa anterior precisa ser reconciliado.
        </Alert>
      )}

      {/* Folha única estilo Bling */}
      <FormProvider {...form}>
        <Card variant="outlined" sx={{ p: { xs: 2, md: 3 }, borderRadius: 2 }}>
          {/* Cabeçalho da folha (fora do fieldset para manter Cancelar/Reconciliar clicáveis): "Nota fiscal" à esquerda + botões largos no topo direito */}
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'stretch', md: 'center' }}
            spacing={2}
            sx={{ mb: 2.5 }}
          >
            <Stack direction="row" alignItems="center" spacing={1.25}>
              <Typography component="h2" variant="h5" fontWeight={700}>
                Nota fiscal
              </Typography>
              {saved && <Chip size="small" label="Rascunho" color="info" variant="outlined" />}
            </Stack>

            <Stack
              role="toolbar"
              aria-label="Ações da Nota de Entrada"
              direction={{ xs: 'column', sm: 'row' }}
              spacing={1.25}
            >
              <Button
                variant="outlined"
                color="inherit"
                disabled={busy}
                onClick={() => navigate('/app/notas-entrada')}
                sx={{ minWidth: { sm: 130 }, height: 38 }}
              >
                Cancelar
              </Button>
              <Button
                variant="outlined"
                color="primary"
                disabled={busy || confirmationUncertain || (!attempt && !identityReady)}
                onClick={() => save.mutate()}
                sx={{ minWidth: { sm: 150 }, height: 38 }}
              >
                {attempt ? 'Reconciliar tentativa de gravação' : 'Salvar rascunho'}
              </Button>
              {!attempt && (
                <Button
                  variant="contained"
                  color="success"
                  disabled={busy || confirmationUncertain || !identityReady}
                  onClick={() => void requestConfirm()}
                  sx={{ minWidth: { sm: 170 }, height: 38, fontWeight: 700 }}
                >
                  Confirmar entrada
                </Button>
              )}
            </Stack>
          </Stack>

          <Box component="fieldset" disabled={formLocked} sx={{ border: 0, p: 0, m: 0, minWidth: 0 }}>

            {/* Linha 1 — Identificação da Nota Fiscal (estilo Bling: Série, Número, Modelo, Emissão, Chegada) */}
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', sm: 'repeat(12, minmax(0, 1fr))' },
                gap: 1.75,
                alignItems: 'start',
              }}
            >
              <Box sx={{ gridColumn: { sm: 'span 2' } }}>
                <FieldRenderer field={{ ...serieField, disabled: formLocked }} dense />
              </Box>
              <Box sx={{ gridColumn: { sm: 'span 2' } }}>
                <FieldRenderer field={{ ...numeroField, disabled: formLocked }} dense />
              </Box>
              <Box sx={{ gridColumn: { sm: 'span 2' } }}>
                <FieldRenderer field={{ ...modeloField, disabled: formLocked }} dense />
              </Box>
              <Box sx={{ gridColumn: { sm: 'span 3' } }}>
                <FieldRenderer field={{ ...dataEmissaoField, disabled: bodyLocked }} dense />
              </Box>
              <Box sx={{ gridColumn: { sm: 'span 3' } }}>
                <FieldRenderer field={{ ...dataChegadaField, disabled: bodyLocked }} dense />
              </Box>
            </Box>

            {!identityReady && !attempt && (
              <Alert severity="info" sx={{ mt: 2 }}>
                Informe o número da nota, a série e o modelo para liberar o restante do preenchimento.
              </Alert>
            )}

            <Divider sx={{ my: 2.5 }} />

            {/* Seção Remetente / Fornecedor e Estoque */}
            <BlingSectionTitle>Remetente e estoque</BlingSectionTitle>
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', sm: 'repeat(12, minmax(0, 1fr))' },
                gap: 1.75,
                alignItems: 'start',
              }}
            >
              <Box sx={{ gridColumn: { sm: 'span 5' } }}>
                <FieldRenderer field={{ ...fornecedorField, disabled: formLocked }} dense />
              </Box>
              <Box sx={{ gridColumn: { sm: 'span 3' } }}>
                <ReadOnlyTotalBox label="CPF / CNPJ" value={formatTaxId(values._fornecedorDocumento) || '—'} />
              </Box>
              <Box sx={{ gridColumn: { sm: 'span 4' }, opacity: !identityReady && !attempt ? 0.55 : 1 }}>
                <FieldRenderer field={{ ...localEstoqueField, disabled: bodyLocked }} dense />
              </Box>
            </Box>

            {/* Corpo da nota liberado após Número, Série e Modelo */}
            <Box sx={{ opacity: !identityReady && !attempt ? 0.55 : 1, transition: 'opacity 150ms ease' }}>
              <Divider sx={{ my: 2.5 }} />

              {/* Seção Itens da Nota Fiscal (horizontal estilo Bling) */}
              <BlingItemsSection disabled={bodyLocked} />

              <Divider sx={{ my: 2.5 }} />

              {/* Seção Cálculo / Totais da Nota (faixa horizontal de 6 colunas estilo Bling) */}
              <BlingSectionTitle>Totais da nota</BlingSectionTitle>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(3, minmax(0, 1fr))', lg: 'repeat(6, minmax(0, 1fr))' },
                  gap: 1.5,
                  alignItems: 'start',
                }}
              >
                <ReadOnlyTotalBox label="Total dos produtos" value={formatCurrencyMicros(displayedProdutos)} />
                <FieldRenderer field={{ ...valorFreteField, disabled: bodyLocked }} dense />
                <FieldRenderer field={{ ...valorSeguroField, disabled: bodyLocked }} dense />
                <FieldRenderer field={{ ...outrasDespesasField, disabled: bodyLocked }} dense />
                <FieldRenderer field={{ ...valorDescontoField, disabled: bodyLocked }} dense />
                <ReadOnlyTotalBox label="Valor total da nota" value={formatCurrencyMicros(displayedTotalNota)} highlight />
              </Box>

              <Divider sx={{ my: 2.5 }} />

              {/* Seção Transportador / Frete */}
              <BlingSectionTitle>Transportador / Volumes</BlingSectionTitle>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', sm: 'repeat(12, minmax(0, 1fr))' },
                  gap: 1.75,
                  alignItems: 'start',
                }}
              >
                <Box sx={{ gridColumn: { sm: 'span 4' } }}>
                  <FieldRenderer field={{ ...tipoFreteField, disabled: bodyLocked }} dense />
                </Box>
                <Box sx={{ gridColumn: { sm: 'span 8' } }}>
                  <FieldRenderer field={{ ...transportadoraField, disabled: bodyLocked }} dense />
                </Box>
              </Box>

              <Divider sx={{ my: 2.5 }} />

              {/* Seção Pagamento + Conferência Automática */}
              <BlingSectionTitle
                action={previewUpdating && identityReady ? (
                  <Chip size="small" color="info" variant="outlined" label="Atualizando conferência…" />
                ) : undefined}
              >
                Pagamento e parcelas
              </BlingSectionTitle>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', sm: 'repeat(12, minmax(0, 1fr))' },
                  gap: 1.75,
                  mb: identityReady && !attempt && !confirmationUncertain ? 2 : 0,
                }}
              >
                <Box sx={{ gridColumn: { sm: 'span 6' } }}>
                  <FieldRenderer field={{ ...condicaoPagamentoField, disabled: bodyLocked }} dense />
                </Box>
              </Box>

              {identityReady && !attempt && !confirmationUncertain && (
                <Paper variant="outlined" sx={{ p: { xs: 1.5, md: 2 }, bgcolor: 'background.default' }}>
                  {activeReview ? (
                    <InboundNoteReview value={activeReview} />
                  ) : (
                    <Stack spacing={1}>
                      <Typography variant="subtitle2" component="h3" fontWeight={700}>
                        Conferência da entrada
                      </Typography>
                      {previewErrorMessage && previewErrorMessage !== error ? (
                        <Alert severity="warning">{previewErrorMessage}</Alert>
                      ) : candidate.hint ? (
                        <Alert severity="info">{candidate.hint}</Alert>
                      ) : null}
                    </Stack>
                  )}
                </Paper>
              )}

              <Divider sx={{ my: 2.5 }} />

              {/* Seção Dados Adicionais */}
              <Accordion
                disabled={bodyLocked}
                disableGutters
                elevation={0}
                slotProps={{ transition: { unmountOnExit: true } }}
                sx={{ border: 1, borderColor: 'divider', borderRadius: '8px !important', '&:before': { display: 'none' } }}
              >
                <AccordionSummary aria-label="Observações e informações complementares" expandIcon={<ExpandMoreIcon />}>
                  <Box>
                    <Typography variant="subtitle2" fontWeight={700}>Dados adicionais e observações</Typography>
                    <Typography color="text.secondary" variant="caption">
                      Observações impressas/enviadas ao fornecedor e anotações de controle interno.
                    </Typography>
                  </Box>
                </AccordionSummary>
                <AccordionDetails>
                  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(12, minmax(0, 1fr))' }, gap: 1.75 }}>
                    <Box sx={{ gridColumn: { sm: 'span 6' } }}>
                      <FieldRenderer field={{ ...observacaoField, disabled: bodyLocked }} />
                    </Box>
                    <Box sx={{ gridColumn: { sm: 'span 6' } }}>
                      <FieldRenderer field={{ ...observacaoInternaField, disabled: bodyLocked }} />
                    </Box>
                  </Box>
                </AccordionDetails>
              </Accordion>
            </Box>
          </Box>
        </Card>
      </FormProvider>

      <ConfirmDialog
        open={confirming}
        title="Confirmar esta entrada?"
        message="As quantidades entrarão no local informado e os títulos previstos serão gerados uma única vez. A nota confirmada não poderá ser editada nem cancelada."
        confirmLabel="Confirmar entrada"
        confirmColor="success"
        loading={confirm.isPending}
        onClose={() => setConfirming(false)}
        onConfirm={() => confirm.mutate()}
      />
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Sair do formulário?"
        message={attempt ? 'A tentativa de gravação continuará preservada para reconciliação. Nenhuma nova nota será criada ao sair.' : 'As alterações não salvas serão perdidas.'}
        confirmLabel="Sair"
        onClose={() => { if (blocker.state === 'blocked') blocker.reset(); }}
        onConfirm={() => { if (blocker.state === 'blocked') blocker.proceed(); }}
      />
    </Box>
  );
}
