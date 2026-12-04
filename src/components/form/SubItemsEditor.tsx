import { useFieldArray, useFormContext } from 'react-hook-form';
import { Box, Button, IconButton, Paper, Stack, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import type { FieldConfig } from './fieldConfig';
import { FieldRenderer } from './FieldRenderer';
import { defaultValueFor } from './fieldConfig';

interface Props {
  name: string;
  label: string;
  subFields: FieldConfig[];
  disabled?: boolean;
}

export function SubItemsEditor({ name, label, subFields, disabled }: Props) {
  const { control } = useFormContext();
  const { fields, append, remove } = useFieldArray({ control, name });

  const emptyRow = () => {
    const row: Record<string, unknown> = {};
    for (const sf of subFields) row[sf.name] = defaultValueFor(sf);
    return row;
  };

  return (
    <Box>
      <Stack direction="row" alignItems="center" justifyContent="space-between"
        sx={{ mb: 1, px: 1.25, borderRadius: '10px', bgcolor: 'action.hover' }}>
        <Typography component="h3" variant="subtitle2" fontWeight={750} color="primary.main">{label}</Typography>
        <Button size="small" variant="outlined" startIcon={<AddIcon />} disabled={disabled}
          onClick={() => append(emptyRow())}>
          Adicionar
        </Button>
      </Stack>
      <Stack spacing={1}>
        {fields.length === 0 && (
          <Typography variant="body2" color="text.secondary">
            Nenhum item.
          </Typography>
        )}
        {fields.map((row, index) => (
          <Paper key={row.id} variant="outlined" sx={{ p: 1.5 }}>
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', sm: 'repeat(12, 1fr)' },
                gap: 1.5,
                alignItems: 'start',
              }}
            >
              {subFields.map((sf) => (
                <Box key={sf.name} sx={{ gridColumn: { sm: `span ${sf.cols ?? 4}` }, minWidth: 0 }}>
                  <FieldRenderer field={{ ...sf, disabled: disabled || sf.disabled }}
                    namePrefix={`${name}.${index}.`} dense />
                </Box>
              ))}
              <Box sx={{ gridColumn: { sm: 'span 1' }, textAlign: 'right', pt: { xs: 0, sm: '23px' } }}>
                <IconButton color="error" disabled={disabled}
                  onClick={() => remove(index)} aria-label={`Remover item ${index + 1}`}>
                  <DeleteOutlineIcon />
                </IconButton>
              </Box>
            </Box>
          </Paper>
        ))}
      </Stack>
    </Box>
  );
}
