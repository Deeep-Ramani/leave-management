export interface UploadableFile {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
}

export interface UploadResult {
  key: string;
  /** A URL the client can use to fetch the file; may be time-limited depending on the driver. */
  url: string;
}

export interface StorageService {
  upload(file: UploadableFile, folder?: string): Promise<UploadResult>;
  delete(key: string): Promise<void>;
  getUrl(key: string, expiresInSeconds?: number): Promise<string>;
}
