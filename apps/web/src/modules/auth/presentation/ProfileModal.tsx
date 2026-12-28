import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MAX_IMAGE_SIZE_BYTES, USER_BIO_MAX_LENGTH, updateProfileRequestSchema } from '@voxa/contracts';
import { ApiError } from '../../../shared/infrastructure/http/api-client';
import { toServerRelativeAssetPath } from '../../../shared/infrastructure/http/server-url';
import { Avatar, Button, ErrorBanner, Input, Modal } from '../../../shared/ui';
import { useAuth } from '../application/auth.context';

export interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
}

export function ProfileModal({ open, onClose }: ProfileModalProps) {
  const { user, updateProfile, uploadAvatar } = useAuth();
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl ?? '');
  const [bio, setBio] = useState(user?.bio ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [selectedAvatar, setSelectedAvatar] = useState<File | null>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open && user) {
      setDisplayName(user.displayName);
      setAvatarUrl(user.avatarUrl ?? '');
      setBio(user.bio ?? '');
      setSelectedAvatar(null);
      setError(null);
    }
  }, [open, user]);

  if (!user) {
    return null;
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    const normalizedAvatarUrl = toServerRelativeAssetPath(avatarUrl);
    const payload = {
      displayName: displayName.trim(),
      avatarUrl: normalizedAvatarUrl,
      bio: bio.trim().length > 0 ? bio.trim() : null,
    };

    const parsed = updateProfileRequestSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Dados de perfil inválidos.');
      return;
    }

    setSaving(true);
    try {
      const uploadedAvatar = selectedAvatar
        ? await uploadAvatar(selectedAvatar)
        : null;
      const normalizedUploadedUrl = uploadedAvatar
        ? (toServerRelativeAssetPath(uploadedAvatar.url) ?? uploadedAvatar.url)
        : null;
      await updateProfile({
        ...parsed.data,
        ...(normalizedUploadedUrl ? { avatarUrl: normalizedUploadedUrl } : {}),
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Não foi possível salvar o perfil.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} title="Editar perfil" onClose={onClose}>
      <div className="voxa-profile-preview">
        <Avatar
          displayName={displayName || user.displayName}
          avatarUrl={avatarUrl.trim() || null}
          size={50}
          online={user.online}
        />
        <div>
          <div className="voxa-profile-preview__name">
            {displayName || user.displayName}
          </div>
          <div className="voxa-profile-preview__meta">
            @{user.username} · {user.email}
          </div>
        </div>
      </div>

      {error ? (
        <div style={{ marginBottom: 14 }}>
          <ErrorBanner message={error} onDismiss={() => setError(null)} />
        </div>
      ) : null}

      <form className="voxa-form" onSubmit={handleSubmit}>
        <Input
          label="Nome de exibição"
          name="profileDisplayName"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />
        <Input
          label="Link da foto de perfil (opcional)"
          name="profileAvatarUrl"
          placeholder="https://exemplo.com/sua-foto.png"
          value={avatarUrl}
          onChange={(e) => setAvatarUrl(e.target.value)}
        />
        <div className="voxa-field">
          <label className="voxa-field__label" htmlFor="profile-avatar-file">
            Ou envie uma foto do dispositivo
          </label>
          <input
            ref={avatarInputRef}
            id="profile-avatar-file"
            name="profileAvatarFile"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-describedby="profile-avatar-file-help"
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              if (!file) {
                setSelectedAvatar(null);
                return;
              }
              if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
                setError('Escolha uma imagem JPG, PNG ou WebP.');
                event.target.value = '';
                setSelectedAvatar(null);
                return;
              }
              if (file.size > MAX_IMAGE_SIZE_BYTES) {
                setError('A foto deve ter no maximo 5 MB.');
                event.target.value = '';
                setSelectedAvatar(null);
                return;
              }
              setError(null);
              setSelectedAvatar(file);
              setAvatarUrl('');
            }}
          />
          <div id="profile-avatar-file-help" className="voxa-field__hint">
            JPG, PNG ou WebP, ate 5 MB. O servidor tambem valida o conteudo real do arquivo.
          </div>
          {selectedAvatar ? (
            <div className="voxa-field__hint">Selecionada: {selectedAvatar.name}</div>
          ) : null}
        </div>
        <div className="voxa-field">
          <label className="voxa-field__label" htmlFor="profile-bio-input">
            Bio
          </label>
          <textarea
            id="profile-bio-input"
            className="voxa-input"
            rows={3}
            maxLength={USER_BIO_MAX_LENGTH}
            placeholder="Conte um pouco sobre você..."
            aria-label="Bio"
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            style={{ resize: 'vertical', minHeight: 76, paddingTop: 10, paddingBottom: 10 }}
          />
          <div
            className="voxa-tabular"
            style={{
              textAlign: 'right',
              fontSize: '0.74rem',
              color: bio.length >= 190 ? 'var(--warning-text)' : 'var(--text-muted)',
            }}
          >
            {bio.length}/{USER_BIO_MAX_LENGTH}
          </div>
        </div>
        <div className="voxa-modal__actions">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? 'Salvando...' : 'Salvar alterações'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
