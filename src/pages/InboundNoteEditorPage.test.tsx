import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within, waitFor, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom';
import { FormNavigationProvider } from '../context/FormNavigationProvider';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/client';
import { buildNotaEntradaPayload } from '../api/inboundNotes';
import { InboundNoteEditorPage } from './InboundNoteEditorPage';
import type { NotaEntradaResponse } from '../types';

vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ activeOrganization: { organizationId: 2 }, user: { login: 'tester' },
  permissions: ['fiscal:read', 'fiscal:manage', 'suppliers:read', 'stock:read', 'catalog:read', 'payments:read', 'logistics:read'] }) }));
vi.mock('../components/SnackbarProvider', () => ({ useSnackbar: () => ({ notify: vi.fn() }) }));
vi.mock('../components/form/ReferenceSelect', () => ({ ReferenceSelect: ({ label, value }: { label: string; value: number }) => <span>{label}: {value}</span> }));
const note: NotaEntradaResponse = { id: 17, version: 3, numero: 'NF-17', serie: '1', modelo: '55', fornecedorId: 1, fornecedorNome: 'Distribuidora', localEstoqueId: 2, localEstoqueNome: 'Loja', dataEmissao: '2026-10-16', dataChegada: '2026-10-16', tipoFrete: 'CIF',
  valorProdutos: 20, valorFrete: 0, valorSeguro: 0, outrasDespesas: 0, valorDesconto: 2, valorTotal: 18, observacao: 'Entregar na doca', observacaoInterna: 'Conferir lacre', situacao: 'PENDENTE', createdAt: '', updatedAt: '',
  itens: [{ id: 1, sequencia: 1, produtoId: 5, produtoNome: 'Água', unidadeMedida: 'UN', codigoProdutoFornecedor: 'A5', quantidade: 2, valorUnitario: 10, valorDesconto: 0, percentualDesconto: 0, valorTotal: 20, rateioFrete: 0, rateioSeguro: 0, rateioOutras: 0, custoPrecoFinal: 10, custoTotal: 20 }] };
const preview = { nota: { ...note, id: null, version: null }, parcelas: [{ numeroParcela: 1, totalParcelas: 1, valor: 18, dataVencimento: '2026-10-16', formaPagamentoId: null, formaPagamentoNome: null }], valorCustoTotal: 20, valorObrigacao: 18, diferencaDescontoGeral: 2,
  custosMedios: [{ sequencia: 1, produtoId: 5, saldoAnterior: 10, custoMedioAnterior: 20, quantidadeEntrada: 2, custoUnitarioEntrada: 10, custoMedioPosterior: 18.33, aplicaAoEstoque: true, projecao: true }] };
function setup(path = '/app/notas-entrada/17/editar', direction = -1) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([
    { element: <FormNavigationProvider><Outlet /></FormNavigationProvider>, children: [
      { path: '/app/notas-entrada', element: <h1>Lista de notas</h1> },
      { path: '/app/notas-entrada/nova', element: <InboundNoteEditorPage /> },
      { path: '/app/notas-entrada/:id/editar', element: <InboundNoteEditorPage /> },
      { path: '/app/notas-entrada/:id', element: <h1>Documento confirmado</h1> },
    ] },
  ], { initialEntries: direction === -1 ? ['/app/notas-entrada', path] : [path, '/app/notas-entrada'], initialIndex: direction === -1 ? 1 : 0 });
  render(<LocalizationProvider dateAdapter={AdapterDayjs}><QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider></LocalizationProvider>);
  return Object.assign(userEvent.setup(), { router });
}
beforeEach(() => {
  sessionStorage.clear();
  vi.spyOn(api, 'get').mockResolvedValue({ data: note });
  vi.spyOn(api, 'post').mockResolvedValue({ data: preview });
});
afterEach(() => vi.restoreAllMocks());

