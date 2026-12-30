'use client';

import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import type { ProviderStatus, Severity } from '@/lib/api';

export interface EnrichmentUpdate {
  jobId: string;
  entityId: string;
  providers?: string[];
  completed?: number;
  total?: number;
  provider?: string;
  status?: ProviderStatus | 'completed' | 'partial' | 'failed';
  resultId?: string;
  findingCount?: number;
  relationCount?: number;
  completedAt?: string;
}

export interface LiveAlertEvent {
  alertId: string;
  investigationId: string | null;
  severity: Severity;
  title: string;
}

function socketUrl() {
  return process.env.NEXT_PUBLIC_WS_URL ?? (typeof window === 'undefined' ? '' : window.location.origin);
}

export function useEnrichmentUpdates(
  entityId?: string,
  callbacks?: {
    onProviderCompleted?: (event: EnrichmentUpdate) => void;
    onCompleted?: (event: EnrichmentUpdate) => void;
  },
) {
  const [updates, setUpdates] = useState<EnrichmentUpdate[]>([]);
  const [connected, setConnected] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [reconnectAttempt, setReconnectAttempt] = useState(0);
  const cbRef = useRef(callbacks);
  cbRef.current = callbacks;

  useEffect(() => {
    setUpdates([]);
    setConnectionError(null);
    if (!entityId) return;
    const token = localStorage.getItem('osint.access-token');
    if (!token) return;
    const socket: Socket = io(`${socketUrl()}/events`, {
      path: '/ws',
      auth: { token },
      transports: ['websocket'],
      reconnectionAttempts: 5,
      reconnectionDelayMax: 5_000,
    });
    const append = (event: EnrichmentUpdate) => setUpdates((previous) => [...previous, event]);
    socket.on('connect', () => {
      setConnected(true);
      setConnectionError(null);
      setReconnectAttempt(0);
      socket.emit('subscribe', { entityId });
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', (error: Error) => {
      setConnected(false);
      setConnectionError(error.message || 'Live feed unavailable');
    });
    socket.io.on('reconnect_attempt', (attempt) => {
      socket.auth = { token: localStorage.getItem('osint.access-token') ?? '' };
      setReconnectAttempt(attempt);
    });
    socket.on('enrichment.started', append);
    socket.on('enrichment.provider.completed', (event: EnrichmentUpdate) => {
      append(event);
      cbRef.current?.onProviderCompleted?.(event);
    });
    socket.on('enrichment.progress', append);
    socket.on('enrichment.completed', (event: EnrichmentUpdate) => {
      append(event);
      cbRef.current?.onCompleted?.(event);
    });
    return () => {
      socket.emit('unsubscribe', { entityId });
      socket.disconnect();
    };
  }, [entityId]);

  return { updates, connected, connectionError, reconnectAttempt };
}

export interface BoardUpdatedEvent {
  investigationId: string;
  reason?: string;
  entityId?: string;
  at?: number;
}

export interface AiProgressEvent {
  investigationId: string;
  iteration?: number;
  phase: 'thinking' | 'tool_start' | 'tool_done' | 'synthesizing';
  tool?: string;
  summary: string;
  ok?: boolean;
  at?: number;
}

