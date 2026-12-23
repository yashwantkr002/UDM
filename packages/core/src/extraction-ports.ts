import { err, ok, type Failure, type Result } from '@udm/contracts';
import type { Clock } from './clock.js';
import type { OperationContext } from './operation-context.js';
import { analyzeUrl, type AnalyzedUrl } from './url-analyzer.js';

// Portable host timer surface. No ambient Node or browser types.
declare function setTimeout(callback: () => void, ms: number): unknown;
declare function clearTimeout(timer: unknown): void;

const messages = {
  INVALID_EXTRACTOR: 'Invalid extractor definition.',
  INCOMPATIBLE_SDK: 'Extractor requires a different SDK version.',
  INVALID_OUTPUT: 'Invalid extraction result.',
  EXTRACTION_FAILED: 'Extraction failed.',
  UNSUPPORTED_SOURCE: 'Unsupported source.',
  POLICY_DENIED: 'Operation not authorized.',
  CANCELLED: 'Extraction cancelled.',
  DEADLINE_EXCEEDED: 'Extraction deadline exceeded.',
  NETWORK_FAILED: 'Network request failed.',
  BROWSER_UNAVAILABLE: 'Browser session unavailable.',
} as const;

export type ExtractionError = Failure<keyof typeof messages>;
export type ExtractionResult<T> = Result<T, ExtractionError>;

export function extractionFailure(code: ExtractionError['code']): ExtractionResult<never> {
  if (typeof code !== 'string' || !Object.hasOwn(messages, code)) code = 'EXTRACTION_FAILED';
  return err(Object.freeze({ code, message: messages[code], retryable: false }));
}

export interface NetworkPort {
  request(input: {
    readonly method: 'GET' | 'HEAD';
    readonly requestUrl: string;
  }): Promise<ExtractionResult<{ readonly status: number; readonly body: Uint8Array }>>;
}

export interface BrowserSession {
  navigate(requestUrl: string): Promise<ExtractionResult<void>>;
  waitFor(readyId: string): Promise<ExtractionResult<void>>;
  readObservation?(readyId: string): Promise<ExtractionResult<string>>;
}

export interface BrowserPort {
  withSession(callback: (page: BrowserSession) => Promise<void>): Promise<ExtractionResult<void>>;
}

export interface ExtractionContext {
  readonly deadlineAt: string;
  readonly signal: { readonly aborted: boolean };
  readonly network: NetworkPort;
  readonly browser: BrowserPort;
  readonly clock: Clock;
  readonly logger: { event(name: 'started' | 'completed'): void };
}

export type ExtractionBinding = {
  readonly extractorId: string;
  readonly requestUrl: string;
  readonly strategy: 'static' | 'dynamic';
};

export interface ExtractionRequest {
  readonly url: AnalyzedUrl;
  readonly strategy: ExtractionBinding['strategy'];
}

type ScopedWork<T> = (
  context: ExtractionContext,
  selection: ExtractionBinding,
) => Promise<ExtractionResult<T>>;

export interface ExtractionPorts {
  readonly operation: OperationContext;
  readonly signal: {
    readonly aborted: boolean;
    addEventListener(type: 'abort', callback: () => void): void;
    removeEventListener(type: 'abort', callback: () => void): void;
  };
  readonly clock: Clock;
  readonly logger: ExtractionContext['logger'];
  readonly network: NetworkPort;
  readonly browser?: BrowserPort;
  // Synchronously revoke adapter authority and initiate cleanup of all pending work.
  revoke(): void;
}

function allowedUrl(candidate: unknown): candidate is string {
  const parsed = analyzeUrl(candidate);
  return parsed.ok && parsed.value.requestUrl === candidate;
}

function restrictedBrowser(
  adapter: BrowserPort | undefined,
  live: () => boolean,
  closed: Promise<void>,
): BrowserPort {
  let busy = false;
  const denied = () => extractionFailure('BROWSER_UNAVAILABLE');
  const withSession: BrowserPort['withSession'] = async (callback) => {
    if (!live() || busy || !adapter || typeof callback !== 'function') return denied();
    busy = true;
    let entered = false;
    let finished = false;
    let open = true;
    try {
      const result = await adapter.withSession(async (page) => {
        if (!live() || !open || entered) throw new Error('Invalid browser lease.');
        entered = true;
        const call = async (action: () => Promise<ExtractionResult<void>>) => {
          if (!open || !live()) return denied();
          try {
            const outcome = await action();
            return open && live() && outcome.ok ? ok(undefined) : denied();
          } catch {
            return denied();
          }
        };
        const lease: BrowserSession = {
          navigate: (url) =>
            allowedUrl(url) ? call(() => page.navigate(url)) : Promise.resolve(denied()),
          async readObservation(id) {
            if (
              !open ||
              !live() ||
              typeof id !== 'string' ||
              !/^[a-z][a-z0-9-]{0,63}$/.test(id) ||
              !page.readObservation
            )
              return denied();
            try {
              const outcome = await page.readObservation(id);
              return open &&
                live() &&
                outcome.ok &&
                typeof outcome.value === 'string' &&
                outcome.value.length <= 8192
                ? ok(outcome.value)
                : denied();
            } catch {
              return denied();
            }
          },
          waitFor: (id) =>
            typeof id === 'string' && /^[a-z][a-z0-9-]{0,63}$/.test(id)
              ? call(() => page.waitFor(id))
              : Promise.resolve(denied()),
        };
        try {
          await Promise.race([callback(Object.freeze(lease)), closed]);
          finished = true;
        } finally {
          open = false;
        }
      });
      return result.ok && finished && live() ? ok(undefined) : denied();
    } catch {
      return denied();
    } finally {
      open = false;
      busy = false;
    }
  };
  return Object.freeze({ withSession });
}

