import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { Fragment } from 'react';
import type { InboundNotePreview } from '../../api/inboundNotes';
import type { NotaEntradaResponse } from '../../types';
import { formatCurrencyMicros, formatDate, formatNumber } from '../../utils/format';

/** Conferência autoritativa em layout tabular compacto estilo ERP/Bling. */
export function InboundNoteReview({
  value,
  situacao = 'PENDENTE',
}: {
  value: InboundNotePreview;
  situacao?: NotaEntradaResponse['situacao'];
}) {
  const note = value.nota;
  const confirmed = situacao === 'CONFIRMADA';
  const cancelled = situacao === 'CANCELADA';
  const totalDespesas = (note.valorFrete ?? 0) + (note.valorSeguro ?? 0) + (note.outrasDespesas ?? 0);

  return (
    <Stack spacing={2.5}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', sm: 'center' }}
        spacing={1}
      >
        <Box>
          <Typography variant="subtitle1" component="h3" fontWeight={700}>
            {cancelled ? 'Composição do rascunho cancelado' : confirmed ? 'Composição registrada' : 'Conferência da entrada'}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Nota {note.numero} · Série {note.serie} · Modelo {note.modelo} · {note.fornecedorNome} · Local: {note.localEstoqueNome} · Condição: {note.condicaoPagamentoNome ?? 'À vista (na emissão)'}
          </Typography>
        </Box>
      </Stack>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(3, 1fr)', md: 'repeat(5, 1fr)' },
          gap: 1.5,
        }}
      >
        <Paper variant="outlined" sx={{ p: 1.5, bgcolor: 'action.hover' }}>
          <Typography variant="caption" color="text.secondary" display="block">Produtos líquidos</Typography>
          <Typography fontWeight={700}>{formatCurrencyMicros(note.valorProdutos)}</Typography>
        </Paper>
        <Paper variant="outlined" sx={{ p: 1.5, bgcolor: 'action.hover' }}>
          <Typography variant="caption" color="text.secondary" display="block">Frete + Seguro + Despesas</Typography>
          <Typography fontWeight={700}>{formatCurrencyMicros(totalDespesas)}</Typography>
        </Paper>
        <Paper variant="outlined" sx={{ p: 1.5, bgcolor: 'action.hover' }}>
          <Typography variant="caption" color="text.secondary" display="block">Desconto geral</Typography>
          <Typography fontWeight={700}>{formatCurrencyMicros(note.valorDesconto)}</Typography>
        </Paper>
        <Paper variant="outlined" sx={{ p: 1.5, bgcolor: 'action.hover' }}>
          <Typography variant="caption" color="text.secondary" display="block">Custo de aquisição</Typography>
          <Typography fontWeight={800}>Custo de aquisição: {formatCurrencyMicros(value.valorCustoTotal)}</Typography>
        </Paper>
        <Paper variant="outlined" sx={{ p: 1.5, borderColor: 'primary.main', bgcolor: 'action.hover' }}>
          <Typography variant="caption" color="primary.main" fontWeight={700} display="block">
            {cancelled ? 'Valor no rascunho cancelado' : 'Total financeiro'}
          </Typography>
          <Typography fontWeight={800} color="primary.main">
            {cancelled ? 'Valor registrado no rascunho cancelado' : 'Obrigação a pagar'}: {formatCurrencyMicros(value.valorObrigacao)}
          </Typography>
        </Paper>
      </Box>

      {value.diferencaDescontoGeral !== 0 && (
        <Alert severity="info" sx={{ py: 0.5 }}>
          {cancelled
            ? `Desconto geral registrado: ${formatCurrencyMicros(value.diferencaDescontoGeral)}.`
            : `O desconto geral de ${formatCurrencyMicros(value.diferencaDescontoGeral)} reduz o valor a pagar.`}{' '}
          O custo de aquisição mantém a composição dos itens e despesas.
        </Alert>
      )}

      {note.itens.length > 0 && (
        <Box>
          <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>
            Rateio de custos e impacto no estoque
          </Typography>
          <TableContainer component={Paper} variant="outlined">
            <Table size="small" aria-label="Rateio de custos dos itens">
              <TableHead>
                <TableRow sx={{ bgcolor: 'action.hover' }}>
                  <TableCell>Produto</TableCell>
                  <TableCell align="right">Qtd. × Unitário</TableCell>
                  <TableCell align="right">Desconto</TableCell>
                  <TableCell align="right">Subtotal</TableCell>
                  <TableCell align="right">Rateio desp.</TableCell>
                  <TableCell align="right">Custo unit. final</TableCell>
                  <TableCell align="right">Custo total</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {note.itens.map((item, index) => {
                  const custoMedio = value.custosMedios.find(
                    (cost) => cost.sequencia === item.sequencia && cost.produtoId === item.produtoId,
                  );
                  const despesasItem = item.rateioFrete + item.rateioSeguro + item.rateioOutras;
                  return (
                    <Fragment key={item.sequencia ?? index}>
                      <TableRow>
                        <TableCell>
                          <Typography variant="body2" fontWeight={700}>{item.produtoNome}</Typography>
                          {item.codigoProdutoFornecedor && (
                            <Typography variant="caption" color="text.secondary" display="block">
                              Cód. fornecedor: {item.codigoProdutoFornecedor}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell align="right">
                          {formatNumber(item.quantidade, 3, 6)} {item.unidadeMedida ?? 'un.'} × {formatCurrencyMicros(item.valorUnitario)}
                        </TableCell>
                        <TableCell align="right">{formatCurrencyMicros(item.valorDesconto)}</TableCell>
                        <TableCell align="right">{formatCurrencyMicros(item.valorTotal)}</TableCell>
                        <TableCell align="right">{formatCurrencyMicros(despesasItem)}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700 }}>{formatCurrencyMicros(item.custoPrecoFinal)}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700 }}>
                          {item.custoTotal != null ? formatCurrencyMicros(item.custoTotal) : formatCurrencyMicros(item.valorTotal + despesasItem)}
                        </TableCell>
                      </TableRow>
                      {custoMedio && (
                        <TableRow>
                          <TableCell colSpan={7} sx={{ py: 0.5, bgcolor: 'background.default' }}>
                            <Accordion
                              disableGutters
                              elevation={0}
                              sx={{ bgcolor: 'transparent', '&:before': { display: 'none' } }}
                            >
                              <AccordionSummary
                                aria-label={`Ver cálculo do custo médio de ${item.produtoNome}`}
                                expandIcon={<ExpandMoreIcon fontSize="small" />}
                                sx={{
                                  minHeight: 36,
                                  px: 1,
                                  '& .MuiAccordionSummary-content': {
                                    my: 0.5,
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: 1,
                                  },
                                }}
                              >
                                <Typography variant="caption" color="text.secondary" fontWeight={600}>
                                  Impacto no custo médio de estoque (clique para memória do cálculo)
                                </Typography>
                                <Typography
                                  variant="body2"
                                  color={custoMedio.aplicaAoEstoque ? 'primary.main' : 'text.secondary'}
                                  fontWeight={800}
                                >
                                  {custoMedio.aplicaAoEstoque && custoMedio.custoMedioAnterior != null && custoMedio.custoMedioPosterior != null
                                    ? `${formatCurrencyMicros(custoMedio.custoMedioAnterior)} → ${formatCurrencyMicros(custoMedio.custoMedioPosterior)}`
                                    : 'Sem alteração no custo médio'}
                                </Typography>
                              </AccordionSummary>
                              <AccordionDetails aria-label={`Cálculo do custo médio de ${item.produtoNome}`} sx={{ px: 1, pt: 0, pb: 1 }}>
                                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' }, gap: 1.5 }}>
                                  <Box>
                                    <Typography color="text.secondary" variant="caption">Saldo atual</Typography>
                                    <Typography variant="body2" fontWeight={700}>
                                      {custoMedio.saldoAnterior == null ? 'Não disponível' : `${formatNumber(custoMedio.saldoAnterior, 3, 6)} ${item.unidadeMedida ?? 'un.'}`}
                                    </Typography>
                                  </Box>
                                  <Box>
                                    <Typography color="text.secondary" variant="caption">Custo médio atual</Typography>
                                    <Typography variant="body2" fontWeight={700}>
                                      {custoMedio.custoMedioAnterior == null ? 'Não disponível' : formatCurrencyMicros(custoMedio.custoMedioAnterior)}
                                    </Typography>
                                  </Box>
                                  <Box>
                                    <Typography color="text.secondary" variant="caption">Custo desta entrada</Typography>
                                    <Typography variant="body2" fontWeight={700}>{formatCurrencyMicros(custoMedio.custoUnitarioEntrada)}</Typography>
                                  </Box>
                                  <Box>
                                    <Typography color="text.secondary" variant="caption">
                                      {custoMedio.projecao ? 'Custo médio após entrada (estimado)' : 'Custo médio registrado'}
                                    </Typography>
                                    <Typography variant="body2" color={custoMedio.aplicaAoEstoque ? 'primary.main' : 'text.primary'} fontWeight={800}>
                                      {custoMedio.custoMedioPosterior == null ? 'Não se aplica' : formatCurrencyMicros(custoMedio.custoMedioPosterior)}
                                    </Typography>
                                  </Box>
                                </Box>
                              </AccordionDetails>
                            </Accordion>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        </Box>
      )}

      <Box>
        <Typography variant="subtitle2" component="h4" fontWeight={700} sx={{ mb: 1 }}>
          {cancelled ? 'Cronograma do rascunho cancelado' : confirmed ? 'Cronograma registrado' : 'Parcelas previstas'}
        </Typography>
        {value.parcelas.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            {cancelled ? 'Nenhuma parcela positiva na composição registrada.' : 'Não há obrigação financeira de valor positivo para gerar.'}
          </Typography>
        ) : (
          <TableContainer component={Paper} variant="outlined">
            <Table size="small" aria-label="Parcelas previstas">
              <TableHead>
                <TableRow sx={{ bgcolor: 'action.hover' }}>
                  <TableCell width={110}>Parcela</TableCell>
                  <TableCell width={160}>Vencimento</TableCell>
                  <TableCell>Forma de pagamento</TableCell>
                  <TableCell align="right" width={160}>Valor</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {value.parcelas.map((part) => (
                  <TableRow key={part.numeroParcela}>
                    <TableCell sx={{ fontWeight: 600 }}>{part.numeroParcela}/{part.totalParcelas}</TableCell>
                    <TableCell>{formatDate(part.dataVencimento)}</TableCell>
                    <TableCell>{part.formaPagamentoNome ?? 'Forma de pagamento não informada'}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>{formatCurrencyMicros(part.valor)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Box>

      {!cancelled && !note.condicaoPagamentoId && value.parcelas.length > 0 && (
        <Alert severity="info" sx={{ py: 0.5 }}>
          Sem condição de pagamento selecionada: será gerada parcela única com vencimento na data de emissão.
        </Alert>
      )}
    </Stack>
  );
}
