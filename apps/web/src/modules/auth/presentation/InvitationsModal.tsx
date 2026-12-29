import { useEffect, useRef, useState } from 'react';
import type { InvitationQuotaResponseDto } from '@voxa/contracts';
import { ApiError } from '../../../shared/infrastructure/http/api-client';
import {
  Button,
  ErrorBanner,
  IconCheck,
  IconCopy,
  IconKeyRound,
  IconPlus,
  IconUserPlus,
  Modal,
} from '../../../shared/ui';
import { authApi } from '../infrastructure/auth.api';
import './invitations-modal.css';

export interface InvitationsModalProps {
  open: boolean;
  onClose: () => void;
}

interface GeneratedInvitation {
  code: string;
  createdAtLabel: string;
}

function formatCurrentTime(): string {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date());
  } catch {
    return 'agora';
  }
}

export function InvitationsModal({ open, onClose }: InvitationsModalProps) {
  const [quota, setQuota] = useState<InvitationQuotaResponseDto | null>(null);
  const [codes, setCodes] = useState<GeneratedInvitation[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError(null);
    authApi
      .getMyInvitationQuota()
      .then((data) => {
        if (active) setQuota(data);
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(
            cause instanceof ApiError
              ? cause.message
              : 'Não foi possível carregar seus convites.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open]);

  const totalQuota = quota ? Math.max(1, quota.createdCount + quota.remainingCount) : 4;
  const usedCount = quota?.createdCount ?? 0;
  const remainingCount = quota?.remainingCount ?? 0;
  const progressPercent = Math.min(100, Math.round((usedCount / totalQuota) * 100));
  const limitReached = Boolean(quota && remainingCount === 0);

  const generate = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await authApi.createMyInvitation();
      setQuota({ createdCount: result.createdCount, remainingCount: result.remainingCount });
      setCodes((current) => [
        { code: result.code, createdAtLabel: formatCurrentTime() },
        ...current,
      ]);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Não foi possível gerar o convite.');
    } finally {
      setBusy(false);
    }
  };

  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedCode((current) => (current === code ? null : current));
      }, 2000);
    } catch {
      setError('Não consegui copiar. Selecione o código e copie manualmente.');
    }
  };

  return (
    <Modal
      open={open}
      title="Convidar amigos"
      subtitle="Convites de uso único para novos cadastros no Zunir."
      icon={<IconUserPlus size={18} />}
      onClose={onClose}
    >
      <div className="voxa-invitations-modal">
        {error ? <ErrorBanner message={error} onDismiss={() => setError(null)} /> : null}

        <section className="voxa-invitations-quota" aria-label="Cota de convites">
          <div className="voxa-invitations-quota__row">
            <span className="voxa-invitations-quota__label">Cota pessoal</span>
            {loading ? (
              <span className="voxa-invitations-quota__meta" role="status">
                Carregando…
              </span>
            ) : quota ? (
              <span className="voxa-invitations-quota__meta voxa-tabular" aria-live="polite">
                <strong>
                  {usedCount} de {totalQuota} usados
                </strong>{' '}
                · {limitReached ? 'Limite atingido' : `Restam ${remainingCount}`}
              </span>
            ) : (
              <span className="voxa-invitations-quota__meta">Indisponível</span>
            )}
          </div>

          <div
            className="voxa-invitations-progress"
            role="progressbar"
            aria-label="Convites utilizados"
            aria-valuemin={0}
            aria-valuemax={totalQuota}
            aria-valuenow={usedCount}
          >
            <div
              className={`voxa-invitations-progress__bar ${
                limitReached ? 'voxa-invitations-progress__bar--full' : ''
              }`.trim()}
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </section>

        <div className="voxa-invitations-actions">
          <p className="voxa-invitations-actions__hint">
            Cada código libera 1 conta e expira assim que for usado.
          </p>
          <Button
            className="voxa-invitations-actions__btn"
            onClick={() => void generate()}
            disabled={loading || busy || limitReached}
          >
            <IconPlus size={15} />
            <span>
              {busy
                ? 'Gerando…'
                : limitReached
                  ? 'Limite atingido'
                  : 'Gerar convite'}
            </span>
          </Button>
        </div>

        {codes.length > 0 ? (
          <div className="voxa-invitations-codes">
            <p className="voxa-invitations-notice">
              Copie os códigos agora. Por segurança, eles não poderão ser exibidos novamente
              depois que você fechar esta janela.
            </p>
            <ul
              className="voxa-invitations-list"
              aria-label="Convites gerados nesta sessão"
            >
              {codes.map((item) => {
                const isCopied = copiedCode === item.code;
                return (
                  <li key={item.code} className="voxa-invitations-item">
                    <div className="voxa-invitations-item__main">
                      <code className="voxa-invitations-item__code">{item.code}</code>
                      <div className="voxa-invitations-item__meta">
                        <span className="voxa-invitations-status">Disponível</span>
                        <span className="voxa-invitations-item__time">
                          Gerado às {item.createdAtLabel}
                        </span>
                      </div>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void copy(item.code)}
                      aria-label={isCopied ? `Código ${item.code} copiado` : `Copiar código ${item.code}`}
                    >
                      {isCopied ? <IconCheck size={14} /> : <IconCopy size={14} />}
                      <span>{isCopied ? 'Copiado!' : 'Copiar'}</span>
                    </Button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : !loading ? (
          <div className="voxa-invitations-empty">
            <span className="voxa-invitations-empty__icon" aria-hidden="true">
              <IconKeyRound size={18} />
            </span>
            <p>
              Nenhum código gerado nesta sessão. Clique em <strong>Gerar convite</strong> para
              criar um novo acesso.
            </p>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
