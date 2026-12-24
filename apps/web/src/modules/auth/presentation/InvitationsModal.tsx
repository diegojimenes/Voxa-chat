import { useEffect, useState } from 'react';
import type { InvitationQuotaResponseDto } from '@voxa/contracts';
import { ApiError } from '../../../shared/infrastructure/http/api-client';
import { Button, ErrorBanner, Modal } from '../../../shared/ui';
import { authApi } from '../infrastructure/auth.api';
import './invitations-modal.css';

export interface InvitationsModalProps {
  open: boolean;
  onClose: () => void;
}

export function InvitationsModal({ open, onClose }: InvitationsModalProps) {
  const [quota, setQuota] = useState<InvitationQuotaResponseDto | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError(null);
    authApi.getMyInvitationQuota()
      .then(setQuota)
      .catch((cause: unknown) => {
        setError(cause instanceof ApiError ? cause.message : 'Não foi possível carregar seus convites.');
      })
      .finally(() => setLoading(false));
  }, [open]);

  const generate = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await authApi.createMyInvitation();
      setQuota({ createdCount: result.createdCount, remainingCount: result.remainingCount });
      setCodes((current) => [result.code, ...current]);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Não foi possível gerar o convite.');
    } finally {
      setBusy(false);
    }
  };

  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      window.setTimeout(() => setCopied((current) => current === code ? null : current), 1800);
    } catch {
      setError('Não consegui copiar. Selecione o código e copie manualmente.');
    }
  };

  return (
    <Modal open={open} title="Convidar pessoas" onClose={onClose}>
      <div className="voxa-invitations-modal">
        <p>Você pode convidar até 4 pessoas. Cada código libera um cadastro e só pode ser usado uma vez.</p>
        {error ? <ErrorBanner message={error} /> : null}
        {loading ? <p role="status">Carregando seus convites…</p> : (
          <p className="voxa-invitations-modal__quota" aria-live="polite">
            {quota ? `Você gerou ${quota.createdCount} de 4 convites. Restam ${quota.remainingCount}.` : 'Não foi possível consultar seus convites.'}
          </p>
        )}
        <Button onClick={() => void generate()} disabled={loading || busy || quota?.remainingCount === 0}>
          {busy ? 'Gerando…' : 'Gerar convite'}
        </Button>
        {codes.length > 0 ? (
          <>
            <p className="voxa-invitations-modal__notice">
              Copie os códigos agora. Por segurança, eles não poderão ser exibidos novamente depois que você fechar esta janela.
            </p>
            <ul className="voxa-invitations-modal__list" aria-label="Convites gerados nesta sessão">
              {codes.map((code) => (
                <li key={code}>
                  <code>{code}</code>
                  <Button variant="secondary" onClick={() => void copy(code)}>
                    {copied === code ? 'Copiado' : 'Copiar'}
                  </Button>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </Modal>
  );
}
