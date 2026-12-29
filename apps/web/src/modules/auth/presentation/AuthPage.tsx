import { useRef, useState, type FormEvent } from 'react';
import { loginRequestSchema, registerRequestSchema } from '@voxa/contracts';
import {
  getStoredDesktopServerUrl,
  isTauriRuntime,
  setStoredDesktopServerUrl,
  validateDesktopServerUrl,
  webEnv,
} from '../../../shared/config/env';
import { ApiError } from '../../../shared/infrastructure/http/api-client';
import { resolveServerOrigin } from '../../../shared/infrastructure/http/server-url';
import {
  Button,
  ErrorBanner,
  IconArrowDown,
  IconExternalLink,
  IconGithub,
  IconMoon,
  IconSpaces,
  IconSparkles,
  IconSun,
  IconUsers,
  IconVolume2,
  Input,
  useTheme,
} from '../../../shared/ui';
import { useAuth } from '../application/auth.context';
import { LandingBento } from './components/LandingBento';
import { LandingDownloads } from './components/LandingDownloads';
import { LandingFooter } from './components/LandingFooter';
import { LandingOpenSource } from './components/LandingOpenSource';
import { LandingShowcase } from './components/LandingShowcase';
import { LandingTopbar, VOXA_GITHUB_URL } from './components/LandingTopbar';
import './landing.css';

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
  const formRef = useRef<HTMLFormElement | null>(null);
  const tauriRuntime = isTauriRuntime();
  const activeServerOrigin = resolveServerOrigin(webEnv.apiUrl);
  const [desktopServerInput, setDesktopServerInput] = useState(
    () => getStoredDesktopServerUrl() ?? activeServerOrigin,
  );
  const [desktopServerError, setDesktopServerError] = useState<string | null>(null);

  const handleSaveDesktopServer = () => {
    const validated = validateDesktopServerUrl(desktopServerInput);
    if (!validated) {
      setDesktopServerError('Informe uma URL válida começando com https:// ou http://.');
      return;
    }
    setDesktopServerError(null);
    setStoredDesktopServerUrl(validated);
    window.location.reload();
  };

  const handleResetDesktopServer = () => {
    setDesktopServerError(null);
    setStoredDesktopServerUrl(null);
    window.location.reload();
  };

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setFieldErrors({});
    setSubmitError(null);
  };

  const handleFocusAccess = () => {
    if (mode !== 'login') {
      switchMode('login');
    }
    window.setTimeout(() => {
      formRef.current?.querySelector<HTMLInputElement>('input[name="identifier"]')?.focus();
    }, 0);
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
  const desktopLogoSrc =
    theme === 'dark' ? '/brand/zunir-horizontal-light.png' : '/brand/zunir-horizontal-dark.png';

  const authCard = (
    <section
      id="acesso"
      className={
        tauriRuntime
          ? 'voxa-landing-auth-card voxa-desktop-auth__card voxa-glass-elevated'
          : 'voxa-landing-auth-card voxa-glass-elevated'
      }
      aria-label="Acesso à conta Zunir"
    >
      {tauriRuntime ? (
        <header className="voxa-desktop-auth__header">
          <div className="voxa-desktop-auth__brand">
            <img
              src={desktopLogoSrc}
              alt="Zunir"
              className="voxa-desktop-auth__logo"
              draggable={false}
            />
            <span className="voxa-desktop-auth__subtitle">Comunidades em tempo real</span>
          </div>
          <Button
            variant="secondary"
            iconOnly
            onClick={toggleTheme}
            aria-label={themeToggleLabel}
            title={themeToggleLabel}
          >
            {theme === 'dark' ? <IconSun size={18} /> : <IconMoon size={18} />}
          </Button>
        </header>
      ) : null}

      <div
        className="voxa-landing-auth-card__tabs"
        role="tablist"
        aria-label="Modo de acesso"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'login'}
          className="voxa-landing-auth-card__tab"
          onClick={() => switchMode('login')}
        >
          Entrar
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'register'}
          className="voxa-landing-auth-card__tab"
          onClick={() => switchMode('register')}
        >
          Criar conta
        </button>
      </div>

      {submitError ? <ErrorBanner message={submitError} /> : null}

      <form ref={formRef} className="voxa-landing-auth-card__form" onSubmit={handleSubmit} noValidate>
        {mode === 'login' ? (
          <>
            <Input
              label="E-mail ou @username"
              name="identifier"
              autoComplete="username"
              placeholder="voce@exemplo.com ou @usuario"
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
            <Button type="submit" className="voxa-auth-submit" disabled={submitting}>
              {submitting ? 'Entrando...' : 'Entrar no Zunir'}
            </Button>
          </>
        ) : (
          <>
            <Input
              label="Nome de exibição"
              name="displayName"
              autoComplete="name"
              placeholder="Como você quer aparecer"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              error={fieldErrors.displayName}
            />
            <Input
              label="@username"
              name="username"
              autoComplete="username"
              placeholder="ex.: marina_dev"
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
              label="Código de convite"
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
            <Button type="submit" className="voxa-auth-submit" disabled={submitting}>
              {submitting ? 'Criando conta...' : 'Criar conta'}
            </Button>
          </>
        )}
      </form>

      {!tauriRuntime ? (
        <p className="voxa-landing-auth-card__footer">
          Prefere testar localmente ou rodar sua instância?{' '}
          <a href="#construa">Veja o Quickstart abaixo</a>.
        </p>
      ) : (
        <details className="voxa-desktop-server-config">
          <summary className="voxa-desktop-server-config__summary">
            <span>Servidor conectado</span>
            <code className="voxa-desktop-server-config__origin">{activeServerOrigin}</code>
          </summary>
          <div className="voxa-desktop-server-config__body">
            <Input
              label="URL do servidor Zunir"
              name="desktopServerUrl"
              placeholder="https://seu-servidor.exemplo"
              value={desktopServerInput}
              onChange={(e) => {
                setDesktopServerInput(e.target.value);
                setDesktopServerError(null);
              }}
              error={desktopServerError ?? undefined}
            />
            <div className="voxa-desktop-server-config__actions">
              <Button type="button" onClick={handleSaveDesktopServer}>
                Salvar e recarregar
              </Button>
              <Button type="button" variant="secondary" onClick={handleResetDesktopServer}>
                Restaurar padrão
              </Button>
            </div>
          </div>
        </details>
      )}
    </section>
  );

  if (tauriRuntime) {
    return (
      <main id="topo" className="voxa-desktop-auth">
        {authCard}
      </main>
    );
  }

  return (
    <div id="topo" className="voxa-landing">
      <LandingTopbar />

      <main>
        <section className="voxa-landing-hero" aria-labelledby="landing-hero-title">
          <div className="voxa-landing__container voxa-landing-hero__grid">
            <div className="voxa-landing-hero__copy">
              <span className="voxa-landing-hero__eyebrow">
                <span className="voxa-landing-dot" aria-hidden="true" />
                <span>MIT License · Web + Desktop Nativo</span>
              </span>

              <h1 id="landing-hero-title" className="voxa-landing-hero__headline">
                Comunicação aberta em voz, texto e feed. Pronta para usar — ou para você{' '}
                <span className="voxa-landing-hero__accent">construir em cima</span>.
              </h1>

              <p className="voxa-landing-hero__subtitle">
                O Zunir reúne salas de voz P2P, música sincronizada, mensagens em tempo real e feed
                da comunidade em um ecossistema 100% open source. Use agora no navegador, baixe o
                cliente nativo em Rust ou faça fork para criar sua própria plataforma.
              </p>

              <div className="voxa-landing-hero__ctas">
                <a href="#baixar" className="voxa-landing-btn voxa-landing-btn--primary">
                  <IconArrowDown size={17} />
                  <span>Baixar Desktop</span>
                </a>
                <a
                  href={VOXA_GITHUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="voxa-landing-btn voxa-landing-btn--glass"
                >
                  <IconGithub size={17} />
                  <span>Ver no GitHub</span>
                  <IconExternalLink size={14} />
                </a>
                <a
                  href="#acesso"
                  className="voxa-landing-btn voxa-landing-btn--ghost"
                  onClick={handleFocusAccess}
                >
                  Começar agora
                </a>
              </div>

              <div className="voxa-landing-hero__badges" aria-label="Destaques técnicos">
                <span className="voxa-landing-badge">
                  <IconVolume2 size={14} />
                  <span>Voz WebRTC P2P</span>
                </span>
                <span className="voxa-landing-badge">
                  <IconSparkles size={14} />
                  <span>Desktop Nativo</span>
                </span>
                <span className="voxa-landing-badge">
                  <IconSpaces size={14} />
                  <span>Clean Architecture</span>
                </span>
                <span className="voxa-landing-badge">
                  <IconUsers size={14} />
                  <span>PRs com IA bem-vindos</span>
                </span>
              </div>
            </div>

            {authCard}
          </div>
        </section>

        <LandingBento />
        <LandingShowcase />
        <LandingOpenSource />
        <LandingDownloads />
      </main>

      <LandingFooter />
    </div>
  );
}
