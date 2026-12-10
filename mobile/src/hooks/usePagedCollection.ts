import { useIsFocused } from '@react-navigation/native';
import { isAxiosError } from 'axios';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { isAuthSessionCurrent } from '../services/apiClient';
import { fetchPage, type ListPage, type ListParams, type PageRequest } from '../services/fetchPage';

type Phase = 'initial' | 'refresh' | 'append';

interface PageState<T, Meta> {
  key: string;
  rows: T[];
  count?: number;
  next: number | null;
  meta?: Meta;
  phase?: Phase;
  error?: { phase: Phase; cause: unknown };
}

interface RequestContext<T, Meta> {
  state: PageState<T, Meta>;
  collection: string;
  authSession: number;
  load: (request: PageRequest) => Promise<ListPage<T, Meta>>;
  request?: AbortController;
  timer?: ReturnType<typeof setTimeout>;
  protected: boolean;
}

interface Options<T, Meta> {
  enabled?: boolean;
  protected?: boolean;
  delay?: number;
  refreshOnFocus?: boolean;
  resource?: string | number;
  read?: (request: PageRequest) => Promise<ListPage<T, Meta>>;
}

function mergeRows<T extends { id: number }>(current: T[], incoming: T[]): T[] {
  const rows = new Map(current.map((row) => [row.id, row]));
  for (const row of incoming) rows.set(row.id, row);
  return [...rows.values()];
}

export function usePagedCollection<T extends { id: number }, Meta = never>(
  endpoint: string,
  params: ListParams = {},
  options: Options<T, Meta> = {},
) {
  const { user, authSession } = useAuth();
  const focused = useIsFocused();
  const enabled = options.enabled !== false && (!options.protected || !!user);
  const collection = JSON.stringify([authSession, user?.id, user?.role, endpoint, options.resource]);
  const key = JSON.stringify([collection, params]);
  const active = useRef<RequestContext<T, Meta> | null>(null);
  const saved = useRef<PageState<T, Meta> | null>(null);
  const [snapshot, setSnapshot] = useState<PageState<T, Meta> | null>(null);
  const read = useRef(options.read);
  useLayoutEffect(() => { read.current = options.read; }, [options.read]);

  const run = useCallback(async (
    context: RequestContext<T, Meta>,
    page: number,
    phase: Phase,
    supersede = false,
  ) => {
    if (active.current !== context || !isAuthSessionCurrent(context.authSession)) return;
    if (context.timer !== undefined) {
      clearTimeout(context.timer);
      context.timer = undefined;
    }
    if (context.request && !supersede && (phase === 'append' || context.state.phase !== 'append')) return;
    context.request?.abort();
    const request = new AbortController();
    context.request = request;
    const previous = context.state;
    const publish = (state: PageState<T, Meta>) => {
      context.state = state;
      saved.current = state;
      setSnapshot(state);
    };
    const isCurrent = () => active.current === context
      && context.request === request
      && !request.signal.aborted
      && isAuthSessionCurrent(context.authSession);

    publish({ ...previous, phase, error: undefined });
    try {
      const response = await context.load({ page, authSession: context.authSession, signal: request.signal });
      if (!isCurrent()) return;
      publish({
        key: previous.key,
        rows: mergeRows(page === 1 ? [] : previous.rows, response.results),
        count: response.count,
        next: response.nextPage,
        meta: page === 1 ? response.meta : previous.meta,
      });
    } catch (cause) {
      if (!isCurrent()) return;
      const status = isAxiosError(cause) ? cause.response?.status : undefined;
      if (context.protected && (status === 401 || status === 403)) {
        publish({ key: previous.key, rows: [], next: null, error: { phase: 'initial', cause } });
      } else {
        publish({ ...previous, phase: undefined, error: { phase, cause } });
      }
    } finally {
      if (context.request === request) context.request = undefined;
    }
  }, []);

  const delay = options.delay ?? 0;
  const refreshOnFocus = options.refreshOnFocus ?? false;
  useLayoutEffect(() => {
    if (!enabled || saved.current?.key !== key) {
      saved.current = null;
      setSnapshot(null);
    }
    if (!enabled || !focused) return;
    const initial = saved.current ?? { key, rows: [], next: null };
    const context: RequestContext<T, Meta> = {
      state: { ...initial, phase: undefined },
      collection,
      authSession,
      protected: options.protected === true,
      load: (request) => read.current?.(request) ?? fetchPage<T>(endpoint, params, request),
    };
    active.current = context;
    if (initial.count === undefined || refreshOnFocus) {
      const phase = initial.count === undefined ? 'initial' : 'refresh';
      if (delay > 0) {
        context.timer = setTimeout(() => { void run(context, 1, phase); }, delay);
      } else {
        void run(context, 1, phase);
      }
    } else {
      saved.current = context.state;
      setSnapshot(context.state);
    }
    return () => {
      if (context.timer !== undefined) clearTimeout(context.timer);
      active.current = null;
      context.request?.abort();
    };
    // The key contains the serialized request inputs. Inline params and readers
    // may be recreated without changing their logical request context.
  }, [key, enabled, focused, delay, refreshOnFocus, options.protected, run]);

  const current = enabled && isAuthSessionCurrent(authSession) && snapshot?.key === key
    ? snapshot : undefined;
  const refresh = useCallback(() => {
    const context = active.current;
    if (!context || context.state.key !== key) return;
    return run(context, 1, context.state.count === undefined ? 'initial' : 'refresh');
  }, [key, run]);
  const refreshAfterMutation = useCallback(() => {
    const context = active.current;
    // A write can change any filter view of the same account-scoped collection.
    if (!context || context.collection !== collection) return;
    return run(context, 1, context.state.count === undefined ? 'initial' : 'refresh', true);
  }, [collection, run]);
  const loadMore = useCallback(() => {
    const context = active.current;
    if (!context || context.state.key !== key || context.state.next === null) return;
    return run(context, context.state.next, 'append');
  }, [key, run]);

  return {
    items: current?.rows ?? [],
    count: current?.count,
    meta: current?.meta,
    loading: enabled && (current?.phase === 'initial' || (!current?.error && current?.count === undefined)),
    refreshing: current?.phase === 'refresh',
    loadingMore: current?.phase === 'append',
    initialError: current?.error?.phase === 'initial' ? current.error : undefined,
    refreshError: current?.error?.phase === 'refresh' ? current.error : undefined,
    incrementalError: current?.error?.phase === 'append' ? current.error : undefined,
    hasMore: current?.next != null,
    refresh,
    refreshAfterMutation,
    loadMore,
  };
}
