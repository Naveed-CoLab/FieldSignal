import { invoke } from '@forge/bridge';

/**
 * Typed call to a backend resolver.
 * The bridge's own return type also covers a "with metadata" variant that this app never requests,
 * so the result is narrowed here once instead of at every call site.
 */
export async function call<T>(functionKey: string, payload?: Record<string, unknown>): Promise<T> {
  return (await invoke(functionKey, payload)) as T;
}
