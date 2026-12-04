import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, getToken } from '../api/client';
import { AuthProvider, useAuth } from './AuthContext';

function SessionProbe() {
  const {
    activeOrganization,
    login,
    logout,
    permissions,
    register,
    selectOrganization,
    requiresOrganizationSelection,
    openOrganizationSelection,
    cancelOrganizationSelection,
    user,
  } = useAuth();
  return <>
    <span>Tenant: {activeOrganization?.organizationId ?? 'nenhum'}</span>
    <span>Permissoes: {permissions.join(',') || 'nenhuma'}</span>
    <span>Perfil: {user?.perfil ?? 'nenhum'}</span>
    <span>Selecao: {requiresOrganizationSelection ? 'sim' : 'nao'}</span>
    <button onClick={() => void login('admin', 'senha')}>Entrar</button>
    <button
      onClick={() => void register({
        nome: 'Maria',
        login: 'maria',
        email: 'maria@example.com',
        senha: 'senha-segura',
      }).catch(() => undefined)}
    >
      Cadastrar
    </button>
    <button onClick={() => void selectOrganization(10).catch(() => undefined)}>Selecionar</button>
    <button onClick={openOrganizationSelection}>Abrir selecao</button>
    <button onClick={cancelOrganizationSelection}>Cancelar selecao</button>
    <button onClick={logout}>Sair</button>
  </>;
}

afterEach(() => vi.restoreAllMocks());

