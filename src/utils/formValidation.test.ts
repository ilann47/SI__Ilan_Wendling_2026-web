import { describe, expect, it, vi } from 'vitest';
import {
  MAX_INT32,
  applyApiFieldErrors,
  extractApiFieldErrors,
  hasBlockingFormErrors,
  isDateRangeInvalid,
  requiredTextError,
  validateDateNotBefore,
  validateOptionalCep,
  validateOptionalEmail,
  validateOptionalPhone,
  wholeNumber,
} from './formValidation';

describe('validação de cadastros operacionais', () => {
  it.each(['', ' ', '-1', '1.5', '1.0', '1e3', '2147483648'])('não converte quantidade inválida %j', (value) => {
    expect(wholeNumber(value, 0)).toBeNull();
  });
  it('aceita zero só quando permitido e respeita o teto recebido do pátio', () => {
    expect(wholeNumber('0', 0)).toBe(0);
    expect(wholeNumber('0', 1)).toBeNull();
    expect(wholeNumber('35', 1, 35)).toBe(35);
    expect(wholeNumber('36', 1, 35)).toBeNull();
    expect(wholeNumber(String(MAX_INT32), 1)).toBe(MAX_INT32);
  });
  it('distingue texto obrigatório de texto excessivo sem bloquear acentos', () => {
    expect(requiredTextError('   ', 'o nome', 120)).toBe('Informe o nome.');
    expect(requiredTextError('a'.repeat(121), 'o nome', 120)).toBe('Use até 120 caracteres.');
    expect(requiredTextError('Pátio São José', 'o nome', 120)).toBeUndefined();
  });
  it('mapeia problem.erros para react-hook-form incluindo subitens indexados', () => {
    const setError = vi.fn();
    const apiError = {
      response: {
        status: 400,
        data: {
          erros: {
            login: 'Login já em uso.',
            'itens[0].quantidade': 'Informe quantidade positiva.',
            campoDesconhecido: 'Ignorado quando filtrado',
          },
        },
      },
    };
    expect(extractApiFieldErrors(apiError)).toEqual({
      login: 'Login já em uso.',
      'itens.0.quantidade': 'Informe quantidade positiva.',
      campoDesconhecido: 'Ignorado quando filtrado',
    });
    const count = applyApiFieldErrors(apiError, setError, {
      allowedFields: ['login', 'itens'],
    });
    expect(count).toBe(2);
    expect(setError).toHaveBeenCalledWith('login', { type: 'server', message: 'Login já em uso.' });
    expect(setError).toHaveBeenCalledWith('itens.0.quantidade', {
      type: 'server',
      message: 'Informe quantidade positiva.',
    });
    expect(hasBlockingFormErrors({ login: { type: 'server', message: 'Login já em uso.' } })).toBe(false);
    expect(hasBlockingFormErrors({ login: { type: 'required', message: 'Obrigatório' } })).toBe(true);
  });
  it('valida contatos opcionais e intervalos de datas', () => {
    expect(validateOptionalEmail('contato@kaneko.com.br')).toBe(true);
    expect(validateOptionalEmail('invalido@')).toBe('Informe um e-mail válido.');
    expect(validateOptionalPhone('(11) 98888-7777')).toBe(true);
    expect(validateOptionalCep('01310-100')).toBe(true);
    expect(isDateRangeInvalid('2026-10-10', '2026-10-09')).toBe(true);
    expect(isDateRangeInvalid('2026-10-10', '2026-10-10')).toBe(false);
    const checkEnd = validateDateNotBefore('dataInicio');
    expect(checkEnd('2026-10-09', { dataInicio: '2026-10-10' })).toBe(
      'A data final não pode ser anterior à data inicial.',
    );
    expect(checkEnd('2026-10-10', { dataInicio: '2026-10-10' })).toBe(true);
  });
});
