import type { MediaPurpose } from '@voxa/contracts';
import type { AllowedMediaMimeType } from './media-storage.port';

export const IMAGE_VALIDATOR_PORT = Symbol('IMAGE_VALIDATOR_PORT');

export interface ValidatedImageInfo {
  mimeType: AllowedMediaMimeType;
  extension: 'jpg' | 'png' | 'webp' | 'gif';
  sizeBytes: number;
}

export interface ImageValidatorPort {
  validate(buffer: Buffer, purpose?: MediaPurpose): ValidatedImageInfo;
}
