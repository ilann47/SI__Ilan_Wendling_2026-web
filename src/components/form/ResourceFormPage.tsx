import { Button } from '@mui/material';
import { useEffect, useRef } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { applyApiFieldErrors, hasBlockingFormErrors } from '../../utils/formValidation';
import { FormPage } from './FormPage';
import type { FieldConfig } from './fieldConfig';
import { ResourceFormFields, buildResourceDefaults, buildResourcePayload } from './ResourceFormFields';

interface Props<Result> {
  title: string;
  subtitle?: string;
  fields: FieldConfig[];
  submitting?: boolean;
  submitDisabled?: boolean;
  error?: string | null;
  apiError?: unknown;
  initialValues?: Record<string, unknown> | null;
  resetKey?: number;
  onReload?: () => void;
  reloading?: boolean;
  discardLabel?: string;
  guardNavigation?: boolean;
  contextual?: boolean;
  onClose: () => void;
  onSubmit: (values: Record<string, unknown>) => Promise<Result>;
  onSaved?: (result: Result) => void;
}

export function ResourceFormPage<Result>({ title, subtitle, fields, submitting, submitDisabled, error, apiError, initialValues, resetKey,
  onReload, reloading, discardLabel, guardNavigation, contextual, onClose, onSubmit, onSaved }: Props<Result>) {
  const form = useForm<Record<string, unknown>>({ defaultValues: buildResourceDefaults(fields, initialValues), mode: 'onChange' });
  const { errors, isDirty, isValid, isSubmitting } = form.formState;
  const { reset, setError } = form;
  const values = useRef({ fields, initialValues });
  values.current = { fields, initialValues };
  useEffect(() => { reset(buildResourceDefaults(values.current.fields, values.current.initialValues)); }, [reset, resetKey]);
  useEffect(() => {
    if (!apiError) return;
    applyApiFieldErrors(apiError, setError, { allowedFields: values.current.fields.map((f) => f.name) });
  }, [apiError, setError]);
  const allowNavigation = useRef(false);
  const saving = useRef(false);
  const busy = submitting || isSubmitting || reloading;
  const isEdit = !!initialValues;

  const submit = form.handleSubmit(async (formValues) => {
    if (saving.current) return;
    saving.current = true;
    try {
      const result = await onSubmit(buildResourcePayload(fields, formValues, isEdit ? 'edit' : 'create', initialValues));
      allowNavigation.current = true;
      if (onSaved) onSaved(result);
      else onClose();
    } catch (cause) {
      applyApiFieldErrors(cause, setError, { allowedFields: fields.map((f) => f.name) });
    } finally {
      saving.current = false;
    }
  });

  return <FormProvider {...form}>
    <FormPage title={title} description={subtitle} busy={busy} dirty={isDirty}
      submitDisabled={!isValid || hasBlockingFormErrors(errors) || submitDisabled}
      discardLabel={discardLabel} error={error} guardNavigation={guardNavigation} contextual={contextual}
      navigationAllowed={() => allowNavigation.current} onClose={onClose} onSubmit={submit} noValidate
      recoveryAction={onReload ? <Button color="inherit" size="small" disabled={busy} onClick={onReload}>Recarregar dados</Button> : undefined}>
      <ResourceFormFields fields={fields} editing={isEdit} />
    </FormPage>
  </FormProvider>;
}
