import { apiClient } from '../http/api-client';

export interface ClientVersionInfo {
  requiredVersion: string | null;
  downloadUrl: string | null;
  blocking: boolean;
}

export function getClientVersionInfo(): Promise<ClientVersionInfo> {
  return apiClient.get('/client/version?client=tauri');
}
