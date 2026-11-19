import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

function socketUrl(path: string): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}${path}`;
}

interface UseSocketOptions {
  enabled?: boolean;
  onMessage?: (data: any) => void;
}

export function useSocket(path: string | null, options: UseSocketOptions = {}) {
  const { enabled = true, onMessage } = options;
  const [connected, setConnected] = useState(false);
  const handlerRef = useRef(onMessage);
  handlerRef.current = onMessage;

  useEffect(() => {
    if (!path || !enabled) return;
    let socket: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      socket = new WebSocket(socketUrl(path));
      socket.onopen = () => {
        attempts = 0;
        setConnected(true);
      };
      socket.onmessage = (event) => {
        try {
          handlerRef.current?.(JSON.parse(event.data));
        } catch {
          /* ignore malformed frames */
        }
      };
      socket.onclose = () => {
        setConnected(false);
        if (disposed) return;
        const delay = Math.min(8000, 600 * Math.pow(2, attempts++));
        retryTimer = setTimeout(connect, delay);
      };
      socket.onerror = () => socket?.close();
    };

    connect();
    return () => {
      disposed = true;
      if (retryTimer) clearTimeout(retryTimer);
      socket?.close();
      setConnected(false);
    };
  }, [path, enabled]);

  return { connected };
}

export function useQueueEvents(slug: string | null) {
  const queryClient = useQueryClient();
  const { connected } = useSocket(slug ? `/ws/org/${slug}` : null, {
    onMessage: (message) => {
      if (message?.type === "queue.updated") {
        queryClient.invalidateQueries({ queryKey: ["dashboard"] });
        queryClient.invalidateQueries({ queryKey: ["analytics"] });
        queryClient.invalidateQueries({ queryKey: ["staff-state"] });
        queryClient.invalidateQueries({ queryKey: ["notifications"] });
        queryClient.invalidateQueries({ queryKey: ["audit"] });
        queryClient.invalidateQueries({ queryKey: ["staff-history"] });
        const serviceIds: string[] = message.service_ids ?? [];
        if (serviceIds.length === 0) {
          queryClient.invalidateQueries({ queryKey: ["services"] });
        }
      }
    },
  });
  return { connected };
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
