import { Controller, useFormContext, useWatch } from 'react-hook-form';
import {
  Box,
  FormControlLabel,
  InputAdornment,
  MenuItem,
  Switch,
  Typography,
} from '@mui/material';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import dayjs from 'dayjs';
import type { FieldConfig } from './fieldConfig';
import { ReferenceSelect } from './ReferenceSelect';
import { SubItemsEditor } from './SubItemsEditor';
import { DocumentField } from './DocumentField';
import { normalizeNumericInput } from './NumberField';
import { applyContactMask } from './contactMask';
import { DECIMAL_STEP, exactDecimal } from '../../utils/fixedDecimal';
import { FormField, formFieldSlot } from './FormField';

interface Props {
  field: FieldConfig;
  namePrefix?: string;
  dense?: boolean;
}

const NUMERIC: FieldConfig['type'][] = ['number', 'integer', 'money', 'percent'];

export { normalizeNumericInput } from './NumberField';

export function FieldRenderer({ field, namePrefix = '', dense }: Props) {
  const { clearErrors, control, getValues, setError, setValue } = useFormContext();
  const notifyValueChange = (nextValue: unknown) => {
    field.onValueChange?.(
      nextValue,
      {
        getValues: (target) => getValues(target),
        setValue: (target, val) => setValue(target, val, { shouldDirty: true, shouldValidate: true }),
      },
      namePrefix,
    );
  };
  const formValues = useWatch({ control }) as Record<string, unknown>;
  const disabled = field.disabled || field.disabledWhen?.(formValues);
  const name = `${namePrefix}${field.name}`;
  const size = dense ? 'small' : 'small';
  const isNumeric = NUMERIC.includes(field.type);
  const isMoney = field.type === 'money';
  const isPercent = field.type === 'percent';
  const minimum = isNumeric ? field.min ?? 0 : undefined;
  const maximum = isNumeric ? field.max ?? (isPercent ? 100 : undefined) : undefined;
  const dependencies = field.dependsOn?.map((dependency) => `${namePrefix}${dependency}`);
  // Valores calculados e somente leitura não são entradas do formulário.
  // Uma margem negativa já salva, por exemplo, não invalida a edição do produto.
  const rules = disabled ? {} : {
    required: field.required ? 'Campo obrigatório' : false,
    ...(field.maxLength !== undefined ? {
      maxLength: { value: field.maxLength, message: `Use no máximo ${field.maxLength} caracteres.` },
    } : {}),
    ...(dependencies?.length ? { deps: dependencies } : {}),
    ...(isNumeric ? {
      validate: (value: unknown) => {
        if (value === '' || value === undefined || value === null) return true;
        const parsed = Number(value);
        if (!Number.isFinite(parsed)) return 'Informe um número válido.';
        if (field.type === 'integer' && !Number.isInteger(parsed)) return 'Informe um número inteiro.';
        if (minimum !== undefined && parsed < minimum) return `O valor mínimo é ${minimum}.`;
        if (maximum !== undefined && parsed > maximum) return `O valor máximo é ${maximum}.`;
        if (field.type !== 'integer') {
          try {
            exactDecimal(value, field.label);
          } catch (error) {
            return error instanceof Error ? error.message : 'Informe um número válido.';
          }
        }
        return field.validate?.(value, formValues, namePrefix) ?? true;
      },
    } : field.validate ? {
      validate: (value: unknown) => field.validate?.(value, formValues, namePrefix) ?? true,
    } : {}),
  };

  if (field.type === 'section') {
    return (
      <Box component="header" sx={{ px: 1.75, py: 1.15, borderRadius: '10px', bgcolor: 'action.hover', boxShadow: (theme) => `inset 3px 0 0 ${theme.palette.primary.main}` }}>
        <Typography component="h3" variant="subtitle2" fontWeight={750} color="primary.main">{field.label}</Typography>
        {field.helperText && (
          <Typography variant="body2" color="text.secondary">{field.helperText}</Typography>
        )}
      </Box>
    );
  }

  if (field.type === 'subitems' && field.subFields) {
    return <SubItemsEditor name={name} label={field.label} subFields={field.subFields} disabled={disabled} />;
  }

  if (field.type === 'document') {
    return <DocumentField field={field} namePrefix={namePrefix} dense={dense} />;
  }

  if (field.type === 'switch') {
    return (
      <Controller
        name={name}
        control={control}
        render={({ field: f }) => (
          <FormControlLabel
            control={(
              <Switch
                checked={!!f.value}
                onChange={(e) => f.onChange(e.target.checked)}
                disabled={disabled}
              />
            )}
            label={field.label}
          />
        )}
      />
    );
  }

  if (field.type === 'reference' && field.reference) {
    return (
      <Controller
        name={name}
        control={control}
        rules={rules}
        render={({ field: f, fieldState }) => (
          <ReferenceSelect
            label={field.label}
            value={f.value ?? null}
            onChange={(value, option) => {
              f.onChange(value);
              const inherited = field.reference?.inheritFields;
              if (!inherited || (value != null && !option)) return;
              for (const [source, target] of Object.entries(inherited)) {
                setValue(`${namePrefix}${target}`, value == null ? '' : option?.[source] ?? '', {
                  shouldDirty: true,
                  shouldTouch: true,
                  shouldValidate: true,
                });
              }
            }}
            reference={field.reference!}
            required={field.required}
            disabled={disabled}
            error={fieldState.error?.message}
            helperText={field.helperText}
            reserveHelperSpace={dense}
            stackedLabel
          />
        )}
      />
    );
  }

  if (field.type === 'date') {
    const rawMinDate = field.minDateField ? formValues[`${namePrefix}${field.minDateField}`] : undefined;
    const minDate = typeof rawMinDate === 'string' && rawMinDate ? dayjs(rawMinDate) : undefined;
    return (
      <Controller
        name={name}
        control={control}
        rules={rules}
        render={({ field: f, fieldState }) => (
          <DatePicker
            disabled={disabled}
            disableFuture={field.disableFuture}
            minDate={minDate && minDate.isValid() ? minDate : undefined}
            label={field.label}
            value={f.value ? dayjs(f.value) : null}
            onChange={(d) => f.onChange(d && d.isValid() ? d.format('YYYY-MM-DD') : undefined)}
            slotProps={{
              popper: {
                sx: (theme) => ({ zIndex: theme.zIndex.modal + 1 }),
              },
              textField: {
                ...formFieldSlot,
                fullWidth: true,
                size,
                required: field.required,
                error: !!fieldState.error,
                helperText: fieldState.error?.message || field.helperText || (dense ? ' ' : undefined),
                FormHelperTextProps: dense ? { sx: { minHeight: '1.25rem', mt: 0.5 } } : undefined,
              },
            }}
          />
        )}
      />
    );
  }

  if (field.type === 'select') {
    return (
      <Controller
        name={name}
        control={control}
        rules={rules}
        render={({ field: f, fieldState }) => (
          <FormField
            select
            fullWidth
            size={size}
            label={field.label}
            required={field.required}
            disabled={disabled}
            value={f.value ?? ''}
            onChange={(e) => f.onChange(e.target.value === '' ? undefined : e.target.value)}
            error={!!fieldState.error}
            helperText={fieldState.error?.message || field.helperText || (dense ? ' ' : undefined)}
            FormHelperTextProps={dense ? { sx: { minHeight: '1.25rem', mt: 0.5 } } : undefined}
          >
            <MenuItem value="">
              <em>—</em>
            </MenuItem>
            {(field.options ?? []).map((opt) => (
              <MenuItem key={opt.value} value={opt.value}>
                {opt.label}
              </MenuItem>
            ))}
          </FormField>
        )}
      />
    );
  }

  // Cadastro em CAIXA ALTA: campos de texto viram maiúsculo ao digitar.
  // Exceção: senha (type 'password'), e-mail, login e campos com preserveCase.
  const upper = (field.type === 'text' || field.type === 'textarea')
    && field.name !== 'email'
    && field.name !== 'login'
    && !field.preserveCase;

  return (
    <Controller
      name={name}
      control={control}
      rules={rules}
      render={({ field: f, fieldState }) => (
        <FormField
          fullWidth
          size={size}
          label={field.label}
          required={field.required}
          disabled={disabled}
          type={field.type === 'password' ? 'password' : isNumeric ? 'number' : 'text'}
          multiline={field.type === 'textarea'}
          minRows={field.type === 'textarea' ? 2 : undefined}
          value={f.value ?? ''}
          onFocus={(event) => {
            if (isNumeric && (f.value === 0 || f.value === '0')) event.target.select();
          }}
          onWheel={(event) => {
            if (isNumeric && document.activeElement === event.target) {
              (event.target as HTMLElement).blur();
            }
          }}
          onKeyDown={(event) => {
            if (!isNumeric) return;
            if (['e', 'E', '+'].includes(event.key)
              || (event.key === '-' && minimum !== undefined && minimum >= 0)) {
              event.preventDefault();
            }
          }}
          onChange={(e) => {
            const v = e.target.value;
            if (field.contactMask) {
              const previous = String(f.value ?? '');
              const formatted = applyContactMask(e.target, field.contactMask, previous);
              if (formatted !== previous) f.onChange(formatted);
            } else if (isNumeric) {
              if (v === '' && (e.target as HTMLInputElement).validity?.badInput) {
                setError(name, {
                  type: 'validate',
                  message: 'Valor numérico incompleto ou separador inválido (use vírgula para decimais ou informe apenas o inteiro, ex.: 1).',
                });
                return;
              }
              if (v.startsWith('-') && minimum !== undefined && minimum >= 0) {
                setError(name, { type: 'min', message: `O valor mínimo é ${minimum}.` });
                return;
              }
              clearErrors(name);
              const normalized = v === '' ? undefined : normalizeNumericInput(v);
              f.onChange(normalized);
              notifyValueChange(normalized);
            } else {
              const nextText = upper ? v.toUpperCase() : v;
              f.onChange(nextText);
              notifyValueChange(nextText);
            }
          }}
          inputProps={{
            ...(isNumeric ? {
              step: field.step ?? (field.type === 'integer' ? 1 : DECIMAL_STEP),
              min: minimum,
              max: maximum,
              inputMode: field.type === 'integer' ? 'numeric' : 'decimal',
            } : {}),
            ...(field.inputMode ? { inputMode: field.inputMode } : {}),
            ...(upper ? { style: { textTransform: 'uppercase' } } : {}),
          }}
          error={!!fieldState.error}
          helperText={fieldState.error?.message || field.helperText || (dense ? ' ' : undefined)}
          FormHelperTextProps={dense ? { sx: { minHeight: '1.25rem', mt: 0.5 } } : undefined}
          InputProps={{
            startAdornment: isMoney ? <InputAdornment position="start">R$</InputAdornment> : undefined,
            endAdornment: isPercent ? <InputAdornment position="end">%</InputAdornment> : undefined,
          }}
        />
      )}
    />
  );
}
