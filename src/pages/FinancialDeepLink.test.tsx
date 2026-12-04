import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/client';
import { ContasReceberPage } from './ContasReceberPage';

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ activeOrganization: { organizationId: 2 }, permissions: ['finance:read'] }),
}));
afterEach(() => vi.restoreAllMocks());

describe('conta aberta pela pendência', () => {
  it('busca o detalhe por ID mesmo quando a conta não está na primeira página', async () => {
    vi.spyOn(api, 'get').mockImplementation(async (url) => {
      const path = String(url);
      if (path.endsWith('/baixas')) return { data: [] };
      if (path.endsWith('/99')) {
        return {
          data: {
            id: 99,
            clienteNome: 'Cliente vinculado',
            situacao: 'PARCIAL',
            numeroParcela: 1,
            totalParcelas: 1,
            dataVencimento: '2026-11-25',
            valorOriginal: 500,
            valorTotal: 500,
            valorRecebido: 200,
            saldo: 300,
          },
        };
      }
      if (path.endsWith('/resumo')) return { data: { valorTotal: 0, valorBaixado: 0, saldo: 0 } };
      return { data: { content: [], totalElements: 0 } };
    });
    render(
      <MemoryRouter initialEntries={['/app/contas-receber?detail=99']}>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <Routes>
            <Route path="/app/contas-receber/:detailId?" element={<ContasReceberPage />} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>,
    );
    const detailRegion = await screen.findByRole('region', { name: /Título 99 — Cliente vinculado/i });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(detailRegion).getByText(/Saldo:/)).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('/api/contas-receber/99');
    expect(within(detailRegion).queryByRole('button', { name: /Registrar recebimento/ })).not.toBeInTheDocument();
  });
});
