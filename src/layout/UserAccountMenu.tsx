import { useId, useState, type FormEvent, type MouseEvent } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Divider,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import BusinessOutlinedIcon from '@mui/icons-material/BusinessOutlined';
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import LockResetOutlinedIcon from '@mui/icons-material/LockResetOutlined';
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined';
import PowerSettingsNewIcon from '@mui/icons-material/PowerSettingsNew';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { api, describeError } from '../api/client';
import { AppDialog } from '../components/common/AppDialog';
import { useSnackbar } from '../components/SnackbarProvider';
import { useColorMode } from '../context/ColorModeContext';
import { getThemeTokens } from '../theme/hubTokens';
import { extractApiFieldErrors } from '../utils/formValidation';

type Props = {
  variant?: 'header' | 'hub';
};

/** Menu de conta no padrão Hub YES7, com troca de organização Kaneko. */
export function UserAccountMenu({ variant = 'header' }: Props) {
  const navigate = useNavigate();
  const { notify } = useSnackbar();
  const { mode, toggle } = useColorMode();
  const colors = getThemeTokens(mode);
  const { user, activeOrganization, organizations, logout, selectOrganization, openOrganizationSelection } = useAuth();
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);
  const [switchingOrganizationId, setSwitchingOrganizationId] = useState<number | null>(null);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [passwordErrors, setPasswordErrors] = useState<Record<string, string>>({});
  const [passwordAlert, setPasswordAlert] = useState<string | null>(null);
  const [changingPassword, setChangingPassword] = useState(false);
  const passwordFormId = useId();

  const openPasswordDialog = () => {
    setAnchor(null);
    setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    setPasswordErrors({});
    setPasswordAlert(null);
    setPasswordOpen(true);
  };

  const closePasswordDialog = () => {
    if (changingPassword) return;
    setPasswordOpen(false);
  };

  const submitPasswordChange = async (event: FormEvent) => {
    event.preventDefault();
    if (changingPassword) return;
    const errors: Record<string, string> = {};
    if (!passwordForm.currentPassword) errors.currentPassword = 'Informe a senha atual.';
    if (passwordForm.newPassword.length < 6) {
      errors.newPassword = 'A nova senha deve ter pelo menos 6 caracteres.';
    }
    if (passwordForm.confirmPassword !== passwordForm.newPassword) {
      errors.confirmPassword = 'A confirmação não confere com a nova senha.';
    }
    setPasswordErrors(errors);
    setPasswordAlert(null);
    if (Object.keys(errors).length > 0) return;

    setChangingPassword(true);
    try {
      await api.post('/api/v1/me/password', {
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      setPasswordOpen(false);
      notify('Senha alterada com sucesso.', 'success');
    } catch (cause) {
      const mapped = extractApiFieldErrors(cause);
      setPasswordErrors(mapped);
      if (Object.keys(mapped).length === 0) {
        setPasswordAlert(describeError(cause));
      }
    } finally {
      setChangingPassword(false);
    }
  };

  const userName = user?.login ?? 'Operador';
  const roleLabel = user?.perfil === 'ADMIN'
    ? 'Administrador'
    : user?.perfil === 'USUARIO'
      ? 'Usuário'
      : 'Operador';
  const initials = userName.slice(0, 1).toUpperCase();
  const open = Boolean(anchor);
  const close = () => setAnchor(null);
  const handleOpen = (e: MouseEvent<HTMLElement>) => setAnchor(e.currentTarget);

  return (
    <>
      <Button
        onClick={handleOpen}
        endIcon={<KeyboardArrowDownIcon sx={{ display: { xs: 'none', sm: 'inline-flex' } }} />}
        aria-label="Conta"
        aria-haspopup="menu"
        aria-expanded={open ? 'true' : undefined}
        sx={{
          color: `var(--kaneko-header-fg, ${colors.text})`,
          fontWeight: 600,
          fontSize: variant === 'hub' ? '0.875rem' : '0.8rem',
          px: { xs: 0.5, sm: 1 },
          minWidth: 44,
          minHeight: 44,
          gap: 1,
          textTransform: 'none',
          '&:hover': { bgcolor: `var(--kaneko-header-hover, ${colors.sidebarHover})` },
        }}
      >
        <Avatar
          sx={{
            width: 34,
            height: 34,
            background: `var(--kaneko-header-fg, ${colors.actionFill})`,
            color: 'var(--kaneko-header-avatar-fg, #fff)',
            fontSize: '0.72rem',
            fontWeight: 800,
          }}
        >
          {initials}
        </Avatar>
        <Box sx={{ display: { xs: 'none', sm: 'block' }, textAlign: 'left', lineHeight: 1.15 }}>
          <Typography sx={{ fontWeight: 750, fontSize: '0.8rem', color: 'inherit' }}>
            {userName.split(/[.@]/)[0]}
          </Typography>
          <Typography sx={{ fontSize: '0.65rem', color: `var(--kaneko-header-muted, ${colors.textMuted})`, fontWeight: 600 }}>
            {roleLabel}
          </Typography>
        </Box>
      </Button>

      <Menu
        anchorEl={anchor}
        open={open}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{
          paper: {
            sx: {
              mt: 1,
              minWidth: 260,
              maxWidth: 'calc(100vw - 24px)',
              border: `1px solid ${colors.border}`,
            },
          },
        }}
      >
        <Box sx={{ px: 2, py: 1.25 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>{userName}</Typography>
          <Typography variant="caption" color="text.secondary">{roleLabel}</Typography>
          {activeOrganization && (
            <Typography variant="caption" display="block" color="text.secondary" sx={{ mt: 0.35 }}>
              {activeOrganization.tradeName || activeOrganization.legalName}
            </Typography>
          )}
        </Box>
        <Divider />
        <MenuItem
          onClick={() => {
            toggle();
            close();
          }}
          sx={{ display: { xs: 'flex', sm: 'none' }, minHeight: 48 }}
        >
          <ListItemIcon>
            {mode === 'light' ? <DarkModeOutlinedIcon fontSize="small" /> : <LightModeOutlinedIcon fontSize="small" />}
          </ListItemIcon>
          <ListItemText primary={mode === 'light' ? 'Modo escuro' : 'Modo claro'} />
        </MenuItem>
        {organizations.length > 0 && (
          <>
            <MenuItem
              sx={{ minHeight: 48 }}
              onClick={() => {
                close();
                openOrganizationSelection();
                navigate('/app');
              }}
            >
              <ListItemIcon><BusinessOutlinedIcon fontSize="small" /></ListItemIcon>
              <ListItemText primary="Escolher ou criar organização" />
            </MenuItem>
            {organizations.length > 1 && (
              <Typography variant="overline" color="text.secondary" sx={{ px: 2, pt: 1, display: 'block' }}>
                Trocar rapidamente
              </Typography>
            )}
            {organizations
              .filter((organization) => organization.organizationId !== activeOrganization?.organizationId)
              .map((organization) => (
                <MenuItem
                  key={organization.organizationId}
                  disabled={switchingOrganizationId !== null}
                  sx={{ minHeight: 48 }}
                  onClick={async () => {
                    setSwitchingOrganizationId(organization.organizationId);
                    try {
                      await selectOrganization(organization.organizationId);
                      close();
                      navigate('/app');
                    } catch (cause) {
                      notify(describeError(cause), 'error');
                    } finally {
                      setSwitchingOrganizationId(null);
                    }
                  }}
                >
                  <ListItemIcon><BusinessOutlinedIcon fontSize="small" /></ListItemIcon>
                  <ListItemText primary={organization.tradeName || organization.legalName} />
                </MenuItem>
              ))}
            <Divider />
          </>
        )}
        <MenuItem
          sx={{ minHeight: 48 }}
          onClick={openPasswordDialog}
        >
          <ListItemIcon><LockResetOutlinedIcon fontSize="small" /></ListItemIcon>
          <ListItemText primary="Alterar senha" />
        </MenuItem>
        <MenuItem
          sx={{ minHeight: 48 }}
          onClick={() => {
            close();
            logout();
            navigate('/login');
          }}
        >
          <ListItemIcon><PowerSettingsNewIcon fontSize="small" /></ListItemIcon>
          <ListItemText primary="Sair" />
        </MenuItem>
      </Menu>
      <AppDialog
        open={passwordOpen}
        onClose={closePasswordDialog}
        title="Alterar senha"
        maxWidth="xs"
        busy={changingPassword}
        actions={(
          <>
            <Button variant="outlined" onClick={closePasswordDialog} disabled={changingPassword}>
              Cancelar
            </Button>
            <Button form={passwordFormId} type="submit" variant="contained" disabled={changingPassword}>
              {changingPassword ? 'Salvando…' : 'Salvar nova senha'}
            </Button>
          </>
        )}
      >
        <Stack component="form" id={passwordFormId} spacing={2} onSubmit={(e) => void submitPasswordChange(e)} noValidate>
          {passwordAlert && <Alert severity="error">{passwordAlert}</Alert>}
          <TextField
            label="Senha atual"
            type="password"
            value={passwordForm.currentPassword}
            onChange={(e) => {
              setPasswordErrors((curr) => ({ ...curr, currentPassword: '' }));
              setPasswordForm((curr) => ({ ...curr, currentPassword: e.target.value }));
            }}
            error={Boolean(passwordErrors.currentPassword)}
            helperText={passwordErrors.currentPassword}
            required
            fullWidth
            autoComplete="current-password"
          />
          <TextField
            label="Nova senha"
            type="password"
            value={passwordForm.newPassword}
            onChange={(e) => {
              setPasswordErrors((curr) => ({ ...curr, newPassword: '' }));
              setPasswordForm((curr) => ({ ...curr, newPassword: e.target.value }));
            }}
            error={Boolean(passwordErrors.newPassword)}
            helperText={passwordErrors.newPassword || 'Mínimo de 6 caracteres.'}
            required
            fullWidth
            autoComplete="new-password"
          />
          <TextField
            label="Confirmar nova senha"
            type="password"
            value={passwordForm.confirmPassword}
            onChange={(e) => {
              setPasswordErrors((curr) => ({ ...curr, confirmPassword: '' }));
              setPasswordForm((curr) => ({ ...curr, confirmPassword: e.target.value }));
            }}
            error={Boolean(passwordErrors.confirmPassword)}
            helperText={passwordErrors.confirmPassword}
            required
            fullWidth
            autoComplete="new-password"
          />
        </Stack>
      </AppDialog>
    </>
  );
}
