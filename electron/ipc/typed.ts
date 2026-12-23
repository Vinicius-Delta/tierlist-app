import { ipcMain, type IpcMainInvokeEvent, type WebContents } from 'electron';
import {
  IpcErrorCode,
  ipcErr,
  ipcOk,
  type IpcChannelMap,
  type IpcEventMap,
  type IpcResult,
} from '../../shared/ipc';

export class IpcTaggedError extends Error {
  readonly code: IpcErrorCode;
  readonly details?: unknown;

  constructor(message: string, code: IpcErrorCode, details?: unknown) {
    super(message);
    this.name = 'IpcTaggedError';
    this.code = code;
    this.details = details;
  }
}

export function classifyIpcError(err: unknown): IpcResult<never> {
  if (err instanceof IpcTaggedError) {
    return ipcErr(err.message, err.code, err.details);
  }
  if (err instanceof Error && 'code' in err) {
    const nodeErr = err as NodeJS.ErrnoException;
    switch (nodeErr.code) {
      case 'ENOENT':
        return ipcErr(err.message, IpcErrorCode.FILE_NOT_FOUND);
      case 'EACCES':
      case 'EPERM':
        return ipcErr(err.message, IpcErrorCode.PERMISSION_DENIED);
      case 'ENOSPC':
        return ipcErr(err.message, IpcErrorCode.DISK_FULL);
      case 'ETIMEDOUT':
      case 'UND_ERR_CONNECT_TIMEOUT':
        return ipcErr(err.message, IpcErrorCode.TIMEOUT);
    }
  }
  if (err instanceof Error) {
    return ipcErr(err.message, IpcErrorCode.UNKNOWN_ERROR);
  }
  return ipcErr(String(err), IpcErrorCode.UNKNOWN_ERROR);
}

export function handleIpc<K extends keyof IpcChannelMap>(
  channel: K,
  handler: (
    event: IpcMainInvokeEvent,
    ...args: IpcChannelMap[K]['args']
  ) => Promise<IpcChannelMap[K]['return']> | IpcChannelMap[K]['return']
): void {
  ipcMain.handle(
    channel,
    async (event, ...rawArgs: unknown[]): Promise<IpcResult<IpcChannelMap[K]['return']>> => {
      try {
        const data = await handler(event, ...(rawArgs as IpcChannelMap[K]['args']));
        return ipcOk(data);
      } catch (err) {
        return classifyIpcError(err);
      }
    }
  );
}

export function sendToContents<K extends keyof IpcEventMap>(
  contents: WebContents,
  channel: K,
  ...args: IpcEventMap[K]
): void {
  if (!contents.isDestroyed()) {
    contents.send(channel, ...args);
  }
}
