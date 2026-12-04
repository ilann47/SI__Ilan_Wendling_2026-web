import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import LogoutIcon from '@mui/icons-material/Logout';
import { type ResourceConfig } from '../components/crud/resourceConfig';
import { validateDateNotBefore } from '../utils/formValidation';
import { cols } from './columns';
import { tipoVeiculoOptions, statusMensalistaOptions } from './options';

export const tarifasConfig: ResourceConfig = {
  key: 'tarifas',
  basePath: '/api/tarifas',
  tenantAware: true,
  permissions: {
    read: ['operations:read'],
    create: ['operations:manage'],
    update: ['operations:manage'],
    delete: ['operations:manage'],
  },
  singular: 'Tarifa',
  plural: 'Tarifas',
  grammaticalGender: 'feminine',
  subtitle: 'Valores de hora, diária e mensalidade do pátio.',
  searchFilter: 'descricao',
  defaultSort: 'descricao,asc',
  columns: [
    cols.id(),
    cols.text('descricao', 'Descrição'),
    cols.money('valorHora', 'Valor/hora'),
    cols.money('valorDiaria', 'Diária'),
    cols.money('valorMensalidade', 'Mensalidade'),
    cols.number('toleranciaMin', 'Tolerância (min)'),
    cols.bool('ativo', 'Ativo'),
  ],
  filters: [
    { name: 'descricao', label: 'Descrição', type: 'text' },
    { name: 'ativo', label: 'Situação', type: 'boolean' },
  ],
  fields: [
    { name: 'descricao', label: 'Descrição', type: 'text', required: true, cols: 6 },
    { name: 'valorHora', label: 'Valor/hora', type: 'money', required: true, cols: 3 },
    { name: 'valorDiaria', label: 'Diária', type: 'money', required: true, cols: 3 },
    { name: 'valorMensalidade', label: 'Mensalidade', type: 'money', required: true, cols: 3 },
    { name: 'toleranciaMin', label: 'Tolerância (min)', type: 'integer', cols: 3 },
    { name: 'ativo', label: 'Ativo', type: 'switch', cols: 3 },
  ],
};

export const veiculosConfig: ResourceConfig = {
  key: 'veiculos',
  basePath: '/api/veiculos',
  tenantAware: true,
  permissions: {
    read: ['operations:read'],
    create: ['operations:manage'],
    update: ['operations:manage'],
    delete: ['operations:manage'],
  },
  requiredAllPermissions: {
    create: ['customers:read'],
    update: ['customers:read'],
  },
  singular: 'Veículo',
  plural: 'Veículos',
  searchFilter: 'placa',
  subtitle: 'Placas vinculadas a clientes do contexto ativo.',
  unavailableRelations: ['Movimentações do veículo'],
  defaultSort: 'placa,asc',
  columns: [
    cols.id(),
    cols.text('placa', 'Placa', { flex: 0, width: 120 }),
    cols.text('modelo', 'Modelo'),
    cols.text('cor', 'Cor', { flex: 0, width: 110 }),
    cols.text('tipo', 'Tipo', { flex: 0, width: 100 }),
    cols.text('clienteNome', 'Cliente'),
    cols.bool('ativo', 'Ativo'),
  ],
  filters: [
    { name: 'placa', label: 'Placa', type: 'text' },
    { name: 'clienteId', label: 'Cliente', type: 'reference', reference: { basePath: '/api/clientes', labelField: 'nome' } },
    { name: 'ativo', label: 'Situação', type: 'boolean' },
  ],
  fields: [
    { name: 'placa', label: 'Placa', type: 'text', required: true, maxLength: 10, cols: 3 },
    { name: 'tipo', label: 'Tipo', type: 'select', cols: 3, options: tipoVeiculoOptions, defaultValue: 'CARRO' },
    { name: 'modelo', label: 'Modelo', type: 'text', cols: 3 },
    { name: 'cor', label: 'Cor', type: 'text', cols: 3 },
    {
      name: 'clienteId',
      label: 'Cliente',
      type: 'reference',
      cols: 6,
      helperText: 'Opcional. Identifica o responsável pelo veículo.',
      reference: { basePath: '/api/clientes', labelField: 'nome' },
    },
    { name: 'ativo', label: 'Ativo', type: 'switch', cols: 3 },
    { name: 'observacao', label: 'Observação', type: 'textarea' },
  ],
};

