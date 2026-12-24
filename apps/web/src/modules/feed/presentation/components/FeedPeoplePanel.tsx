import { useEffect, useState, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import {
  Avatar,
  Button,
  IconSearch,
  IconUserCheck,
  IconUserPlus,
  IconX,
} from '../../../../shared/ui';
import type { PublicUserDto } from '../../domain/feed.types';
import type { FeedApi } from '../../infrastructure/feed.api';

export interface FeedPeoplePanelProps {
  api: FeedApi;
  currentUserId?: string;
  followingCount: number;
  followersCount: number;
  followStateMap: Record<string, boolean>;
  followInFlight: Record<string, boolean>;
  onToggleFollow: (userId: string, currentlyFollowing: boolean) => Promise<void>;
  searchInputRef?: RefObject<HTMLInputElement | null>;
}

export function FeedPeoplePanel({
  api,
  currentUserId,
  followingCount,
  followersCount,
  followStateMap,
  followInFlight,
  onToggleFollow,
  searchInputRef,
}: FeedPeoplePanelProps) {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<PublicUserDto[]>([]);
  const [searchResults, setSearchResults] = useState<PublicUserDto[] | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (typeof api.getUserSuggestions !== 'function') return;

    api
      .getUserSuggestions(8)
      .then((res) => {
        if (!cancelled) {
          setSuggestions(res.items);
        }
      })
      .catch(() => {
        // Falha silenciosa em sugestões iniciais
      });

    return () => {
      cancelled = true;
    };
  }, [api]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchResults(null);
      setLoading(false);
      return;
    }

    if (typeof api.searchUsers !== 'function') return;

    const controller = new AbortController();
    setLoading(true);
    const timer = window.setTimeout(() => {
      api
        .searchUsers(trimmed, 12, controller.signal)
        .then((res) => {
          setSearchResults(res.items);
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setSearchResults([]);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setLoading(false);
          }
        });
    }, 260);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [api, query]);

  const rawList = searchResults !== null ? searchResults : suggestions;
  const visiblePeople = rawList.filter((person) => person.id !== currentUserId);
  const hasQuery = query.trim().length > 0;

  return (
    <section
      className="voxa-feed-discovery voxa-glass-elevated"
      aria-label="Encontrar pessoas"
    >
      <div className="voxa-feed-discovery__head">
        <h2 className="voxa-feed-discovery__title">Encontrar pessoas</h2>
        <span className="voxa-feed-discovery__stats voxa-tabular">
          Seguindo {followingCount} · Seguidores {followersCount}
        </span>
      </div>

      <div className="voxa-feed-search">
        <IconSearch size={15} className="voxa-feed-search__icon" />
        <input
          ref={searchInputRef}
          type="search"
          className="voxa-feed-search__input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar pessoas por @ ou nome..."
          aria-label="Buscar pessoas para seguir"
        />
        {hasQuery ? (
          <button
            type="button"
            className="voxa-feed-search__clear"
            onClick={() => setQuery('')}
            aria-label="Limpar busca de pessoas"
          >
            <IconX size={13} />
          </button>
        ) : null}
      </div>

      {loading ? (
        <p className="voxa-feed-discovery__hint">Buscando pessoas…</p>
      ) : visiblePeople.length === 0 ? (
        <p className="voxa-feed-discovery__hint">
          {hasQuery
            ? 'Nenhuma pessoa encontrada.'
            : 'Use a busca acima para encontrar amigos pelo @.'}
        </p>
      ) : (
        <div className="voxa-feed-discovery__list">
          {visiblePeople.map((person) => {
            const isFollowing =
              followStateMap[person.id] ?? Boolean(person.isFollowing);
            const busy = Boolean(followInFlight[person.id]);

            return (
              <div key={person.id} className="voxa-person-row">
                <Link
                  to={`/u/${person.username}`}
                  className="voxa-person-row__identity voxa-person-row__identity-link"
                >
                  <Avatar
                    displayName={person.displayName}
                    avatarUrl={person.avatarUrl}
                    size={34}
                    online={person.online}
                  />
                  <div className="voxa-person-row__names">
                    <span className="voxa-person-row__display">
                      {person.displayName}
                    </span>
                    <span className="voxa-person-row__handle">
                      @{person.username}
                    </span>
                  </div>
                </Link>

                <Button
                  type="button"
                  size="sm"
                  variant={isFollowing ? 'secondary' : 'primary'}
                  disabled={busy}
                  aria-pressed={isFollowing}
                  aria-label={
                    isFollowing
                      ? `Seguindo ${person.displayName}`
                      : `Seguir ${person.displayName}`
                  }
                  onClick={() => {
                    void onToggleFollow(person.id, isFollowing);
                  }}
                >
                  {isFollowing ? (
                    <>
                      <IconUserCheck size={14} />
                      <span>Seguindo</span>
                    </>
                  ) : (
                    <>
                      <IconUserPlus size={14} />
                      <span>Seguir</span>
                    </>
                  )}
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
