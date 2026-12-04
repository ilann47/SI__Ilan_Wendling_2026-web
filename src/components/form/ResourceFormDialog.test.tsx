import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { FieldConfig } from './fieldConfig';
import { buildResourcePayload, ResourceFormDialog } from './ResourceFormDialog';

describe('ResourceFormDialog', () => {
  it('mantém os rótulos associados e os campos na ordem do cadastro', () => {
    render(<ResourceFormDialog open title="Novo cadastro" onClose={vi.fn()} onSubmit={vi.fn()} fields={[
      { name: 'nome', label: 'Nome', type: 'text' },
      { name: 'codigo', label: 'Código', type: 'text' },
    ]} />);
    const fields = screen.getAllByRole('textbox');
    expect(fields.map((field) => field.id)).toEqual([
      screen.getByLabelText('Nome').id,
      screen.getByLabelText('Código').id,
    ]);
    for (const input of fields) {
      const field = input.closest('[data-slot="kaneko-form-field"]');
      expect(field?.firstElementChild).toHaveAttribute('for', input.id);
      expect(field?.firstElementChild).toHaveAttribute('data-shrink', 'true');
    }
  });

  it('omite campos desconhecidos e disabled sem perder false, zero ou null', () => {
    const fields: FieldConfig[] = [
      { name: 'nome', label: 'Nome', type: 'text' },
      { name: 'ativo', label: 'Ativo', type: 'switch' },
      { name: 'quantidadeMinima', label: 'Minimo', type: 'number' },
      { name: 'categoriaId', label: 'Categoria', type: 'reference' },
      { name: 'custo', label: 'Custo', type: 'money', disabled: true },
      { name: '_totais', label: 'Totais', type: 'section' },
      { name: 'observacao', label: 'Observacao', type: 'text' },
    ];

    expect(buildResourcePayload(fields, {
      nome: 'PRODUTO',
      ativo: false,
      quantidadeMinima: 0,
      categoriaId: null,
      custo: 99,
      _totais: 'nao enviar',
      observacao: '',
      organizationId: 42,
      version: 7,
    })).toEqual({
      nome: 'PRODUTO',
      ativo: false,
      quantidadeMinima: 0,
      categoriaId: null,
    });
  });

  it('oferece recarga explicita quando a versao fica desatualizada', async () => {
    const reload = vi.fn();
    render(
      <ResourceFormDialog
        open
        title="Editar Produto"
        fields={[{ name: 'nome', label: 'Nome', type: 'text' }]}
        initialValues={{ nome: 'ORIGINAL' }}
        conflictMessage="O cadastro mudou no servidor."
        onReload={reload}
        onClose={() => undefined}
        onSubmit={() => undefined}
      />,
    );

    expect(screen.getByText('O cadastro mudou no servidor.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Recarregar dados' }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('bloqueia uma identidade imutavel somente durante a edicao', () => {
    const field: FieldConfig = {
      name: 'produtoId',
      label: 'Produto',
      type: 'text',
      disabledOnEdit: true,
    };
    const { rerender } = render(
      <ResourceFormDialog
        open
        title="Novo vinculo"
        fields={[field]}
        onClose={() => undefined}
        onSubmit={() => undefined}
      />,
    );
    expect(screen.getByRole('textbox', { name: 'Produto' })).toBeEnabled();

    rerender(
      <ResourceFormDialog
        open
        title="Editar vinculo"
        fields={[field]}
        initialValues={{ produtoId: 10 }}
        onClose={() => undefined}
        onSubmit={() => undefined}
      />,
    );
    expect(screen.getByRole('textbox', { name: 'Produto' })).toBeDisabled();
  });

  it('confirma antes de descartar um cadastro alterado', async () => {
    const close = vi.fn();
    const user = userEvent.setup();
    render(
      <ResourceFormDialog
        open
        title="Nova ordem"
        fields={[{ name: 'numero', label: 'Número', type: 'text' }]}
        onClose={close}
        onSubmit={() => undefined}
      />,
    );

    await user.type(screen.getByRole('textbox', { name: 'Número' }), 'OC-1');
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(close).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Descartar alterações?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Descartar cadastro' }));
    expect(close).toHaveBeenCalledOnce();
  });

  it('fecha sem confirmação quando o formulário permanece intacto', async () => {
    const close = vi.fn();
    render(
      <ResourceFormDialog
        open
        title="Novo cadastro"
        fields={[{ name: 'nome', label: 'Nome', type: 'text' }]}
        onClose={close}
        onSubmit={() => undefined}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(close).toHaveBeenCalledOnce();
    expect(screen.queryByRole('heading', { name: 'Descartar alterações?' })).not.toBeInTheDocument();
  });

  it('comunica o salvamento e bloqueia novas acoes enquanto envia', () => {
    render(
      <ResourceFormDialog
        open
        title="Novo cadastro"
        fields={[{ name: 'nome', label: 'Nome', type: 'text' }]}
        submitting
        onClose={() => undefined}
        onSubmit={() => undefined}
      />,
    );

    expect(screen.getByRole('button', { name: 'Salvando…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Salvando…' })).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('progressbar', { name: 'Salvando cadastro' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    expect(screen.getByRole('form')).toHaveAttribute('aria-busy', 'true');
  });

  it('substitui o zero inicial ao preencher um valor monetário', async () => {
    const user = userEvent.setup();
    render(
      <ResourceFormDialog
        open
        title="Nova ordem"
        fields={[{ name: 'frete', label: 'Frete', type: 'money', defaultValue: 0 }]}
        onClose={() => undefined}
        onSubmit={() => undefined}
      />,
    );

    const frete = screen.getByRole('spinbutton', { name: 'Frete' });
    await user.click(frete);
    await user.type(frete, '25');
    expect(frete).toHaveValue(25);
  });

  it('normaliza zeros à esquerda mesmo quando o navegador mantém o zero inicial', () => {
    render(
      <ResourceFormDialog
        open
        title="Nova ordem"
        fields={[{ name: 'despesas', label: 'Outras despesas', type: 'money', defaultValue: 0 }]}
        onClose={() => undefined}
        onSubmit={() => undefined}
      />,
    );

    const despesas = screen.getByRole('spinbutton', { name: 'Outras despesas' });
    fireEvent.change(despesas, { target: { value: '011' } });

    expect(despesas).toHaveDisplayValue('11');
  });

  it('recusa valores monetários negativos com erro no próprio campo', async () => {
    const submit = vi.fn();
    render(
      <ResourceFormDialog
        open
        title="Novo lançamento"
        fields={[{ name: 'valorUnitario', label: 'Valor unitário', type: 'money', required: true }]}
        onClose={() => undefined}
        onSubmit={submit}
      />,
    );

    const input = screen.getByRole('spinbutton', { name: 'Valor unitário' });
    fireEvent.change(input, { target: { value: '-3' } });

    expect(submit).not.toHaveBeenCalled();
    expect(await screen.findByText('O valor mínimo é 0.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    expect(input).toHaveAttribute('min', '0');
    expect(input).toHaveValue(null);
  });

  it('valida percentuais entre zero e cem', async () => {
    const submit = vi.fn();
    render(
      <ResourceFormDialog
        open
        title="Nova condição"
        fields={[{ name: 'percentual', label: 'Percentual', type: 'percent' }]}
        onClose={() => undefined}
        onSubmit={submit}
      />,
    );

    const input = screen.getByRole('spinbutton', { name: 'Percentual' });
    fireEvent.change(input, { target: { value: '101' } });

    expect(submit).not.toHaveBeenCalled();
    expect(await screen.findByText('O valor máximo é 100.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    expect(input).toHaveAttribute('min', '0');
    expect(input).toHaveAttribute('max', '100');
  });

  it('bloqueia a sétima casa de valores e preserva a sexta no envio', async () => {
    const submit = vi.fn();
    render(<ResourceFormDialog open title="Novo serviço"
      fields={[{ name: 'valorPadrao', label: 'Valor padrão', type: 'money', required: true }]}
      onClose={() => undefined} onSubmit={submit} />);
    const input = screen.getByRole('spinbutton', { name: 'Valor padrão' });
    const salvar = screen.getByRole('button', { name: 'Salvar' });
    expect(input).toHaveAttribute('step', '0.000001');
    fireEvent.change(input, { target: { value: '0.0000001' } });
    expect(await screen.findByText(/até seis casas decimais/)).toBeInTheDocument();
    expect(salvar).toBeDisabled();
    fireEvent.click(salvar);
    expect(submit).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '0.000001' } });
    await userEvent.click(salvar);
    expect(submit).toHaveBeenCalledWith({ valorPadrao: '0.000001' });
  });

  it('preserva margem calculada negativa na leitura sem bloquear a edição nem enviar a margem', async () => {
    const submit = vi.fn();
    render(<ResourceFormDialog open title="Editar produto"
      fields={[
        { name: 'nome', label: 'Nome', type: 'text', required: true },
        { name: 'percentualLucro', label: '% Lucro', type: 'percent', disabled: true },
      ]}
      initialValues={{ nome: 'PRODUTO', percentualLucro: -0.000001 }}
      onClose={() => undefined} onSubmit={submit} />);
    const margin = screen.getByRole('spinbutton', { name: '% Lucro' });
    expect(margin).toBeDisabled();
    expect(margin).toHaveValue(-0.000001);
    fireEvent.change(screen.getByRole('textbox', { name: 'Nome' }), { target: { value: 'PRODUTO NOVO' } });
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(submit).toHaveBeenCalledWith({ nome: 'PRODUTO NOVO' });
  });

  it('preserva letras minúsculas no campo login e quando preserveCase é verdadeiro', async () => {
    const submit = vi.fn();
    const user = userEvent.setup();
    render(
      <ResourceFormDialog
        open
        title="Novo usuário"
        fields={[
          { name: 'nome', label: 'Nome', type: 'text', required: true },
          { name: 'login', label: 'Login', type: 'text', required: true, preserveCase: true },
        ]}
        onClose={() => undefined}
        onSubmit={submit}
      />,
    );

    await user.type(screen.getByRole('textbox', { name: 'Nome' }), ' Joao Silva ');
    await user.type(screen.getByRole('textbox', { name: 'Login' }), 'joao.silva');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(submit).toHaveBeenCalledWith({
      nome: ' JOAO SILVA ',
      login: 'joao.silva',
    });
  });

  it('envia null para campos opcionais limpos na edição, omite senha vazia e respeita disabledWhen', () => {
    const fields: FieldConfig[] = [
      { name: 'nome', label: 'Nome', type: 'text', required: true },
      { name: 'senha', label: 'Senha', type: 'password', required: true, requiredOnCreateOnly: true },
      { name: 'email', label: 'E-mail', type: 'text' },
      { name: 'ativo', label: 'Ativo', type: 'switch' },
      {
        name: 'campoCondicional',
        label: 'Condicional',
        type: 'text',
        disabledWhen: (vals) => vals.ativo === false,
      },
    ];

    expect(buildResourcePayload(fields, {
      nome: 'MARIA',
      senha: '',
      email: '',
      ativo: false,
      campoCondicional: 'NAO_ENVIAR',
    }, 'edit')).toEqual({
      nome: 'MARIA',
      email: null,
      ativo: false,
    });
  });

  it('destaca erros de campo retornados em problem.erros pela API', async () => {
    const submit = vi.fn().mockRejectedValue({
      response: {
        status: 400,
        data: {
          erros: {
            login: 'Este login já está cadastrado.',
          },
        },
      },
    });
    const user = userEvent.setup();
    render(
      <ResourceFormDialog
        open
        title="Novo usuário"
        fields={[{ name: 'login', label: 'Login', type: 'text', required: true, preserveCase: true }]}
        onClose={() => undefined}
        onSubmit={submit}
      />,
    );

    await user.type(screen.getByRole('textbox', { name: 'Login' }), 'joao.silva');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Este login já está cadastrado.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Login' })).toHaveAttribute('aria-invalid', 'true');
  });
});
