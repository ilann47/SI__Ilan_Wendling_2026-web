import { Box } from '@mui/material';
import { FieldRenderer } from './FieldRenderer';
import { defaultValueFor, type FieldConfig } from './fieldConfig';

export function buildResourceDefaults(fields: FieldConfig[], initial?: Record<string, unknown> | null) {
  return Object.fromEntries(fields.map((field) => [field.name, initial?.[field.name] ?? defaultValueFor(field)]));
}

export function buildResourcePayload(
  fields: FieldConfig[],
  values: Record<string, unknown>,
  mode: 'create' | 'edit' = 'create',
  initialValues?: Record<string, unknown> | null,
) {
  const out: Record<string, unknown> = {};
  const hasRecordIdentity = !initialValues || 'id' in initialValues || 'version' in initialValues;
  for (const field of fields) {
    if (
      field.disabled
      || field.disabledWhen?.(values)
      || field.type === 'section'
    ) continue;
    const value = values[field.name];
    if (mode === 'edit') {
      if (field.type === 'password' && (value === '' || value === undefined || value === null)) {
        continue;
      }
      const canClearField = hasRecordIdentity || (!!initialValues && field.name in initialValues);
      const isRequiredInEdit = Boolean(field.required && !field.requiredOnCreateOnly);
      if (
        canClearField
        && !isRequiredInEdit
        && field.type !== 'switch'
        && field.type !== 'password'
        && field.type !== 'subitems'
        && (value === '' || value === undefined)
      ) {
        out[field.name] = null;
        continue;
      }
    }
    if (value !== '' && value !== undefined) out[field.name] = value;
  }
  return out;
}

/** Mesma ordem e grade de campos para cadastros em página ou em diálogo. */
export function ResourceFormFields({ fields, editing = false }: { fields: FieldConfig[]; editing?: boolean }) {
  return <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(12, minmax(0, 1fr))' }, gap: 2, pt: 1 }}>
    {fields.map((field) => {
      const full = ['subitems', 'textarea', 'section'].includes(field.type);
      const cols = full ? 12 : field.cols ?? 6;
      const effectiveField: FieldConfig = editing ? {
        ...field,
        ...(field.disabledOnEdit ? { disabled: true } : {}),
        ...(field.requiredOnCreateOnly ? { required: false } : {}),
        ...(field.editHelperText !== undefined ? { helperText: field.editHelperText } : {}),
      } : field;
      return <Box key={field.name} sx={{ gridColumn: { sm: `span ${cols}` }, minWidth: 0 }}>
        <FieldRenderer field={effectiveField} />
      </Box>;
    })}
  </Box>;
}