describe('AuthProvider', () => {
  it('mantém o JWT, mas não monta o tenant quando a hidratação de permissões recebe 403', async () => {
    const token = `header.${btoa(JSON.stringify({ sub: 'gestor', perfil: 'USUARIO', org_id: 10 }))}.signature`;
    localStorage.setItem('kaneko.token', token);
    const org = { organizationId: 10, legalName: 'Organização QA', membershipId: 20, membershipVersion: 0 };
    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url === '/api/v1/me/organizations') return { data: [org] };
      throw { response: { status: 403 } };
    });
    const queryClient = new QueryClient();
    try {
      render(<QueryClientProvider client={queryClient}><AuthProvider><SessionProbe /></AuthProvider></QueryClientProvider>);
      await waitFor(() => expect(api.get).toHaveBeenCalledWith('/api/v1/me/permissions'));
      await waitFor(() => expect(screen.getByText('Tenant: nenhum')).toBeInTheDocument());
      expect(screen.getByText('Perfil: USUARIO')).toBeInTheDocument();
      expect(getToken()).toBe(token);
    } finally {
      localStorage.removeItem('kaneko.token');
    }
  });
  it('remove dados remotos do tenant ao encerrar a sessão', () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(['tenant', 10, 'events'], [{ id: 1 }]);
    localStorage.setItem('kaneko.token', 'token-invalido');

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider><SessionProbe /></AuthProvider>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));

    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    expect(localStorage.getItem('kaneko.token')).toBeNull();
  });

  it('nao assume o novo tenant quando a carga de permissoes falha', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    vi.spyOn(api, 'post')
      .mockResolvedValueOnce({ data: {
        token: 'token-global', tipo: 'Bearer', login: 'admin', perfil: 'ADMIN',
      } })
      .mockResolvedValueOnce({ data: {
        token: 'token-contextual',
        activeOrganization: { organizationId: 10, membershipId: 20, membershipVersion: 0 },
      } });
    vi.spyOn(api, 'get')
      .mockResolvedValueOnce({ data: [
        {
          organizationId: 10,
          legalName: 'Kaneko Eventos',
          membershipId: 20,
          membershipVersion: 0,
        },
        {
          organizationId: 11,
          legalName: 'Kaneko Operacoes',
          membershipId: 21,
          membershipVersion: 0,
        },
      ] })
      .mockRejectedValueOnce(new Error('Falha ao carregar permissoes'));

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider><SessionProbe /></AuthProvider>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    await waitFor(() => expect(getToken()).toBe('token-global'));

    fireEvent.click(screen.getByRole('button', { name: 'Selecionar' }));

    await waitFor(() => expect(api.get).toHaveBeenCalledWith('/api/v1/me/permissions', {
      headers: { Authorization: 'Bearer token-contextual' },
    }));
    expect(getToken()).toBe('token-global');
    expect(screen.getByText('Tenant: nenhum')).toBeInTheDocument();
    expect(screen.getByText('Permissoes: nenhuma')).toBeInTheDocument();
  });

  it('registra conta USUARIO e nao assume organizacao inexistente', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    vi.spyOn(api, 'post').mockResolvedValue({
      data: {
        id: 9,
        nome: 'Maria',
        login: 'maria',
        email: 'maria@example.com',
        token: 'token-usuario',
        tipo: 'Bearer',
        perfil: 'USUARIO',
      },
    });
    vi.spyOn(api, 'get').mockResolvedValue({ data: [] });

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider><SessionProbe /></AuthProvider>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar' }));

    await waitFor(() => expect(getToken()).toBe('token-usuario'));
    expect(screen.getByText('Perfil: USUARIO')).toBeInTheDocument();
    expect(screen.getByText('Tenant: nenhum')).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith('/api/auth/register', {
      nome: 'Maria',
      login: 'maria',
      email: 'maria@example.com',
      senha: 'senha-segura',
    });
  });

  it('nao auto-seleciona quando ha apenas uma organizacao acessivel', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    vi.spyOn(api, 'post').mockResolvedValue({
      data: { token: 'token-global', tipo: 'Bearer', login: 'admin', perfil: 'ADMIN' },
    });
    vi.spyOn(api, 'get').mockResolvedValue({
      data: [{
        organizationId: 10,
        legalName: 'Kaneko Eventos',
        membershipId: 20,
        membershipVersion: 0,
      }],
    });

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider><SessionProbe /></AuthProvider>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    await waitFor(() => expect(getToken()).toBe('token-global'));
    expect(screen.getByText('Tenant: nenhum')).toBeInTheDocument();
    expect(screen.getByText('Selecao: sim')).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledTimes(1);
  });

  it('encerra imediatamente a sessao e limpa o cache quando outra aba faz logout', async () => {
    const tokenA = `header.${btoa(JSON.stringify({ sub: 'operador', perfil: 'OPERADOR', org_id: 10 }))}.sig`;
    localStorage.setItem('kaneko.token', tokenA);
    const orgA = { organizationId: 10, legalName: 'Org A', membershipId: 20, membershipVersion: 0 };
    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url === '/api/v1/me/organizations') return { data: [orgA] };
      if (url === '/api/v1/me/permissions') return { data: { organizationId: 10, permissions: ['events:read'] } };
      throw new Error(`Unexpected URL: ${url}`);
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(['tenant', 10, 'events'], [{ id: 1 }]);

    try {
      render(
        <QueryClientProvider client={queryClient}>
          <AuthProvider><SessionProbe /></AuthProvider>
        </QueryClientProvider>,
      );
      await waitFor(() => expect(screen.getByText('Tenant: 10')).toBeInTheDocument());
      expect(screen.getByText('Permissoes: events:read')).toBeInTheDocument();

      localStorage.removeItem('kaneko.token');
      window.dispatchEvent(new StorageEvent('storage', {
        key: 'kaneko.token',
        oldValue: tokenA,
        newValue: null,
      }));

      await waitFor(() => expect(screen.getByText('Perfil: nenhum')).toBeInTheDocument());
      expect(screen.getByText('Tenant: nenhum')).toBeInTheDocument();
      expect(screen.getByText('Permissoes: nenhuma')).toBeInTheDocument();
      expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    } finally {
      localStorage.removeItem('kaneko.token');
    }
  });

  it('sincroniza organizacao ativa, permissoes e usuario quando outra aba troca o token', async () => {
    const tokenA = `header.${btoa(JSON.stringify({ sub: 'operador', perfil: 'OPERADOR', org_id: 10 }))}.sig`;
    const tokenB = `header.${btoa(JSON.stringify({ sub: 'gestor', perfil: 'ADMIN', org_id: 20 }))}.sig`;
    localStorage.setItem('kaneko.token', tokenA);
    const orgs = [
      { organizationId: 10, legalName: 'Org A', membershipId: 20, membershipVersion: 0 },
      { organizationId: 20, legalName: 'Org B', membershipId: 21, membershipVersion: 0 },
    ];
    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url === '/api/v1/me/organizations') return { data: orgs };
      if (url === '/api/v1/me/permissions') {
        const current = getToken();
        return {
          data: current === tokenB
            ? { organizationId: 20, permissions: ['organizations:manage', 'sales:read'] }
            : { organizationId: 10, permissions: ['events:read'] },
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(['tenant', 10, 'events'], [{ id: 1 }]);

    try {
      render(
        <QueryClientProvider client={queryClient}>
          <AuthProvider><SessionProbe /></AuthProvider>
        </QueryClientProvider>,
      );
      await waitFor(() => expect(screen.getByText('Tenant: 10')).toBeInTheDocument());
      expect(screen.getByText('Permissoes: events:read')).toBeInTheDocument();

      localStorage.setItem('kaneko.token', tokenB);
      window.dispatchEvent(new StorageEvent('storage', {
        key: 'kaneko.token',
        oldValue: tokenA,
        newValue: tokenB,
      }));

      expect(queryClient.getQueryData(['tenant', 10, 'events'])).toBeUndefined();
      await waitFor(() => expect(screen.getByText('Tenant: 20')).toBeInTheDocument());
      expect(screen.getByText('Perfil: ADMIN')).toBeInTheDocument();
      expect(screen.getByText('Permissoes: organizations:manage,sales:read')).toBeInTheDocument();
    } finally {
      localStorage.removeItem('kaneko.token');
    }
  });
});
