import { useState, type FormEvent } from 'react';
import { loginRequestSchema, registerRequestSchema } from '@voxa/contracts';
import { ApiError } from '../../../shared/infrastructure/http/api-client';
import {
  Button,
  ErrorBanner,
  IconArrowDown,
  IconCompass,
  IconMessageCircle,
  IconMoon,
  IconSpaces,
  IconSun,
  IconVoxaMark,
  Input,
  useTheme,
} from '../../../shared/ui';
import { useAuth } from '../application/auth.context';

type AuthMode = 'login' | 'register';

export function AuthPage() {
  const { login, register } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [mode, setMode] = useState<AuthMode>('login');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setFieldErrors({});
    setSubmitError(null);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFieldErrors({});
    setSubmitError(null);

    if (mode === 'login') {
      const parsed = loginRequestSchema.safeParse({ identifier, password });
      if (!parsed.success) {
        const nextErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
          const key = String(issue.path[0] ?? 'form');
          if (!nextErrors[key]) nextErrors[key] = issue.message;
        }
        setFieldErrors(nextErrors);
        return;
      }

      setSubmitting(true);
      try {
        await login(parsed.data);
      } catch (err) {
        setSubmitError(
          err instanceof ApiError
            ? err.message
            : 'Não foi possível entrar. Verifique seus dados e tente novamente.',
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const parsed = registerRequestSchema.safeParse({
      username,
      displayName,
      email,
      password,
      inviteCode,
    });
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      await register(parsed.data);
    } catch (err) {
      setSubmitError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível concluir o cadastro. Tente novamente.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const themeToggleLabel =
    theme === 'dark' ? 'Alternar para modo claro' : 'Alternar para modo escuro';

  return (
    <main className="voxa-auth-screen">
      <div className="voxa-auth-theme-toggle">
        <Button
          variant="secondary"
          iconOnly
          onClick={toggleTheme}
          aria-label={themeToggleLabel}
          title={themeToggleLabel}
        >
          {theme === 'dark' ? <IconSun size={18} /> : <IconMoon size={18} />}
        </Button>
      </div>

      <div className="voxa-auth-layout">
        <section className="voxa-auth-showcase voxa-glass-elevated" aria-label="Sobre o Voxa">
          <div className="voxa-auth-showcase__brand">
            <span className="voxa-brand-mark voxa-brand-mark--lg" aria-hidden="true">
              <IconVoxaMark size={24} />
            </span>
            <span className="voxa-auth-showcase__wordmark">Voxa</span>
          </div>

          <h1 className="voxa-auth-showcase__headline">
            Um espaço da sua turma. Em voz, texto e feed.
          </h1>
          <p className="voxa-auth-showcase__subtitle">
            Converse, compartilhe e acompanhe as novidades sem espalhar tudo por vários
            aplicativos. O Voxa reúne sua comunidade num lugar simples e acolhedor.
          </p>

          <div className="voxa-auth-features">
            <div className="voxa-auth-feature">
              <span className="voxa-auth-feature__icon" aria-hidden="true">
                <IconSpaces size={17} />
              </span>
              <div>
                <div className="voxa-auth-feature__title">Espaços organizados</div>
                <div className="voxa-auth-feature__desc">
                  Conversas por assunto, salas de voz P2P para até 10 pessoas com tela ao
                  vivo e acesso por código.
                </div>
              </div>
            </div>

            <div className="voxa-auth-feature">
              <span className="voxa-auth-feature__icon" aria-hidden="true">
                <IconMessageCircle size={17} />
              </span>
              <div>
                <div className="voxa-auth-feature__title">Mensagens diretas</div>
                <div className="voxa-auth-feature__desc">
                  Conversas privadas 1:1 em tempo real com presença online e notificações
                  discretas.
                </div>
              </div>
            </div>

            <div className="voxa-auth-feature">
              <span className="voxa-auth-feature__icon" aria-hidden="true">
                <IconCompass size={17} />
              </span>
              <div>
                <div className="voxa-auth-feature__title">Feed simples</div>
                <div className="voxa-auth-feature__desc">
                  Atualizações com texto, imagem e curtidas, sem a distração de
                  comentários.
                </div>
              </div>
            </div>
          </div>

          <p className="voxa-auth-showcase__invite-note">
            Comunidade pequena e protegida: novos cadastros entram por convite.
          </p>

          <div className="voxa-auth-preview-dock" aria-hidden="true">
            <span className="voxa-auth-preview-dock__dot" />
            <span>Sala Geral</span>
            <span className="voxa-badge voxa-tabular">3/10</span>
            <span className="voxa-badge voxa-badge--danger">AO VIVO</span>
          </div>
        </section>

        <section
          className="voxa-auth-card voxa-glass-elevated"
          aria-label="Acesso ao Voxa"
        >
          <header className="voxa-auth-mobile-header">
            <span className="voxa-brand-mark" aria-hidden="true">
              <IconVoxaMark size={18} />
            </span>
            <div>
              <div style={{ fontWeight: 800, fontSize: '1.15rem' }}>Voxa</div>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                Espaços, voz em grupo, mensagens e feed em um só lugar.
              </div>
            </div>
          </header>

          <div className="voxa-auth-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={`voxa-auth-tab ${mode === 'login' ? 'voxa-auth-tab--active' : ''}`}
              onClick={() => switchMode('login')}
            >
              Entrar
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={`voxa-auth-tab ${mode === 'register' ? 'voxa-auth-tab--active' : ''}`}
              onClick={() => switchMode('register')}
            >
              Criar conta
            </button>
          </div>

          {submitError ? (
            <ErrorBanner message={submitError} onDismiss={() => setSubmitError(null)} />
          ) : null}

          <form className="voxa-form" onSubmit={handleSubmit} noValidate>
            {mode === 'login' ? (
              <>
                <Input
                  label="E-mail ou @username"
                  name="identifier"
                  autoComplete="username"
                  placeholder="voce@exemplo.com ou seu_user"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  error={fieldErrors.identifier}
                />
                <Input
                  label="Senha"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Sua senha"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  error={fieldErrors.password}
                />
                <Button
                  type="submit"
                  className="voxa-auth-submit"
                  disabled={submitting}
                >
                  {submitting ? 'Entrando...' : 'Entrar no Voxa'}
                </Button>
              </>
            ) : (
              <>
                <Input
                  label="Nome de exibição"
                  name="displayName"
                  placeholder="Como a turma vai te ver"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  error={fieldErrors.displayName}
                />
                <Input
                  label="@username"
                  name="username"
                  placeholder="ex: marina_dev"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  error={fieldErrors.username}
                />
                <Input
                  label="E-mail"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="voce@exemplo.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  error={fieldErrors.email}
                />
                <Input
                  label="Convite"
                  name="inviteCode"
                  autoComplete="off"
                  placeholder="Cole seu convite"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  error={fieldErrors.inviteCode}
                />
                <Input
                  label="Senha"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Mínimo de 8 caracteres"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  error={fieldErrors.password}
                />
                <Button
                  type="submit"
                  className="voxa-auth-submit"
                  disabled={submitting}
                >
                  {submitting ? 'Criando conta...' : 'Criar conta'}
                </Button>
              </>
            )}
          </form>

          <div className="voxa-auth-download">
            <a
              className="voxa-auth-download__link"
              href="https://diegovps.tech/downloads/voxa-desktop-windows-x64.exe"
              aria-label="Baixar o Voxa Desktop 100% Rust para Windows 64 bits"
            >
              <IconArrowDown size={18} />
              <span>Baixar para Windows (100% Rust)</span>
            </a>
            <a
              className="voxa-auth-download__link"
              href="https://diegovps.tech/downloads/voxa-desktop-linux-x64"
              aria-label="Baixar o Voxa Desktop 100% Rust para Linux 64 bits"
            >
              <IconArrowDown size={18} />
              <span>Baixar para Linux (x64)</span>
            </a>
            <span className="voxa-auth-download__caption">
              Prefere usar no navegador? Entre por aqui. O app desktop nativo em Rust é opcional.
            </span>
          </div>
        </section>
      </div>
    </main>
  );
}
