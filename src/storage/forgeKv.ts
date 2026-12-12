import { kvs } from '@forge/kvs';
import type { KeyValue } from './keyValue';

/**
 * Forge Key-Value Store adapter. Data is stored per installation by the platform,
 * so one customer's records can never be read from another site.
 * Requires the `storage:app` scope in manifest.yml.
 */
export const forgeKeyValue: KeyValue = {
  get: <T,>(key: string) => kvs.get<T>(key),
  set: <T,>(key: string, value: T) => kvs.set<T>(key, value),
  delete: (key: string) => kvs.delete(key),
};
