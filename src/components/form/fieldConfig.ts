import type { ContactMask } from './contactMask';

export type FieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'integer'
  | 'money'
  | 'percent'
  | 'date'
  | 'switch'
  | 'select'
  | 'reference'
  | 'password'
  | 'document'
  | 'section'
  | 'subitems';

export interface SelectOption {
  value: string;
  label: string;
}

export interface ReferenceConfig {
  /** Endpoint do recurso referenciado, ex.: '/api/clientes'. */
  basePath: string;
  /** Campo do registro usado como rotulo da opcao. */
  labelField: string;
  /** Campo secundario opcional (mostrado apos um traco). */
  secondaryField?: string;
  /** Parametros extras de filtro na busca de opcoes. */
  params?: Record<string, unknown>;
  /** Consulta contextual quando o destino não possui configuração no registry genérico. */
  readPermissions?: string[];
  /** Parâmetro de busca e limite quando o seletor usa uma consulta contextual. */
  searchField?: string;
  /** A busca do servidor já inclui código e outros campos de referência. */
  searchOnServer?: boolean;
  maxSearchLength?: number;
  /** Cadastro para um seletor que usa outro endpoint; criar não seleciona o registro. */
  createSeparatelyAt?: string;
  /**
   * Copia valores do registro selecionado para outros campos do formulário.
   * A chave é o campo da opção e o valor é o campo de destino.
   */
  inheritFields?: Record<string, string>;
}

export interface FieldConfig {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  /** Largura em colunas (1..12) no grid do formulario. Default 6. */
  cols?: number;
  options?: SelectOption[];
  reference?: ReferenceConfig;
  subFields?: FieldConfig[];
  helperText?: string;
  /** Texto auxiliar exibido especificamente durante a edição de registros existentes. */
  editHelperText?: string;
  defaultValue?: unknown;
  disabled?: boolean;
  /** Bloqueio calculado a partir dos valores atuais do formulario. */
  disabledWhen?: (values: Record<string, unknown>) => boolean;
  /** Mantem o campo editavel na criacao e bloqueia sua troca em registros existentes. */
  disabledOnEdit?: boolean;
  /** Exige preenchimento apenas na criação, tornando o campo opcional na edição. */
  requiredOnCreateOnly?: boolean;
  /** Preserva maiúsculas e minúsculas originais sem converter para CAIXA ALTA. */
  preserveCase?: boolean;
  step?: number;
  /** Limites numéricos. Campos numéricos são não negativos por padrão. */
  min?: number;
  max?: number;
  /** Limite de texto validado sem truncar digitação ou colagem. */
  maxLength?: number;
  /** Teclado adequado ao conteúdo, sem converter o valor em número. */
  inputMode?: 'email' | 'numeric' | 'tel';
  /** Máscara ativa para telefone ou CEP, sem aceitar dígitos acima do limite. */
  contactMask?: ContactMask;
  /** No calendário, impede selecionar datas posteriores a hoje. */
  disableFuture?: boolean;
  /** No calendário, impede selecionar datas anteriores ao valor de outro campo de data do formulário. */
  minDateField?: string;
  /** Validação contextual que pode comparar o campo com outros valores do formulário. */
  validate?: (
    value: unknown,
    values: Record<string, unknown>,
    namePrefix: string,
  ) => true | string;
  /** Campos irmãos que devem disparar novamente a validação contextual. */
  dependsOn?: string[];
  /** Reação ao alterar manualmente o campo para sincronizar campos derivados irmãos. */
  onValueChange?: (
    value: unknown,
    helpers: {
      getValues: (name: string) => unknown;
      setValue: (name: string, value: unknown) => void;
    },
    namePrefix: string,
  ) => void;
  /** Para type 'document': modo fixo de mascara/validacao. Default 'auto'. */
  documentMode?: 'cpf' | 'cnpj' | 'auto';
  /** Para type 'document': nome do campo irmao (ex.: 'tipo') que define CPF/CNPJ. */
  documentTypeFrom?: string;
  /** Para type 'document': aceita CNPJ alfanumérico no cadastro que suporta esse formato. */
  allowAlphanumericCnpj?: boolean;
}

/** Valor inicial de um campo ao abrir o formulario em modo de criacao. */
export function defaultValueFor(field: FieldConfig): unknown {
  if (field.defaultValue !== undefined) return field.defaultValue;
  if (field.type === 'switch') return field.name === 'ativo' ? true : false;
  if (field.type === 'subitems') return [];
  return '';
}
