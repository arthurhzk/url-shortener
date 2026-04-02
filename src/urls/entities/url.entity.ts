export interface UrlEntity {
  shortCode: string;
  originalUrl: string;
  createdAt: Date;
  expiresAt: Date | null;
}
