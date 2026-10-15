// 태블릿 내부 저장 (IndexedDB). 시행마다 즉시 저장 → 중간에 앱이 꺼져도 데이터 유지.
import type { SessionEvent, SessionMeta, TrialRecord } from './session';

const DB_NAME = 'surt';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('sessions', { keyPath: 'sessionId' });
      db.createObjectStore('trials', { keyPath: ['sessionId', 'trial'] });
      db.createObjectStore('events', { autoIncrement: true }).createIndex('sessionId', 'sessionId');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

function result<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function put(store: 'sessions' | 'trials' | 'events', value: unknown): Promise<void> {
  const tx = (await open()).transaction(store, 'readwrite');
  tx.objectStore(store).put(value);
  return done(tx);
}

export const saveSession = (meta: SessionMeta) => put('sessions', meta);
export const saveTrial = (trial: TrialRecord) => put('trials', trial);
export const saveEvent = (event: SessionEvent) => put('events', event);

export async function listSessions(): Promise<SessionMeta[]> {
  const db = await open();
  const all = await result(db.transaction('sessions').objectStore('sessions').getAll() as IDBRequest<SessionMeta[]>);
  return all.sort((a, b) => b.startEpochMs - a.startEpochMs);
}

export async function getTrials(sessionId: string): Promise<TrialRecord[]> {
  const db = await open();
  const range = IDBKeyRange.bound([sessionId, 0], [sessionId, Infinity]);
  return result(db.transaction('trials').objectStore('trials').getAll(range) as IDBRequest<TrialRecord[]>);
}

export async function getEvents(sessionId: string): Promise<SessionEvent[]> {
  const db = await open();
  const index = db.transaction('events').objectStore('events').index('sessionId');
  return result(index.getAll(sessionId) as IDBRequest<SessionEvent[]>);
}

/** 브라우저가 저장 공간 부족 시 데이터를 지우지 않도록 요청 */
export async function requestPersistence(): Promise<boolean> {
  return (await navigator.storage?.persist?.()) ?? false;
}
