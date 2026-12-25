/**
 * In-memory StorageAdapter for headless tests and isolated contexts.
 */
import type { StorageAdapter } from '../core/types';

export class MemoryStorageAdapter implements StorageAdapter {
  private value: string | null;

  constructor(initial: string | null = null) {
    this.value = initial;
  }

  load(): string | null {
    return this.value;
  }

  save(serialized: string): void {
    this.value = serialized;
  }

  clear(): void {
    this.value = null;
  }
}