function restrict(
  ports: ExtractionPorts,
  deadlineAt: string,
  dynamic: boolean,
  live: () => boolean,
  closed: Promise<void>,
): ExtractionContext {
  const request: NetworkPort['request'] = async (input) => {
    try {
      const { method, requestUrl } = input;
      if (
        !live() ||
        Reflect.ownKeys(input).length !== 2 ||
        !Object.hasOwn(input, 'method') ||
        !Object.hasOwn(input, 'requestUrl') ||
        (method !== 'GET' && method !== 'HEAD') ||
        !allowedUrl(requestUrl)
      ) {
        return extractionFailure('POLICY_DENIED');
      }
      const response = await ports.network.request({ method, requestUrl });
      if (!live()) return extractionFailure('POLICY_DENIED');
      if (!response.ok) return extractionFailure(response.error.code);
      const { status, body } = response.value;
      return ok(Object.freeze({ status, body }));
    } catch {
      return extractionFailure('NETWORK_FAILED');
    }
  };
  const context: ExtractionContext = {
    deadlineAt,
    network: Object.freeze({ request }),
    browser: restrictedBrowser(dynamic ? ports.browser : undefined, live, closed),
    signal: Object.freeze({
      get aborted() {
        return !live();
      },
    }),
    clock: Object.freeze({ now: () => new Date(ports.clock.now().getTime()) }),
    logger: Object.freeze({
      event(name: 'started' | 'completed') {
        if (live() && (name === 'started' || name === 'completed')) ports.logger.event(name);
      },
    }),
  };
  return Object.freeze(context);
}

// Only trusted composition constructs a scope from already scoped adapters.
// The binding identifies the selected resource. It never grants network permission.
export class ExtractionScope {
  readonly #ports: ExtractionPorts;
  readonly #binding: ExtractionBinding;
  #used = false;

  constructor(binding: ExtractionBinding, ports: ExtractionPorts) {
    this.#binding = Object.freeze({ ...binding });
    this.#ports = ports;
  }

  async run<T>(
    extractorId: string,
    request: ExtractionRequest,
    work: ScopedWork<T>,
  ): Promise<ExtractionResult<T>> {
    if (this.#used) return extractionFailure('POLICY_DENIED');
    this.#used = true;
    try {
      return await this.#execute(extractorId, request, work);
    } catch {
      return extractionFailure('EXTRACTION_FAILED');
    }
  }

  async #execute<T>(
    extractorId: string,
    request: ExtractionRequest,
    work: ScopedWork<T>,
  ): Promise<ExtractionResult<T>> {
    const ports = this.#ports;
    const { signal, clock } = ports;
    let active = true;
    let close!: () => void;
    const closed = new Promise<void>((resolve) => {
      close = resolve;
    });
    let timer: unknown;
    let abort: (() => void) | undefined;
    let result: ExtractionResult<T>;
    try {
      const { deadlineAt, startedAt } = ports.operation;
      const { strategy, url } = request;
      const requestUrl = url.requestUrl;
      const end = Date.parse(deadlineAt);
      const remaining = end - clock.now().getTime();
      if (
        this.#binding.extractorId !== extractorId ||
        this.#binding.strategy !== strategy ||
        this.#binding.requestUrl !== requestUrl ||
        (strategy !== 'static' && strategy !== 'dynamic') ||
        !allowedUrl(requestUrl) ||
        !(Date.parse(startedAt) < end) ||
        !Number.isFinite(remaining) ||
        remaining > 2_147_483_647 ||
        typeof signal.addEventListener !== 'function' ||
        typeof signal.removeEventListener !== 'function' ||
        typeof ports.network.request !== 'function' ||
        typeof ports.logger.event !== 'function' ||
        typeof ports.revoke !== 'function'
      ) {
        return extractionFailure('POLICY_DENIED');
      }
      if (signal.aborted) return extractionFailure('CANCELLED');
      if (remaining <= 0) return extractionFailure('DEADLINE_EXCEEDED');
      if (strategy === 'dynamic' && typeof ports.browser?.withSession !== 'function') {
        return extractionFailure('BROWSER_UNAVAILABLE');
      }
      const live = () => active && !signal.aborted && clock.now().getTime() < end;
      const stopped = new Promise<ExtractionResult<never>>((resolve) => {
        abort = () => {
          active = false;
          resolve(extractionFailure('CANCELLED'));
        };
        signal.addEventListener('abort', abort);
        timer = setTimeout(() => {
          active = false;
          resolve(extractionFailure('DEADLINE_EXCEEDED'));
        }, remaining);
      });
      const context = restrict(ports, deadlineAt, strategy === 'dynamic', live, closed);
      const selection = Object.freeze({ extractorId, strategy, requestUrl });
      result = await Promise.race([stopped, work(context, selection)]);
      if (signal.aborted) result = extractionFailure('CANCELLED');
      else if (!live()) result = extractionFailure('DEADLINE_EXCEEDED');
    } catch {
      result = extractionFailure('EXTRACTION_FAILED');
    } finally {
      active = false;
      close();
      clearTimeout(timer);
      try {
        if (abort) signal.removeEventListener('abort', abort);
      } finally {
        if (typeof ports.revoke === 'function') ports.revoke();
      }
    }
    return result;
  }
}