describe('Nota editável, conferência automática e confirmação por ID', () => {
  it('bloqueia a montagem do restante da nota enquanto número, série ou modelo não forem preenchidos e posiciona ações no topo', async () => {
    const user = setup('/app/notas-entrada/nova');
    expect(screen.queryByRole('button', { name: /Conferir valores e parcelas/i })).not.toBeInTheDocument();
    const toolbar = screen.getByRole('toolbar', { name: 'Ações da Nota de Entrada' });
    expect(within(toolbar).getByRole('button', { name: 'Cancelar' })).toBeEnabled();
    expect(within(toolbar).getByRole('button', { name: 'Salvar rascunho' })).toBeDisabled();
    expect(within(toolbar).getByRole('button', { name: 'Confirmar entrada' })).toBeDisabled();
    expect(screen.getByText('Informe o número da nota, a série e o modelo para liberar o restante do preenchimento.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Adicionar' })).toBeDisabled();
    expect(screen.getByRole('spinbutton', { name: /Frete/ })).toBeDisabled();

    await user.type(screen.getByRole('textbox', { name: /Número da nota/ }), '123');
    await user.type(screen.getByRole('textbox', { name: /Série/ }), '1');
    expect(screen.getByRole('button', { name: 'Adicionar' })).toBeDisabled();

    await user.type(screen.getByRole('textbox', { name: /Modelo/ }), '55');
    expect(screen.queryByText('Informe o número da nota, a série e o modelo para liberar o restante do preenchimento.')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Conferência da entrada' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Adicionar' })).toBeEnabled();
    expect(screen.getByRole('spinbutton', { name: /Frete/ })).toBeEnabled();
    expect(within(toolbar).getByRole('button', { name: 'Salvar rascunho' })).toBeEnabled();
    expect(within(toolbar).getByRole('button', { name: 'Confirmar entrada' })).toBeEnabled();
  });

  it('sincroniza automaticamente desconto em R$ e desconto em % sem gerar conflito entre os dois campos', async () => {
    const put = vi.spyOn(api, 'put').mockResolvedValue({ data: note });
    const user = setup();
    await screen.findByDisplayValue('NF-17');

    // Quantidade = 2, Valor unitário = 10 -> bruto = 20. Ao digitar R$ 5 de desconto -> 25%
    const descontoValor = screen.getByRole('spinbutton', { name: /Desconto do item/ });
    const descontoPercentual = screen.getByRole('spinbutton', { name: /Desconto \(%\)/ });
    await user.clear(descontoValor);
    await user.type(descontoValor, '5');
    expect(descontoPercentual).toHaveValue(25);

    // Ao digitar 10% -> Desconto do item atualiza automaticamente para R$ 2 e envia somente percentualDesconto
    await user.clear(descontoPercentual);
    await user.type(descontoPercentual, '10');
    expect(descontoValor).toHaveValue(2);

    const toolbar = screen.getByRole('toolbar', { name: 'Ações da Nota de Entrada' });
    await user.click(within(toolbar).getByRole('button', { name: 'Salvar rascunho' }));
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    const sentItem = (put.mock.calls[0][1] as { itens: Array<Record<string, unknown>> }).itens[0];
    expect(sentItem).toMatchObject({ produtoId: 5, quantidade: 2, valorUnitario: 10, percentualDesconto: 10 });
    expect(sentItem).not.toHaveProperty('valorDesconto');
  });

  it('sinaliza chegada anterior à emissão ou posterior à data atual e impede gravação', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: { ...note, dataEmissao: '2026-10-16', dataChegada: '2026-10-15' } });
    const post = vi.mocked(api.post);
    post.mockClear();
    const put = vi.spyOn(api, 'put').mockResolvedValue({ data: note });
    const user = setup();
    await screen.findByDisplayValue('NF-17');
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
    expect(await screen.findByText('A chegada não pode ser anterior à emissão.')).toBeInTheDocument();
    expect(put).not.toHaveBeenCalled();

    vi.mocked(api.get).mockResolvedValueOnce({ data: { ...note, dataEmissao: '2026-10-16', dataChegada: '2099-01-01' } });
    await user.click(screen.getByRole('button', { name: 'Recarregar rascunho' }));
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
    expect(await screen.findByText('A data de chegada não pode ser futura.')).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it('sinaliza emissão futura no campo e não solicita revisão ou gravação', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { ...note, dataEmissao: '2099-01-01', dataChegada: null } });
    const post = vi.mocked(api.post);
    post.mockClear();
    const put = vi.spyOn(api, 'put').mockResolvedValue({ data: note });
    const user = setup();
    await screen.findByDisplayValue('NF-17');
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
    expect(await screen.findByText('A data de emissão não pode ser futura.')).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });

  it('monta conferência automaticamente e confirma a versão salva pelo botão no topo sem novo create', async () => {
    const post = vi.mocked(api.post);
    post.mockReset();
    post.mockResolvedValueOnce({ data: preview }).mockResolvedValueOnce({ data: { ...note, situacao: 'CONFIRMADA' } });
    const user = setup();
    await screen.findByDisplayValue('NF-17');
    expect(screen.queryByRole('button', { name: /Conferir valores e parcelas/i })).not.toBeInTheDocument();
    expect(await screen.findByText(/Custo de aquisição:/)).toHaveTextContent('20,00');
    expect(screen.getByText(/Obrigação a pagar:/)).toHaveTextContent('18,00');
    expect(screen.getByText('R$ 20,00 → R$ 18,33')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ver cálculo do custo médio de Água' }));
    const calculo = screen.getByLabelText('Cálculo do custo médio de Água');
    expect(within(calculo).getByText('Saldo atual')).toBeInTheDocument();
    expect(within(calculo).getByText('10,000 UN')).toBeInTheDocument();
    expect(within(calculo).getByText('Custo médio atual')).toBeInTheDocument();
    expect(within(calculo).getByText('R$ 20,00')).toBeInTheDocument();
    expect(within(calculo).getByText('Custo desta entrada')).toBeInTheDocument();
    expect(within(calculo).getByText('R$ 10,00')).toBeInTheDocument();
    expect(within(calculo).getByText('Custo médio após entrada (estimado)')).toBeInTheDocument();
    expect(within(calculo).getByText('R$ 18,33')).toBeInTheDocument();
    const toolbar = screen.getByRole('toolbar', { name: 'Ações da Nota de Entrada' });
    await user.click(within(toolbar).getByRole('button', { name: 'Confirmar entrada' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Confirmar entrada' }));
    await screen.findByRole('heading', { name: 'Documento confirmado' });
    expect(post).toHaveBeenLastCalledWith('/api/notas-entrada/17/confirmacao', null, { headers: { 'If-Match': '"3"' } });
    expect(post.mock.calls.some(([url]) => url === '/api/notas-entrada')).toBe(false);
  }, 15000);

  it('mantém ações disponíveis e recolhe observações complementares', async () => {
    const user = setup();
    await screen.findByDisplayValue('NF-17');
    expect(screen.getByRole('toolbar', { name: 'Ações da Nota de Entrada' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Observação interna' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Observações e informações complementares' }));
    expect(screen.getByRole('textbox', { name: 'Observação' })).toHaveValue('Entregar na doca');
    expect(screen.getByRole('textbox', { name: 'Observação interna' })).toHaveValue('Conferir lacre');
  });
  it('rascunho antigo sem snapshot carrega aviso automaticamente e atualiza a conferência ao salvar', async () => {
    const message = 'Salve o rascunho antes de revisar ou confirmar esta nota.';
    const post = vi.mocked(api.post);
    post.mockReset();
    post
      .mockRejectedValueOnce({ response: { status: 409, data: { detail: message } } })
      .mockResolvedValueOnce({ data: preview });
    const put = vi.spyOn(api, 'put').mockResolvedValue({ data: { ...note, version: 4 } });
    const user = setup();
    await screen.findByDisplayValue('NF-17');
    await screen.findByText(message);
    const toolbar = screen.getByRole('toolbar', { name: 'Ações da Nota de Entrada' });
    await user.click(within(toolbar).getByRole('button', { name: 'Salvar rascunho' }));
    await waitFor(() => expect(screen.queryByText(message)).not.toBeInTheDocument());
    expect(put).toHaveBeenCalledExactlyOnceWith('/api/notas-entrada/17',
      buildNotaEntradaPayload({ ...note, itens: note.itens.map((item) => ({ ...item, percentualDesconto: '' })) }),
      { headers: { 'If-Match': '"3"' } });
    await screen.findByText('Conferência da entrada');
    await waitFor(() => expect(post).toHaveBeenLastCalledWith('/api/notas-entrada/17/previa', expect.any(Object), { headers: { 'If-Match': '"4"' } }));
    expect(post.mock.calls.some(([url]) => url === '/api/notas-entrada')).toBe(false);
  });
  it('ao editar rascunho e clicar em Confirmar entrada no topo, salva o PUT antes de confirmar e preserva dados se PUT falhar com 412', async () => {
    const post = vi.mocked(api.post);
    post.mockReset();
    post.mockResolvedValue({ data: preview });
    const put = vi.spyOn(api, 'put').mockRejectedValue({ response: { status: 412, data: { detail: 'O rascunho foi alterado por outro operador.' } } });
    const user = setup();
    await screen.findByDisplayValue('NF-17');
    const toolbar = screen.getByRole('toolbar', { name: 'Ações da Nota de Entrada' });
    fireEvent.change(screen.getByRole('textbox', { name: /Número da nota/ }), { target: { value: 'CORRIGIDA' } });
    await user.click(within(toolbar).getByRole('button', { name: 'Confirmar entrada' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Confirmar entrada' }));
    await screen.findByText('O rascunho foi alterado por outro operador.');
    expect(screen.getByDisplayValue('CORRIGIDA')).toBeInTheDocument();
    expect(put).toHaveBeenCalledWith('/api/notas-entrada/17', expect.objectContaining({ numero: 'CORRIGIDA' }), { headers: { 'If-Match': '"3"' } });
    expect(post.mock.calls.some(([url]) => String(url).endsWith('/confirmacao'))).toBe(false);
  });
  it('falha de confirmação exige GET e nova revisão, sem repetir POST de confirmação automaticamente', async () => {
    const post = vi.mocked(api.post);
    post.mockReset();
    post.mockResolvedValueOnce({ data: preview }).mockRejectedValueOnce(new Error('timeout')).mockResolvedValue({ data: preview });
    const user = setup();
    await screen.findByDisplayValue('NF-17');
    await screen.findByText(/Custo de aquisição:/);
    const toolbar = screen.getByRole('toolbar', { name: 'Ações da Nota de Entrada' });
    await user.click(within(toolbar).getByRole('button', { name: 'Confirmar entrada' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Confirmar entrada' }));
    await screen.findByText(/O resultado da tentativa anterior precisa ser reconciliado/);
    await waitFor(() => expect(within(toolbar).getByRole('button', { name: 'Salvar rascunho' })).toBeDisabled());
    await waitFor(() => expect(within(toolbar).getByRole('button', { name: 'Confirmar entrada' })).toBeDisabled());
    expect(post.mock.calls.filter(([url]) => String(url).endsWith('/confirmacao'))).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Recarregar rascunho' }));
    await waitFor(() => expect(within(toolbar).getByRole('button', { name: 'Salvar rascunho' })).toBeEnabled());
    expect(post.mock.calls.filter(([url]) => String(url).endsWith('/confirmacao'))).toHaveLength(1);
    expect(api.get).toHaveBeenCalledWith('/api/notas-entrada/17');
  });
  it('retoma uma criação incerta com exatamente a mesma chave e corpo', async () => {
    const body = buildNotaEntradaPayload({ ...note });
    sessionStorage.setItem('kaneko.inbound.intent.2.tester', JSON.stringify({ key: 'intent-1', body }));
    const post = vi.spyOn(api, 'post').mockResolvedValueOnce({ data: note }).mockResolvedValue({ data: preview });
    const user = setup('/app/notas-entrada/nova');
    expect(screen.getByRole('textbox', { name: /Número da nota/ })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Reconciliar tentativa de gravação' }));
    await screen.findByText('Editar rascunho NF-17');
    expect(post.mock.calls.filter(([url]) => url === '/api/notas-entrada')).toEqual([
      ['/api/notas-entrada', body, { headers: { 'Idempotency-Key': 'intent-1' } }],
    ]);
    expect(sessionStorage.getItem('kaneko.inbound.intent.2.tester')).toBeNull();
  });
  it.each([400, 404, 409, 422])('rejeição definitiva %s libera correção, sem repetir a tentativa rejeitada', async (status) => {
    const body = buildNotaEntradaPayload({ ...note });
    sessionStorage.setItem('kaneko.inbound.intent.2.tester', JSON.stringify({ key: 'intent-2', body }));
    const post = vi.spyOn(api, 'post').mockRejectedValue({ response: { status, data: { detail: status === 404 ? 'Produto não encontrado.' : 'Requisição rejeitada.' } } });
    const user = setup('/app/notas-entrada/nova');
    await user.click(screen.getByRole('button', { name: 'Reconciliar tentativa de gravação' }));
    await screen.findByText(status === 404 ? 'Produto não encontrado.' : 'Requisição rejeitada.');
    expect(screen.getByRole('textbox', { name: /Número da nota/ })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Salvar rascunho' })).toBeInTheDocument();
    expect(sessionStorage.getItem('kaneko.inbound.intent.2.tester')).toBeNull();
    expect(post.mock.calls.filter(([url]) => url === '/api/notas-entrada')).toHaveLength(1);
  });
  it.each([undefined, 401, 403, 500])('replay não resolvido mantém os campos e o intento fixos (status=%s)', async (status) => {
    const body = buildNotaEntradaPayload({ ...note });
    sessionStorage.setItem('kaneko.inbound.intent.2.tester', JSON.stringify({ key: 'intent-uncertain', body }));
    const post = vi.spyOn(api, 'post').mockRejectedValue(status ? { response: { status } } : new Error('timeout'));
    const user = setup('/app/notas-entrada/nova');
    await user.click(screen.getByRole('button', { name: 'Reconciliar tentativa de gravação' }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('textbox', { name: /Número da nota/ })).toBeDisabled();
    expect(JSON.parse(sessionStorage.getItem('kaneko.inbound.intent.2.tester')!)).toEqual({ key: 'intent-uncertain', body });
  });
  it.each([-1, 1])('protege descarte ao navegar pelo histórico do roteador (delta=%s)', async (direction) => {
    const user = setup('/app/notas-entrada/17/editar', direction);
    await screen.findByDisplayValue('NF-17');
    fireEvent.change(screen.getByRole('textbox', { name: /Número da nota/ }), { target: { value: 'ALTERADA' } });
    await act(async () => { await user.router.navigate(direction); });
    const dialog = await screen.findByRole('alertdialog', { name: 'Sair do formulário?' });
    expect(user.router.state.location.pathname).toBe('/app/notas-entrada/17/editar');
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(screen.getByDisplayValue('ALTERADA')).toBeInTheDocument();
    await act(async () => { await user.router.navigate(direction); });
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Sair' }));
    expect(await screen.findByRole('heading', { name: 'Lista de notas' })).toBeInTheDocument();
  });
});
