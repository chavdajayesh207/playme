/**
 * PlayMe Mobile API Client — Reuses 100% of existing Express backend endpoints
 */
import * as FileSystem from 'expo-file-system';
import { getAuthToken, getServerUrl } from './storage';

export async function apiRequest<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const baseUrl = await getServerUrl();
  const token = await getAuthToken();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (options.body && typeof options.body === 'string' && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${baseUrl}${path}`, { ...options, headers });
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function buildAuthenticatedFileUrl(relativeOrFullUrl?: string): Promise<string> {
  if (!relativeOrFullUrl) return '';
  if (/^https?:\/\//i.test(relativeOrFullUrl)) return relativeOrFullUrl;
  const baseUrl = await getServerUrl();
  const token = await getAuthToken();
  const full = `${baseUrl}${relativeOrFullUrl.startsWith('/') ? '' : '/'}${relativeOrFullUrl}`;
  if (!relativeOrFullUrl.startsWith('/api/social/files/') || !token) return full;
  const sep = full.includes('?') ? '&' : '?';
  return `${full}${sep}token=${encodeURIComponent(token)}`;
}

export async function uploadBinaryFile(input: {
  uri: string;
  fileName: string;
  mimeType: string;
  chatId?: string;
  endpoint: '/api/social/upload' | '/api/social/profile/avatar';
  kind?: 'voice';
  durationSec?: number;
}): Promise<any> {
  const baseUrl = await getServerUrl();
  const token = await getAuthToken();
  if (!token) throw new Error('Not signed in');

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/octet-stream',
    'x-file-name': encodeURIComponent(input.fileName),
    'x-file-mime': input.mimeType,
  };
  if (input.chatId) headers['x-chat-id'] = input.chatId;
  if (input.kind) headers['x-kind'] = input.kind;
  if (input.durationSec !== undefined) headers['x-duration'] = String(input.durationSec);

  const result = await FileSystem.uploadAsync(`${baseUrl}${input.endpoint}`, input.uri, {
    httpMethod: 'POST',
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers,
  });

  const data = JSON.parse(result.body || '{}');
  if (result.status < 200 || result.status >= 300) {
    throw new Error(data.error || `Upload failed (${result.status})`);
  }
  return data;
}
