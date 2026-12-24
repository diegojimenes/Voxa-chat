import type { IceServerDto } from '@voxa/contracts';

export const ICE_CONFIG_PORT = Symbol('ICE_CONFIG_PORT');

export interface IceConfigPort {
  getIceServers(): IceServerDto[];
}