export const mensalistasConfig: ResourceConfig = {
  key: 'mensalistas',
  basePath: '/api/mensalistas',
  tenantAware: true,
  permissions: {
    read: ['operations:read'],
    create: ['operations:manage'],
    update: ['operations:manage'],
    delete: ['operations:manage'],
  },
  requiredAllPermissions: {
    create: ['customers:read'],
    update: ['customers:read'],
  },
  singular: 'Mensalista',
  plural: 'Mensalistas',
  subtitle: 'Contratos mensais de vaga e veículo. Para ativar um contrato de cliente cadastrado pela nota fiscal, informe telefone ou e-mail em Clientes.',
  unavailableRelations: ['Cobranças geradas', 'Movimentações do contrato'],
  filters: [
    { name: 'clienteId', label: 'Cliente', type: 'reference', reference: { basePath: '/api/clientes', labelField: 'nome' } },
    { name: 'status', label: 'Situação', type: 'select', options: statusMensalistaOptions },
  ],
  columns: [
    cols.id(),
    cols.text('clienteNome', 'Cliente'),
    cols.text('veiculoPlaca', 'Veículo', { flex: 0, width: 130 }),
    cols.money('valorMensal', 'Mensalidade'),
    cols.date('dataInicio', 'Início'),
    cols.status('status', 'Status'),
  ],
  rowActions: [
    {
      key: 'mensalidade',
      label: 'Gerar mensalidade',
      icon: <ReceiptLongIcon />,
      method: 'post',
      pathSuffix: (row) => `/${row.id}/mensalidade`,
      payloadAs: 'params',
      formFields: [{ name: 'vencimento', label: 'Vencimento', type: 'date' }],
      visible: (row) => row.status === 'ATIVO',
    },
  ],
  fields: [
    {
      name: 'clienteId',
      label: 'Cliente',
      type: 'reference',
      required: true,
      cols: 6,
      reference: { basePath: '/api/clientes', labelField: 'nome' },
    },
    {
      name: 'veiculoId',
      label: 'Veículo',
      type: 'reference',
      required: true,
      cols: 6,
      reference: { basePath: '/api/veiculos', labelField: 'placa', secondaryField: 'modelo' },
    },
    { name: 'valorMensal', label: 'Mensalidade', type: 'money', required: true, cols: 4 },
    { name: 'dataInicio', label: 'Início', type: 'date', cols: 4 },
    {
      name: 'dataFim',
      label: 'Fim',
      type: 'date',
      cols: 4,
      dependsOn: ['dataInicio'],
      validate: validateDateNotBefore('dataInicio', 'A data final não pode ser anterior à data de início.'),
    },
    { name: 'status', label: 'Situação', type: 'select', cols: 4, options: statusMensalistaOptions, defaultValue: 'ATIVO' },
  ],
};

export const movimentacoesConfig: ResourceConfig = {
  key: 'movimentacoes',
  basePath: '/api/movimentacoes',
  tenantAware: true,
  permissions: { read: ['operations:read'] },
  singular: 'Movimentação',
  plural: 'Movimentações',
  grammaticalGender: 'feminine',
  subtitle: 'Entradas e saídas do pátio com cobrança disponível.',
  unavailableRelations: ['Documento de cobrança', 'Pátio de origem detalhado'],
  filters: [
    { name: 'status', label: 'Situação', type: 'select', options: [
      { value: 'ABERTO', label: 'Aberto' },
      { value: 'FECHADO', label: 'Fechado' },
      { value: 'CANCELADO', label: 'Cancelado' },
    ] },
  ],
  canCreate: false,
  canEdit: false,
  canDelete: false,
  columns: [
    cols.id(),
    cols.text('veiculoPlaca', 'Veículo', { flex: 0, width: 130 }),
    cols.text('tipo', 'Tipo', { flex: 0, width: 120 }),
    cols.datetime('dataEntrada', 'Entrada'),
    cols.datetime('dataSaida', 'Saída'),
    cols.money('valorCobrado', 'Cobrado'),
    cols.status('status', 'Status'),
  ],
  rowActions: [
    {
      key: 'saida',
      label: 'Registrar saída',
      icon: <LogoutIcon />,
      method: 'post',
      pathSuffix: (row) => `/${row.id}/saida`,
      confirm: 'Registrar a saída deste veículo e calcular a cobrança?',
      visible: (row) => row.status === 'ABERTO',
    },
  ],
  fields: [],
};

export const patioConfigs = [tarifasConfig, veiculosConfig, mensalistasConfig, movimentacoesConfig];
