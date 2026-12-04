import type { FieldErrors, FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { getApiProblem } from '../api/client';

export const MAX_INT32 = 2_147_483_647;

export const TELEFONE_BR_REGEX = /^(?:\+55 ?)?(?:\([1-9]\d\) ?|[1-9]\d[ -]?)\d{4,5}[ -]?\d{4}$/;
export const EMAIL_CONTATO_REGEX = /^[^\s@.,;<>"]+(?:\.[^\s@.,;<>"]+)*@(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z\d](?:[a-z\d-]*[a-z\d])?$/i;
export const CEP_BR_REGEX = /^\d{5}-?\d{3}$/;

export function optionalPattern(pattern: RegExp, message: string) {
  return (value: unknown) => value == null || value === '' || pattern.test(String(value)) || message;
}

export const validateOptionalPhone = optionalPattern(
  TELEFONE_BR_REGEX,
  'Informe um telefone com DDD e 10 ou 11 dígitos.',
);

export const validateOptionalEmail = optionalPattern(
  EMAIL_CONTATO_REGEX,
  'Informe um e-mail válido.',
);

export const validateOptionalCep = optionalPattern(
  CEP_BR_REGEX,
  'Informe um CEP de 8 dígitos.',
);

export function validateDateNotBefore(
  startField: string,
  message = 'A data final não pode ser anterior à data inicial.',
) {
  return (value: unknown, values: Record<string, unknown>, namePrefix = ''): true | string => {
    const start = values[`${namePrefix}${startField}`] ?? values[startField];
    if (!value || !start) return true;
    return String(value) >= String(start) ? true : message;
  };
}

export function isDateRangeInvalid(start?: string | null, end?: string | null): boolean {
  if (!start || !end) return false;
  return end < start;
}

export function wholeNumber(value: string, min: number, max = MAX_INT32): number | null {
  if (!/^\d+$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : null;
}

export function requiredTextError(value: string, label: string, max: number): string | undefined {
  if (!value.trim()) return `Informe ${label}.`;
  if (value.length > max) return `Use até ${max} caracteres.`;
  return undefined;
}

export function normalizeApiFieldPath(field: string): string {
  return field.trim().replace(/\[(\d+)\]/g, '.$1');
}

export function extractApiFieldErrors(
  error: unknown,
  aliases?: Record<string, string>,
): Record<string, string> {
  const erros = getApiProblem(error)?.erros;
  if (!erros || typeof erros !== 'object') return {};
  const mapped: Record<string, string> = {};
  for (const [rawKey, rawMessage] of Object.entries(erros)) {
    const message = typeof rawMessage === 'string' ? rawMessage.trim() : '';
    if (!message) continue;
    const normalized = normalizeApiFieldPath(rawKey);
    const target = aliases?.[normalized] ?? aliases?.[rawKey] ?? normalized;
    if (target) mapped[target] = message;
  }
  return mapped;
}

export function applyApiFieldErrors<TFieldValues extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<TFieldValues>,
  options?: {
    allowedFields?: Iterable<string>;
    aliases?: Record<string, string>;
  },
): number {
  const mapped = extractApiFieldErrors(error, options?.aliases);
  const allowed = options?.allowedFields ? new Set(options.allowedFields) : null;
  let applied = 0;
  for (const [field, message] of Object.entries(mapped)) {
    const rootField = field.split('.')[0];
    if (allowed && !allowed.has(field) && !allowed.has(rootField)) continue;
    setError(field as Path<TFieldValues>, { type: 'server', message });
    applied += 1;
  }
  return applied;
}

export function hasBlockingFormErrors(errors: FieldErrors): boolean {
  for (const value of Object.values(errors)) {
    if (!value || typeof value !== 'object') continue;
    if ('type' in value && typeof value.type === 'string') {
      if (value.type !== 'server') return true;
    } else if (hasBlockingFormErrors(value as FieldErrors)) {
      return true;
    }
  }
  return false;
}
