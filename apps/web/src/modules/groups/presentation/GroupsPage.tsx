import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  PRESENCE_WS_EVENTS,
  createChannelRequestSchema,
  createGroupRequestSchema,
  updateGroupRequestSchema,
  joinGroupRequestSchema,
  type ChannelType,
  type GroupDetailsDto,
  type GroupMemberDto,
  type GroupSummaryDto,
  type PresenceUpdateEventDto,
} from '@voxa/contracts';
import { useVoiceBridge } from '../../../shared/domain/voice-bridge';
import { ApiError } from '../../../shared/infrastructure/http/api-client';
import {
  socketClient,
  type SocketClient,
} from '../../../shared/infrastructure/realtime/socket-client';
import {
  Avatar,
  Badge,
  Button,
  EmptyState,
  ErrorBanner,
  IconAudioLines,
  IconCheck,
  IconCopy,
  IconHash,
  IconHeadphoneOff,
  IconKeyRound,
  IconMessageCircle,
  IconMicOff,
  IconMonitorUp,
  IconPlus,
  IconRefreshCw,
  IconSpaces,
  IconVolume2,
  IconX,
  Input,
  Modal,
  Spinner,
} from '../../../shared/ui';
import { useAuth } from '../../auth/application/auth.context';
import { channelsApi, type ChannelsApi } from '../../channels/infrastructure/channels.api';
import type { MessagingApi } from '../../messaging/infrastructure/messaging.api';
import { ChannelChatPanel } from '../../messaging/presentation/ChannelChatPanel';
import { useNotifications } from '../../notifications/application/notifications.context';
import { groupsApi, type GroupsApi } from '../infrastructure/groups.api';
import './groups.css';

export interface GroupsPageProps {
  api?: GroupsApi;
  channelsClient?: ChannelsApi;
  messagingClient?: MessagingApi;
  socket?: SocketClient;
}