export function useBoardLiveUpdates(
  investigationId: string | undefined,
  entityIds: string[],
  handlers: {
    onProviderCompleted?: (event: EnrichmentUpdate) => void;
    onEnrichmentCompleted?: (event: EnrichmentUpdate) => void;
    onAlertCreated?: (event: LiveAlertEvent) => void;
    onBoardUpdated?: (event: BoardUpdatedEvent) => void;
    onAiProgress?: (event: AiProgressEvent) => void;
  },
) {
  const [connected, setConnected] = useState(false);
  const [activeProgress, setActiveProgress] = useState<Record<string, { completed: number; total: number; lastProvider?: string }>>({});
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;
  const socketRef = useRef<Socket | null>(null);
  const subscribedRef = useRef<Set<string>>(new Set());
  const entityKey = entityIds.slice().sort().join(',');

  useEffect(() => {
    if (!investigationId) return;
    const token = localStorage.getItem('osint.access-token');
    if (!token) return;
    const socket: Socket = io(`${socketUrl()}/events`, {
      path: '/ws',
      auth: { token },
      transports: ['websocket'],
      reconnectionAttempts: 8,
      reconnectionDelayMax: 5_000,
    });
    socketRef.current = socket;
    const subscribed = subscribedRef.current;

    socket.on('connect', () => {
      setConnected(true);
      socket.emit('subscribe', { investigationId });
      for (const id of Array.from(subscribed)) {
        socket.emit('subscribe', { entityId: id });
      }
    });
    socket.on('disconnect', () => setConnected(false));
    socket.io.on('reconnect_attempt', () => {
      socket.auth = { token: localStorage.getItem('osint.access-token') ?? '' };
    });

    socket.on('enrichment.started', (ev: EnrichmentUpdate) => {
      setActiveProgress((prev) => ({
        ...prev,
        [ev.entityId]: { completed: 0, total: ev.providers?.length ?? 1 },
      }));
    });
    socket.on('enrichment.provider.completed', (ev: EnrichmentUpdate) => {
      setActiveProgress((prev) => {
        const cur = prev[ev.entityId];
        return {
          ...prev,
          [ev.entityId]: {
            completed: cur ? cur.completed : 0,
            total: cur ? cur.total : 1,
            lastProvider: ev.provider,
          },
        };
      });
      handlersRef.current.onProviderCompleted?.(ev);
    });
    socket.on('enrichment.progress', (ev: EnrichmentUpdate) => {
      setActiveProgress((prev) => ({
        ...prev,
        [ev.entityId]: {
          completed: ev.completed ?? 0,
          total: ev.total ?? 1,
          lastProvider: prev[ev.entityId]?.lastProvider,
        },
      }));
    });
    socket.on('enrichment.completed', (ev: EnrichmentUpdate) => {
      setActiveProgress((prev) => {
        const next = { ...prev };
        delete next[ev.entityId];
        return next;
      });
      handlersRef.current.onEnrichmentCompleted?.(ev);
    });
    socket.on('alert.created', (ev: LiveAlertEvent) => {
      handlersRef.current.onAlertCreated?.(ev);
    });
    socket.on('board.updated', (ev: BoardUpdatedEvent) => {
      handlersRef.current.onBoardUpdated?.(ev);
    });
    socket.on('ai.progress', (ev: AiProgressEvent) => {
      handlersRef.current.onAiProgress?.(ev);
    });

    return () => {
      socket.emit('unsubscribe', { investigationId });
      for (const id of Array.from(subscribed)) {
        socket.emit('unsubscribe', { entityId: id });
      }
      subscribed.clear();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [investigationId]);

  useEffect(() => {
    const socket = socketRef.current;
    const subscribed = subscribedRef.current;
    const desired = new Set(entityKey ? entityKey.split(',') : []);

    for (const id of Array.from(desired)) {
      if (!subscribed.has(id)) {
        subscribed.add(id);
        if (socket?.connected) socket.emit('subscribe', { entityId: id });
      }
    }
    for (const id of Array.from(subscribed)) {
      if (!desired.has(id)) {
        subscribed.delete(id);
        if (socket?.connected) socket.emit('unsubscribe', { entityId: id });
      }
    }
  }, [entityKey]);

  return { connected, activeProgress };
}

export function useGlobalAlerts(onAlert?: (event: LiveAlertEvent) => void, enabled = true) {
  const cbRef = useRef(onAlert);
  cbRef.current = onAlert;

  useEffect(() => {
    if (!enabled) return;
    const token = localStorage.getItem('osint.access-token');
    if (!token) return;
    const socket: Socket = io(`${socketUrl()}/events`, {
      path: '/ws',
      auth: { token },
      transports: ['websocket'],
      reconnectionAttempts: 8,
      reconnectionDelayMax: 10_000,
    });
    socket.on('alert.created', (ev: LiveAlertEvent) => {
      cbRef.current?.(ev);
    });
    socket.io.on('reconnect_attempt', () => {
      socket.auth = { token: localStorage.getItem('osint.access-token') ?? '' };
    });
    return () => {
      socket.disconnect();
    };
  }, [enabled]);
}
