import { ServiceUnavailableException } from '@nestjs/common';

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export class DistributedCircuitBreaker {
  private state: CircuitState = 'CLOSED';
  private failureCount = 0;
  private openedAt = 0;
  private inFlightCount = 0;

  constructor(
    private readonly name: string,
    private readonly options: {
      failureThreshold?: number;
      resetTimeoutMs?: number;
      maxConcurrent?: number;
      onStateChange?: (name: string, state: CircuitState) => void;
    } = {},
  ) {}

  private get failureThreshold(): number {
    return this.options.failureThreshold ?? 5;
  }

  private get resetTimeoutMs(): number {
    return this.options.resetTimeoutMs ?? 15_000;
  }

  private get maxConcurrent(): number {
    return this.options.maxConcurrent ?? 500;
  }

  getState(): CircuitState {
    if (
      this.state === 'OPEN' &&
      Date.now() - this.openedAt >= this.resetTimeoutMs
    ) {
      this.transition('HALF_OPEN');
    }
    return this.state;
  }

  private transition(next: CircuitState) {
    if (this.state !== next) {
      this.state = next;
      this.options.onStateChange?.(this.name, next);
    }
  }

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    if (this.getState() === 'OPEN') {
      throw new ServiceUnavailableException(
        `CIRCUIT OPEN [${this.name}]: Failing fast to prevent cascading overload.`,
      );
    }
    if (this.inFlightCount >= this.maxConcurrent) {
      throw new ServiceUnavailableException(
        `BACKPRESSURE SHEDDING [${this.name}]: Concurrency limit (${this.maxConcurrent}) reached.`,
      );
    }

    this.inFlightCount++;
    try {
      const result = await fn();
      this.failureCount = 0;
      if (this.state !== 'CLOSED') this.transition('CLOSED');
      return result;
    } catch (err) {
      this.failureCount++;
      if (this.failureCount >= this.failureThreshold || this.state === 'HALF_OPEN') {
        this.openedAt = Date.now();
        this.transition('OPEN');
      }
      throw err;
    } finally {
      this.inFlightCount--;
    }
  }
}
