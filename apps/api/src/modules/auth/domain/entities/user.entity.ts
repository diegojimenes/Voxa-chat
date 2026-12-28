import { DomainError } from '../../../../shared/domain/errors/domain.error';

const USERNAME_PATTERN = /^[a-z0-9_]{3,24}$/;
const EMAIL_MAX_LENGTH = 120;
const BIO_MAX_LENGTH = 220;

function isValidEmail(email: string): boolean {
  if (email.length === 0 || email.length > EMAIL_MAX_LENGTH || /\s/.test(email)) {
    return false;
  }
  const atIndex = email.indexOf('@');
  if (atIndex <= 0 || atIndex !== email.lastIndexOf('@')) {
    return false;
  }
  const domain = email.slice(atIndex + 1);
  const firstDot = domain.indexOf('.');
  const lastDot = domain.lastIndexOf('.');
  return firstDot > 0 && lastDot < domain.length - 1;
}

export interface UserProps {
  id: string;
  username: string;
  displayName: string;
  email: string;
  passwordHash: string;
  avatarUrl: string | null;
  bio?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateUserInput {
  id: string;
  username: string;
  displayName: string;
  email: string;
  passwordHash: string;
  avatarUrl?: string | null;
  bio?: string | null;
  nowIso: string;
}

export interface UpdateUserProfileInput {
  displayName?: string;
  avatarUrl?: string | null;
  bio?: string | null;
  nowIso: string;
}

export interface PublicUserView {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bio?: string | null;
  online: boolean;
}

export interface PrivateUserView extends PublicUserView {
  email: string;
  createdAt: string;
}

export class User {
  private readonly props: UserProps;

  private constructor(props: UserProps) {
    this.props = props;
  }

  static normalizeUsername(raw: string): string {
    return raw.trim().toLowerCase();
  }

  static normalizeEmail(raw: string): string {
    return raw.trim().toLowerCase();
  }

  static create(input: CreateUserInput): User {
    const username = User.normalizeUsername(input.username);
    if (!USERNAME_PATTERN.test(username)) {
      throw new DomainError(
        'VALIDATION_ERROR',
        'O @username deve ter de 3 a 24 caracteres (letras minusculas, numeros e _).',
      );
    }

    const displayName = input.displayName.trim();
    if (displayName.length < 2 || displayName.length > 50) {
      throw new DomainError(
        'VALIDATION_ERROR',
        'O nome de exibicao deve ter entre 2 e 50 caracteres.',
      );
    }

    const email = User.normalizeEmail(input.email);
    if (!isValidEmail(email)) {
      throw new DomainError('VALIDATION_ERROR', 'Informe um e-mail valido.');
    }

    if (!input.passwordHash || input.passwordHash.trim().length === 0) {
      throw new DomainError('VALIDATION_ERROR', 'Hash de senha obrigatorio.');
    }

    const avatarUrl =
      input.avatarUrl !== undefined && input.avatarUrl !== null
        ? input.avatarUrl.trim() || null
        : null;

    const bio =
      input.bio !== undefined && input.bio !== null
        ? input.bio.trim() || null
        : null;
    if (bio && bio.length > BIO_MAX_LENGTH) {
      throw new DomainError(
        'VALIDATION_ERROR',
        `A bio deve ter no maximo ${BIO_MAX_LENGTH} caracteres.`,
      );
    }

    return new User({
      id: input.id,
      username,
      displayName,
      email,
      passwordHash: input.passwordHash,
      avatarUrl,
      bio,
      createdAt: input.nowIso,
      updatedAt: input.nowIso,
    });
  }

  static rehydrate(props: UserProps): User {
    return new User({ ...props, bio: props.bio ?? null });
  }

  get id(): string {
    return this.props.id;
  }

  get username(): string {
    return this.props.username;
  }

  get displayName(): string {
    return this.props.displayName;
  }

  get email(): string {
    return this.props.email;
  }

  get passwordHash(): string {
    return this.props.passwordHash;
  }

  get avatarUrl(): string | null {
    return this.props.avatarUrl;
  }

  get bio(): string | null {
    return this.props.bio ?? null;
  }

  get createdAt(): string {
    return this.props.createdAt;
  }

  get updatedAt(): string {
    return this.props.updatedAt;
  }

  updateProfile(input: UpdateUserProfileInput): User {
    let nextDisplayName = this.props.displayName;
    if (input.displayName !== undefined) {
      const trimmed = input.displayName.trim();
      if (trimmed.length < 2 || trimmed.length > 50) {
        throw new DomainError(
          'VALIDATION_ERROR',
          'O nome de exibicao deve ter entre 2 e 50 caracteres.',
        );
      }
      nextDisplayName = trimmed;
    }

    let nextAvatarUrl = this.props.avatarUrl;
    if (input.avatarUrl !== undefined) {
      if (input.avatarUrl === null) {
        nextAvatarUrl = null;
      } else {
        const trimmedAvatar = input.avatarUrl.trim();
        if (
          trimmedAvatar.length > 0 &&
          !trimmedAvatar.startsWith('http://') &&
          !trimmedAvatar.startsWith('https://') &&
          !trimmedAvatar.startsWith('/api/v1/media/')
        ) {
          throw new DomainError(
            'VALIDATION_ERROR',
            'Avatar deve ser uma URL http(s) ou caminho de midia valido.',
          );
        }
        nextAvatarUrl = trimmedAvatar.length > 0 ? trimmedAvatar : null;
      }
    }

    let nextBio = this.props.bio ?? null;
    if (input.bio !== undefined) {
      if (input.bio === null) {
        nextBio = null;
      } else {
        const trimmedBio = input.bio.trim();
        if (trimmedBio.length > BIO_MAX_LENGTH) {
          throw new DomainError(
            'VALIDATION_ERROR',
            `A bio deve ter no maximo ${BIO_MAX_LENGTH} caracteres.`,
          );
        }
        nextBio = trimmedBio.length > 0 ? trimmedBio : null;
      }
    }

    return new User({
      ...this.props,
      displayName: nextDisplayName,
      avatarUrl: nextAvatarUrl,
      bio: nextBio,
      updatedAt: input.nowIso,
    });
  }

  toPublicView(online: boolean): PublicUserView {
    return {
      id: this.props.id,
      username: this.props.username,
      displayName: this.props.displayName,
      avatarUrl: this.props.avatarUrl,
      bio: this.props.bio ?? null,
      online,
    };
  }

  toPrivateView(online: boolean): PrivateUserView {
    return {
      ...this.toPublicView(online),
      email: this.props.email,
      createdAt: this.props.createdAt,
    };
  }
}
