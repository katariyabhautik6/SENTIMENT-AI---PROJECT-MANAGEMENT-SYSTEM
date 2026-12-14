import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Bell, X } from 'lucide-react';
import { io, type Socket } from 'socket.io-client';
import { useAuth } from '@/context/AuthContext';

interface LiveToast {
  id: string;
  title: string;
  message: string;
  link: string;
}

interface RealtimeContextValue {
  isConnected: boolean;
}

const RealtimeContext = createContext<RealtimeContextValue>({ isConnected: false });

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated, user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [isConnected, setIsConnected] = useState(false);
  const [toast, setToast] = useState<LiveToast | null>(null);

  useEffect(() => {
    if (!isAuthenticated || !user) {
      setIsConnected(false);
      return;
    }

    const socketUrl = import.meta.env.VITE_SOCKET_URL || window.location.origin;
    const socket: Socket = io(socketUrl, {
      path: '/socket.io',
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 2000,
    });

    socket.on('connect', () => setIsConnected(true));
    socket.on('disconnect', () => setIsConnected(false));

    socket.on('notification:new', (payload: LiveToast) => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      setToast({
        id: payload.id,
        title: payload.title,
        message: payload.message,
        link: payload.link || '/notifications',
      });
    });

    return () => {
      socket.disconnect();
      setIsConnected(false);
    };
  }, [isAuthenticated, user, queryClient]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <RealtimeContext.Provider value={{ isConnected }}>
      {children}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 w-80 max-w-[90vw] rounded-xl border border-slate-200 bg-white p-3.5 shadow-elevated dark:border-slate-700 dark:bg-slate-800">
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                const target = toast.link;
                setToast(null);
                navigate(target);
              }}
              className="flex items-start gap-2.5 text-left flex-1 min-w-0"
            >
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                <Bell className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {toast.title}
                </p>
                <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-600 dark:text-slate-300">
                  {toast.message}
                </p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="rounded p-1 text-slate-400 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </RealtimeContext.Provider>
  );
}

export function useRealtime() {
  return useContext(RealtimeContext);
}