function getSpaceMonogram(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'VX';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

export function GroupsPage({
  api = groupsApi,
  channelsClient = channelsApi,
  messagingClient,
  socket = socketClient,
}: GroupsPageProps) {
  const { user: currentUser } = useAuth();
  const voiceBridge = useVoiceBridge();
  const { unread, clearChannelUnread } = useNotifications();
  const navigate = useNavigate();
  const { groupId: routeGroupId } = useParams<{ groupId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedChannelId = searchParams.get('channelId');

  const [groups, setGroups] = useState<GroupSummaryDto[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(
    routeGroupId ?? null,
  );
  const [groupDetails, setGroupDetails] = useState<GroupDetailsDto | null>(null);
  const [members, setMembers] = useState<GroupMemberDto[]>([]);
  const [selectedTextChannelId, setSelectedTextChannelId] = useState<string | null>(
    null,
  );
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Recolhido por padrão no desktop para liberar espaço ao chat; drawer em < 1100px
  const [membersOpen, setMembersOpen] = useState(false);
  const [sidebarOpenMobile, setSidebarOpenMobile] = useState(false);

  // Modais
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [joinGroupOpen, setJoinGroupOpen] = useState(false);
  const [createChannelOpen, setCreateChannelOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelType, setNewChannelType] = useState<ChannelType>('TEXT');
  const [modalError, setModalError] = useState<string | null>(null);
  const [settingsName, setSettingsName] = useState('');
  const [settingsDescription, setSettingsDescription] = useState('');
  const [settingsImage, setSettingsImage] = useState<File | null>(null);
  const [submittingModal, setSubmittingModal] = useState(false);

  useEffect(() => {
    if (routeGroupId) {
      setSelectedGroupId(routeGroupId);
    }
  }, [routeGroupId]);

  useEffect(() => {
    if (!membersOpen && !sidebarOpenMobile) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMembersOpen(false);
        setSidebarOpenMobile(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
    };
  }, [membersOpen, sidebarOpenMobile]);

  const loadGroups = useCallback(async () => {
    setLoadingGroups(true);
    try {
      const res = await api.list();
      setGroups(res.items);
      if (!routeGroupId && !selectedGroupId && res.items.length > 0) {
        setSelectedGroupId(res.items[0]!.id);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setPageError(err.message);
      }
    } finally {
      setLoadingGroups(false);
    }
  }, [api, routeGroupId, selectedGroupId]);

  useEffect(() => {
    void loadGroups();
  }, [loadGroups]);

  const loadGroupDetailsAndMembers = useCallback(
    async (gid: string) => {
      setLoadingDetails(true);
      try {
        const [detailsRes, membersRes] = await Promise.all([
          api.details(gid),
          api.members(gid),
        ]);
        setGroupDetails(detailsRes.group);
        setMembers(membersRes.items);
        const firstText = detailsRes.group.channels.find((c) => c.type === 'TEXT');
        setSelectedTextChannelId((prev) => {
          if (
            requestedChannelId &&
            detailsRes.group.channels.some(
              (c) => c.id === requestedChannelId && c.type === 'TEXT',
            )
          ) {
            return requestedChannelId;
          }
          if (
            prev &&
            detailsRes.group.channels.some((c) => c.id === prev && c.type === 'TEXT')
          ) {
            return prev;
          }
          return firstText?.id ?? null;
        });
      } catch (err) {
        if (err instanceof ApiError) {
          setPageError(err.message);
        }
      } finally {
        setLoadingDetails(false);
      }
    },
    [api, requestedChannelId],
  );

  useEffect(() => {
    if (!selectedGroupId) {
      setGroupDetails(null);
      setMembers([]);
      setSelectedTextChannelId(null);
      return;
    }
    void loadGroupDetailsAndMembers(selectedGroupId);
  }, [loadGroupDetailsAndMembers, selectedGroupId]);

  useEffect(() => {
    if (!requestedChannelId || !groupDetails) return;
    if (
      groupDetails.channels.some(
        (c) => c.id === requestedChannelId && c.type === 'TEXT',
      )
    ) {
      setSelectedTextChannelId(requestedChannelId);
    }
  }, [groupDetails, requestedChannelId]);

  useEffect(() => {
    return socket.on<PresenceUpdateEventDto>(PRESENCE_WS_EVENTS.UPDATE, (evt) => {
      setMembers((prev) =>
        prev.map((m) =>
          m.user.id === evt.userId
            ? { ...m, user: { ...m.user, online: evt.online } }
            : m,
        ),
      );
    });
  }, [socket]);

  const textChannels = useMemo(
    () => (groupDetails?.channels ?? []).filter((c) => c.type === 'TEXT'),
    [groupDetails],
  );

  const voiceChannels = useMemo(
    () => (groupDetails?.channels ?? []).filter((c) => c.type === 'VOICE'),
    [groupDetails],
  );

  const activeTextChannel = useMemo(
    () => textChannels.find((c) => c.id === selectedTextChannelId) ?? null,
    [selectedTextChannelId, textChannels],
  );

  const handleCreateGroup = async (event: FormEvent) => {
    event.preventDefault();
    setModalError(null);
    const parsed = createGroupRequestSchema.safeParse({
      name: newGroupName,
      description: newGroupDesc.trim() ? newGroupDesc : undefined,
    });
    if (!parsed.success) {
      setModalError(parsed.error.issues[0]?.message ?? 'Dados inválidos.');
      return;
    }

    setSubmittingModal(true);
    try {
      const res = await api.create(parsed.data);
      setGroups((prev) => [...prev, res.group]);
      setSelectedGroupId(res.group.id);
      setGroupDetails(res.group);
      setCreateGroupOpen(false);
      setNewGroupName('');
      setNewGroupDesc('');
      navigate(`/groups/${res.group.id}`);
    } catch (err) {
      setModalError(
        err instanceof ApiError ? err.message : 'Não foi possível criar o espaço.',
      );
    } finally {
      setSubmittingModal(false);
    }
  };

  const handleJoinGroup = async (event: FormEvent) => {
    event.preventDefault();
    setModalError(null);
    const parsed = joinGroupRequestSchema.safeParse({ inviteCode: inviteCodeInput });
    if (!parsed.success) {
      setModalError(parsed.error.issues[0]?.message ?? 'Código de convite inválido.');
      return;
    }

    setSubmittingModal(true);
    try {
      const res = await api.join(parsed.data);
      setGroups((prev) => {
        const exists = prev.some((g) => g.id === res.group.id);
        return exists
          ? prev.map((g) => (g.id === res.group.id ? res.group : g))
          : [...prev, res.group];
      });
      setSelectedGroupId(res.group.id);
      setGroupDetails(res.group);
      setJoinGroupOpen(false);
      setInviteCodeInput('');
      navigate(`/groups/${res.group.id}`);
    } catch (err) {
      setModalError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível entrar no espaço.',
      );
    } finally {
      setSubmittingModal(false);
    }
  };

  const handleCreateChannel = async (event: FormEvent) => {
    event.preventDefault();
    if (!groupDetails) return;
    setModalError(null);

    const parsed = createChannelRequestSchema.safeParse({
      name: newChannelName,
      type: newChannelType,
    });
    if (!parsed.success) {
      setModalError(parsed.error.issues[0]?.message ?? 'Dados inválidos.');
      return;
    }

    setSubmittingModal(true);
    try {
      const res = await channelsClient.create(groupDetails.id, parsed.data);
      setGroupDetails((prev) =>
        prev ? { ...prev, channels: [...prev.channels, res.channel] } : prev,
      );
      if (res.channel.type === 'TEXT') {
        setSelectedTextChannelId(res.channel.id);
      }
      setCreateChannelOpen(false);
      setNewChannelName('');
      setNewChannelType('TEXT');
    } catch (err) {
      setModalError(
        err instanceof ApiError ? err.message : 'Não foi possível criar o canal.',
      );
    } finally {
      setSubmittingModal(false);
    }
  };

  const handleCopyInvite = async () => {
    if (!groupDetails) return;
    try {
      await navigator.clipboard?.writeText(groupDetails.inviteCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard API indisponível
    }
  };

  const handleRegenerateInvite = async () => {
    if (!groupDetails) return;
    setPageError(null);
    try {
      const res = await api.regenerateInvite(groupDetails.id);
      setGroupDetails((prev) =>
        prev ? { ...prev, inviteCode: res.inviteCode } : prev,
      );
    } catch (err) {
      setPageError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível gerar um novo código de convite.',
      );
    }
  };

  const handleLeaveGroup = async () => {
    if (!groupDetails) return;
    setPageError(null);
    try {
      await api.leave(groupDetails.id);
      const remaining = groups.filter((g) => g.id !== groupDetails.id);
      setGroups(remaining);
      const nextId = remaining[0]?.id ?? null;
      setSelectedGroupId(nextId);
      navigate(nextId ? `/groups/${nextId}` : '/groups');
    } catch (err) {
      setPageError(
        err instanceof ApiError ? err.message : 'Não foi possível sair do espaço.',
      );
    }
  };

  const openSettings = () => {
    if (!groupDetails) return;
    setSettingsName(groupDetails.name);
    setSettingsDescription(groupDetails.description ?? '');
    setSettingsImage(null);
    setModalError(null);
    setSettingsOpen(true);
  };

  const handleSaveSettings = async (event: FormEvent) => {
    event.preventDefault();
    if (!groupDetails) return;
    setModalError(null);
    setSubmittingModal(true);
    try {
      let avatarMediaKey: string | null | undefined = groupDetails.avatarUrl ? undefined : null;
      if (settingsImage) {
        const uploaded = await api.uploadSpaceImage(settingsImage);
        avatarMediaKey = uploaded.mediaKey;
      }
      const parsed = updateGroupRequestSchema.safeParse({
        name: settingsName,
        description: settingsDescription,
        ...(avatarMediaKey !== undefined ? { avatarMediaKey } : {}),
      });
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Dados inválidos.');
      const result = await api.update(groupDetails.id, parsed.data);
      setGroupDetails(result.group);
      setGroups((prev) => prev.map((g) => (g.id === result.group.id ? result.group : g)));
      setSettingsOpen(false);
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : (err as Error).message);
    } finally {
      setSubmittingModal(false);
    }
  };

  const handleMemberAction = async (member: GroupMemberDto) => {
    if (!groupDetails || groupDetails.myRole !== 'OWNER') return;
    try {
      if (member.restricted) {
        await api.setRestriction(groupDetails.id, member.user.id, { restricted: false });
      } else {
        await api.setRestriction(groupDetails.id, member.user.id, { restricted: true });
      }
      setMembers((prev) => prev.map((item) => item.user.id === member.user.id ? { ...item, restricted: !member.restricted } : item));
    } catch (err) {
      setPageError(err instanceof ApiError ? err.message : 'Não foi possível atualizar as permissões.');
    }
  };

  const handleRenameChannel = async (channel: GroupDetailsDto['channels'][number]) => {
    if (!groupDetails || groupDetails.myRole !== 'OWNER') return;
    const nextName = window.prompt('Novo nome do canal', channel.name.replace(/^#/, ''))?.trim();
    if (!nextName || nextName === channel.name.replace(/^#/, '')) return;
    try {
      const updated = await channelsClient.rename(groupDetails.id, channel.id, { name: nextName });
      setGroupDetails((current) => current ? { ...current, channels: current.channels.map((item) => item.id === updated.channel.id ? updated.channel : item) } : current);
    } catch (err) {
      setPageError(err instanceof ApiError ? err.message : 'Não foi possível renomear o canal.');
    }
  };

  return (
    <div
      className={`voxa-groups-layout ${
        membersOpen ? 'voxa-groups-layout--members-open' : ''
      }`.trim()}
    >
      {membersOpen || sidebarOpenMobile ? (
        <div
          className="voxa-drawer-backdrop"
          aria-hidden="true"
          onClick={() => {
            setMembersOpen(false);
            setSidebarOpenMobile(false);
          }}
        />
      ) : null}

      <aside
        className={`voxa-spaces-shell voxa-glass-elevated ${
          sidebarOpenMobile ? 'voxa-spaces-shell--open' : ''
        }`.trim()}
        aria-label="Lista de espaços e canais"
      >
        <h1 className="voxa-sr-only">Espaços — Grupos e Canais</h1>

        <nav className="voxa-spaces-rail" aria-label="Meus espaços">
          <div className="voxa-spaces-rail__list">
            {loadingGroups && groups.length === 0 ? (
              <div className="voxa-spaces-rail__loading">
                <Spinner label="Carregando espaços..." />
              </div>
            ) : (
              groups.map((g) => {
                const groupUnread = unread.byGroup[g.id] ?? 0;
                const isActive = g.id === selectedGroupId;
                const roleLabel = g.myRole === 'OWNER' ? 'Dono' : 'Membro';
                return (
                  <button
                    key={g.id}
                    type="button"
                    className={`voxa-space-rail-btn ${
                      isActive ? 'voxa-space-rail-btn--active' : ''
                    } ${groupUnread > 0 ? 'voxa-space-rail-btn--unread' : ''}`.trim()}
                    aria-current={isActive ? 'true' : undefined}
                    title={`${g.name} (${roleLabel})`}
                    aria-label={
                      groupUnread > 0
                        ? `${g.name}, ${groupUnread} mensagens não lidas`
                        : g.name
                    }
                    onClick={() => {
                      setSelectedGroupId(g.id);
                      navigate(`/groups/${g.id}`);
                    }}
                  >
                    <span className="voxa-space-rail-btn__monogram" aria-hidden="true">
                      {getSpaceMonogram(g.name)}
                    </span>
                    {groupUnread > 0 ? (
                      <span
                        className="voxa-space-rail-btn__badge"
                        aria-label={`${groupUnread} mensagens não lidas em ${g.name}`}
                      >
                        {groupUnread > 99 ? '99+' : groupUnread}
                      </span>
                    ) : null}
                  </button>
                );
              })
            )}
          </div>

          <div className="voxa-spaces-rail__actions">
            <button
              type="button"
              className="voxa-space-rail-action voxa-space-rail-action--primary"
              onClick={() => {
                setModalError(null);
                setCreateGroupOpen(true);
              }}
              aria-label="Novo espaço"
              title="Novo espaço"
            >
              <IconPlus size={18} />
            </button>
            <button
              type="button"
              className="voxa-space-rail-action"
              onClick={() => {
                setModalError(null);
                setJoinGroupOpen(true);
              }}
              aria-label="Entrar por código"
              title="Entrar por código"
            >
              <IconKeyRound size={16} />
            </button>
          </div>
        </nav>

        <div className="voxa-space-panel">
          {groupDetails ? (
            <>
              <div className="voxa-space-panel__header">
                <div className="voxa-space-panel__identity">
                  <div className="voxa-space-panel__title-group">
                    <span className="voxa-space-panel__name" title={groupDetails.name}>
                      {groupDetails.name}
                    </span>
                    <Badge tone={groupDetails.myRole === 'OWNER' ? 'accent' : 'neutral'}>
                      {groupDetails.myRole === 'OWNER' ? 'Dono' : 'Membro'}
                    </Badge>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    iconOnly
                    className="voxa-groups-sidebar__close"
                    onClick={() => setSidebarOpenMobile(false)}
                    aria-label="Fechar lista de espaços"
                  >
                    <IconX size={16} />
                  </Button>
                  {groupDetails.myRole === 'OWNER' ? (
                    <Button variant="ghost" size="sm" onClick={openSettings} aria-label="Configurações do espaço">
                      Configurar
                    </Button>
                  ) : null}
                </div>

                {groupDetails.description ? (
                  <p className="voxa-space-panel__desc">{groupDetails.description}</p>
                ) : null}

                <div className="voxa-space-invite-bar">
                  <div className="voxa-space-invite-bar__code">
                    <span className="voxa-space-invite-bar__label">Convite:</span>
                    <span className="voxa-invite-code">{groupDetails.inviteCode}</span>
                  </div>
                  <div className="voxa-space-invite-bar__actions">
                    <button
                      type="button"
                      className="voxa-space-invite-bar__btn"
                      onClick={handleCopyInvite}
                      aria-label="Copiar código de convite"
                      title={copiedCode ? 'Copiado!' : 'Copiar código de convite'}
                    >
                      {copiedCode ? <IconCheck size={13} /> : <IconCopy size={13} />}
                    </button>
                    {groupDetails.myRole === 'OWNER' ? (
                      <button
                        type="button"
                        className="voxa-space-invite-bar__btn"
                        onClick={handleRegenerateInvite}
                        aria-label="Gerar novo código de convite"
                        title="Gerar novo código de convite"
                      >
                        <IconRefreshCw size={13} />
                      </button>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={handleLeaveGroup}
                        aria-label="Sair do espaço"
                      >
                        <span>Sair</span>
                      </Button>
                    )}
                  </div>
                </div>
              </div>

              <div className="voxa-space-panel__channels">
                <div>
                  <div className="voxa-channel-section__head">
                    <span>Conversas</span>
                    {groupDetails.myRole === 'OWNER' ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setModalError(null);
                          setNewChannelType('TEXT');
                          setCreateChannelOpen(true);
                        }}
                      >
                        <IconPlus size={13} />
                        <span>Canal</span>
                      </Button>
                    ) : null}
                  </div>

                  {textChannels.map((channel) => {
                    const channelUnread = unread.byChannel[channel.id] ?? 0;
                    const cleanName = channel.name.replace(/^#/, '');
                    return (
                      <button
                        key={channel.id}
                        type="button"
                        className={`voxa-channel-item ${
                          channel.id === selectedTextChannelId
                            ? 'voxa-channel-item--active'
                            : ''
                        } ${channelUnread > 0 ? 'voxa-channel-item--unread' : ''}`.trim()}
                        onClick={() => {
                          setSelectedTextChannelId(channel.id);
                          clearChannelUnread(channel.id);
                          setSidebarOpenMobile(false);
                          if (requestedChannelId) {
                            setSearchParams({}, { replace: true });
                          }
                        }}
                        onDoubleClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          void handleRenameChannel(channel);
                        }}
                        title={groupDetails.myRole === 'OWNER' ? 'Duplo clique para renomear' : undefined}
                      >
                        <span className="voxa-channel-item__label">
                          <IconHash size={15} />
                          <span className="voxa-channel-item__name">{cleanName}</span>
                        </span>
                        {channelUnread > 0 ? (
                          <span
                            className="voxa-unread-pill"
                            aria-label={`${channelUnread} não lidas em #${cleanName}`}
                          >
                            {channelUnread > 99 ? '99+' : channelUnread}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>

              <div>
                <div className="voxa-channel-section__head">
                  <span>Salas de voz</span>
                  {groupDetails.myRole === 'OWNER' ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setModalError(null);
                        setNewChannelType('VOICE');
                        setCreateChannelOpen(true);
                      }}
                    >
                      <IconPlus size={13} />
                      <span>Voz</span>
                    </Button>
                  ) : null}
                </div>

                <div className="voxa-voice-cards">
                  {voiceChannels.map((channel) => {
                    const occ = voiceBridge.occupancyByChannel[channel.id];
                    const participants = occ?.participants ?? [];
                    const liveCount = occ
                      ? participants.length
                      : channel.activeVoiceCount;
                    const max = channel.maxParticipants ?? 10;
                    const isLiveScreen = Boolean(occ?.activeScreenShareUserId);
                    const isJoined = voiceBridge.activeChannelId === channel.id;
                    const isJoining = voiceBridge.joiningChannelId === channel.id;
                    const isFull = !isJoined && liveCount >= max;

                    const isStageOpenForThisRoom =
                      isJoined && Boolean(voiceBridge.stageExpanded);

                    const actionLabel = isJoined
                      ? isStageOpenForThisRoom
                        ? 'Recolher palco'
                        : 'Abrir palco'
                      : isJoining
                        ? 'Entrando...'
                        : isFull
                          ? 'Sala cheia'
                          : 'Entrar';

                    return (
                      <div
                        key={channel.id}
                        className={`voxa-voice-card ${
                          isJoined ? 'voxa-voice-card--joined' : ''
                        }`.trim()}
                        onDoubleClick={() => void handleRenameChannel(channel)}
                        title={groupDetails.myRole === 'OWNER' ? 'Duplo clique para renomear' : undefined}
                      >
                        <div className="voxa-voice-card__top">
                          <span className="voxa-voice-card__name">
                            <span className="voxa-voice-card__icon" aria-hidden="true">
                              {isJoined ? (
                                <IconAudioLines size={16} />
                              ) : (
                                <IconVolume2 size={16} />
                              )}
                            </span>
                            <span>{channel.name}</span>
                          </span>

                          <span className="voxa-voice-card__badges">
                            {isLiveScreen ? (
                              <Badge tone="danger">
                                <span className="voxa-live-dot" aria-hidden="true" />
                                <span>AO VIVO</span>
                              </Badge>
                            ) : null}
                            <Badge tone={isJoined ? 'success' : isFull ? 'danger' : 'neutral'}>
                              {liveCount}/{max}
                            </Badge>
                          </span>
                        </div>

                        {participants.length > 0 ? (
                          <div className="voxa-voice-participants">
                            {participants.map((p) => (
                              <div
                                key={p.userId}
                                className={`voxa-voice-participant ${
                                  p.speaking ? 'voxa-voice-participant--speaking' : ''
                                }`.trim()}
                              >
                                <span className="voxa-voice-participant__identity">
                                  <span
                                    className={
                                      p.speaking
                                        ? 'voxa-voice-participant__avatar--speaking'
                                        : undefined
                                    }
                                  >
                                    <Avatar
                                      displayName={p.displayName}
                                      avatarUrl={p.avatarUrl}
                                      size={22}
                                    />
                                  </span>
                                  <span>{p.displayName}</span>
                                </span>
                                <span className="voxa-voice-participant__icons">
                                  {p.muted ? (
                                    <IconMicOff size={13} title="Microfone silenciado" />
                                  ) : null}
                                  {p.deafened ? (
                                    <IconHeadphoneOff size={13} title="Áudio silenciado" />
                                  ) : null}
                                  {p.screenSharing ? (
                                    <IconMonitorUp size={13} title="Compartilhando tela" />
                                  ) : null}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : null}

                        <Button
                          size="sm"
                          variant={isJoined ? 'secondary' : 'primary'}
                          className="voxa-voice-card__btn"
                          onClick={() => {
                            setSidebarOpenMobile(false);
                            if (isJoined) {
                              voiceBridge.toggleStageExpanded?.();
                            } else {
                              void voiceBridge.joinChannel(channel.id, channel.name);
                            }
                          }}
                          disabled={isJoining || isFull}
                          aria-label={`${channel.name}: ${actionLabel}`}
                        >
                          {isJoined ? <IconAudioLines size={14} /> : <IconVolume2 size={14} />}
                          <span>{actionLabel}</span>
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </div>
              </div>
            </>
          ) : (
            <div className="voxa-space-panel__empty">
              <div className="voxa-space-panel__empty-head">
                <span className="voxa-space-panel__name">Espaços</span>
                <Button
                  variant="ghost"
                  size="sm"
                  iconOnly
                  className="voxa-groups-sidebar__close"
                  onClick={() => setSidebarOpenMobile(false)}
                  aria-label="Fechar lista de espaços"
                >
                  <IconX size={16} />
                </Button>
              </div>
              <p className="voxa-space-panel__empty-text">
                Crie seu primeiro espaço ou entre usando um código de convite.
              </p>
              <div className="voxa-space-panel__empty-actions">
                <Button
                  size="sm"
                  onClick={() => {
                    setModalError(null);
                    setCreateGroupOpen(true);
                  }}
                >
                  <IconPlus size={14} />
                  <span>Criar espaço</span>
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setModalError(null);
                    setJoinGroupOpen(true);
                  }}
                >
                  <IconKeyRound size={14} />
                  <span>Usar código</span>
                </Button>
              </div>
            </div>
          )}
        </div>
      </aside>

      <section className="voxa-groups-main">
        {pageError ? (
          <ErrorBanner message={pageError} onDismiss={() => setPageError(null)} />
        ) : null}

        {loadingDetails && !groupDetails ? (
          <div className="voxa-groups-empty-shell voxa-glass-reading">
            <Spinner label="Abrindo espaço..." />
          </div>
        ) : activeTextChannel ? (
          <ChannelChatPanel
            groupId={groupDetails?.id}
            channelId={activeTextChannel.id}
            channelName={activeTextChannel.name}
            membersCount={members.length}
            membersOpen={membersOpen}
            onToggleMembers={() => setMembersOpen((prev) => !prev)}
            onOpenSidebar={() => setSidebarOpenMobile(true)}
            api={messagingClient}
            socket={socket}
          />
        ) : (
          <div className="voxa-groups-empty-shell voxa-glass-reading">
            <EmptyState
              icon={<IconSpaces size={26} />}
              badge="Espaços"
              title="Escolha ou crie uma conversa"
              description="Crie um novo espaço ou entre por código para conversar por texto e voz com sua turma."
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  className="voxa-chat-panel__mobile-menu"
                  onClick={() => setSidebarOpenMobile(true)}
                >
                  Abrir espaços
                </Button>
              }
            />
          </div>
        )}
      </section>

      {membersOpen ? (
        <aside
          id="voxa-members-panel"
          className="voxa-groups-members voxa-glass-elevated"
          aria-label="Membros do espaço"
        >
          <div className="voxa-groups-members__head">
            <span className="voxa-channel-section__head" style={{ marginBottom: 0 }}>
              Membros ({members.length})
            </span>
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              onClick={() => setMembersOpen(false)}
              aria-label="Fechar painel de membros"
            >
              <IconX size={15} />
            </Button>
          </div>

          {members.map((member) => (
            <div key={member.user.id} className="voxa-member-row">
              <div className="voxa-member-row__info">
                <Avatar
                  displayName={member.user.displayName}
                  avatarUrl={member.user.avatarUrl}
                  size={30}
                  online={member.user.online}
                />
                <div className="voxa-member-row__names">
                  <div className="voxa-member-row__display">
                    {member.user.displayName}
                  </div>
                  <div className="voxa-member-row__meta">
                    {member.role === 'OWNER' ? 'Dono' : 'Membro'} ·{' '}
                    {member.user.online ? 'Online' : 'Offline'}
                  </div>
                </div>
              </div>
              {currentUser && member.user.id !== currentUser.id ? (
                <div style={{ display: 'flex', gap: 6 }}>
                  <Button size="sm" variant="secondary" onClick={() => { setMembersOpen(false); navigate(`/dms?userId=${member.user.id}`); }} aria-label={`Enviar mensagem para ${member.user.displayName}`}>
                    <IconMessageCircle size={14} />
                    <span>Mensagem</span>
                  </Button>
                  {groupDetails?.myRole === 'OWNER' ? (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => void handleMemberAction(member)}>{member.restricted ? 'Liberar' : 'Restringir'}</Button>
                      <Button size="sm" variant="ghost" onClick={() => { if (window.confirm(`Expulsar ${member.user.displayName}?`)) void api.removeMember(groupDetails.id, member.user.id).then(() => setMembers((prev) => prev.filter((item) => item.user.id !== member.user.id))).catch((err) => setPageError(err instanceof ApiError ? err.message : 'Não foi possível expulsar o membro.')); }}>Expulsar</Button>
                    </>
                  ) : null}
                </div>
              ) : null}
            </div>
          ))}
        </aside>
      ) : null}

      <Modal
        open={settingsOpen}
        title="Configurações do espaço"
        onClose={() => setSettingsOpen(false)}
      >
        <form className="voxa-form" onSubmit={handleSaveSettings}>
          {modalError ? <ErrorBanner message={modalError} /> : null}
          <Input label="Nome do espaço" value={settingsName} onChange={(e) => setSettingsName(e.target.value)} required />
          <Input label="Descrição" value={settingsDescription} onChange={(e) => setSettingsDescription(e.target.value)} />
          <div className="voxa-field">
            <label className="voxa-field__label" htmlFor="space-image">Imagem do espaço</label>
            <input id="space-image" className="voxa-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setSettingsImage(e.target.files?.[0] ?? null)} />
            <small>A imagem não é removida pela limpeza semanal.</small>
          </div>
          <Button type="submit" disabled={submittingModal}>{submittingModal ? 'Salvando...' : 'Salvar configurações'}</Button>
        </form>
      </Modal>

      <Modal
        open={createGroupOpen}
        title="Novo espaço"
        onClose={() => setCreateGroupOpen(false)}
      >
        <form className="voxa-form" onSubmit={handleCreateGroup}>
          {modalError ? <ErrorBanner message={modalError} /> : null}
          <Input
            label="Nome do espaço"
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            placeholder="Ex.: Dev Squad"
            required
          />
          <Input
            label="Descrição (opcional)"
            value={newGroupDesc}
            onChange={(e) => setNewGroupDesc(e.target.value)}
            placeholder="Sobre o que é este espaço?"
          />
          <Button type="submit" disabled={submittingModal}>
            {submittingModal ? 'Criando...' : 'Criar espaço'}
          </Button>
        </form>
      </Modal>

      <Modal
        open={joinGroupOpen}
        title="Entrar por código"
        onClose={() => setJoinGroupOpen(false)}
      >
        <form className="voxa-form" onSubmit={handleJoinGroup}>
          {modalError ? <ErrorBanner message={modalError} /> : null}
          <Input
            label="Código de convite"
            value={inviteCodeInput}
            onChange={(e) => setInviteCodeInput(e.target.value)}
            placeholder="Ex.: AB12CD34"
            required
          />
          <Button type="submit" disabled={submittingModal}>
            {submittingModal ? 'Entrando...' : 'Entrar no espaço'}
          </Button>
        </form>
      </Modal>

      <Modal
        open={createChannelOpen}
        title="Criar canal"
        onClose={() => setCreateChannelOpen(false)}
      >
        <form className="voxa-form" onSubmit={handleCreateChannel}>
          {modalError ? <ErrorBanner message={modalError} /> : null}
          <Input
            label="Nome do canal"
            value={newChannelName}
            onChange={(e) => setNewChannelName(e.target.value)}
            placeholder="Ex.: projetos ou Sala 2"
            required
          />
          <div className="voxa-field">
            <label className="voxa-field__label" htmlFor="new-channel-type">
              Tipo de canal
            </label>
            <select
              id="new-channel-type"
              className="voxa-input"
              value={newChannelType}
              onChange={(e) => setNewChannelType(e.target.value as ChannelType)}
            >
              <option value="TEXT">Conversa de texto</option>
              <option value="VOICE">Sala de voz (até 10 pessoas)</option>
            </select>
          </div>
          <Button type="submit" disabled={submittingModal}>
            {submittingModal ? 'Criando...' : 'Criar canal'}
          </Button>
        </form>
      </Modal>
    </div>
  );
}
