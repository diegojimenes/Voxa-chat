import type { ConnectionDto, ConnectionListResponseDto } from '@voxa/contracts';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import type { UserConnectionRepository } from '../../domain/repositories/user-connection.repository';
import { toConnectionDto } from '../connection-dto.helper';

export class ListConnectionsUseCase {
  constructor(
    private readonly connections: UserConnectionRepository,
    private readonly userProfiles: UserProfileReaderPort,
  ) {}

  async execute(viewerUserId: string): Promise<ConnectionListResponseDto> {
    const records = await this.connections.listForUser(viewerUserId);
    const peerIds = records.map((r) => r.getPeerId(viewerUserId));
    const profiles = await this.userProfiles.findPublicByIds(peerIds);

    const connected: ConnectionDto[] = [];
    const incomingPending: ConnectionDto[] = [];
    const outgoingPending: ConnectionDto[] = [];

    for (const record of records) {
      const peerId = record.getPeerId(viewerUserId);
      const peer = profiles.get(peerId) ?? {
        id: peerId,
        username: 'usuario',
        displayName: 'Usuario',
        avatarUrl: null,
        online: false,
      };
      const dto = toConnectionDto(record, viewerUserId, peer);
      if (record.status === 'ACCEPTED') {
        connected.push(dto);
      } else if (record.status === 'PENDING') {
        if (record.requesterId === viewerUserId) {
          outgoingPending.push(dto);
        } else {
          incomingPending.push(dto);
        }
      }
    }

    return { connected, incomingPending, outgoingPending };
  }
}
