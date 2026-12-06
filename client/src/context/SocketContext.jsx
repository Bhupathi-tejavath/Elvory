import { createContext, useContext, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  fetchNotifications,
  markNotificationRead,
  pushLiveNotification,
} from '../features/notifications/notificationsSlice';
import { useToast } from './ToastContext';
import { showDeviceNotification, syncGrantedPushToken } from '../services/notifications';

const SocketContext = createContext(null);

export function SocketProvider({ children }) {
  const { user } = useSelector((state) => state.auth);
  const dispatch = useDispatch();
  const toast = useToast();
  const [socket, setSocket] = useState(null);

  useEffect(() => {
    const token = localStorage.getItem('taskflow_access_token');
    if (!user || !token) {
      if (socket) {
        socket.disconnect();
        setSocket(null);
      }
      return undefined;
    }

    let cancelled = false;
    let activeSocket = null;
    let unsubFcm = () => {};

    (async () => {
      const { io } = await import('socket.io-client');
      if (cancelled) return;

      const socketUrl = import.meta.env.VITE_SOCKET_URL || undefined;
      const s = io(socketUrl, {
        auth: (cb) => cb({ token: localStorage.getItem('taskflow_access_token') }),
        transports: ['websocket', 'polling'],
      });
      activeSocket = s;

      s.on('connect', () => {
        dispatch(fetchNotifications({ limit: 20 }));
      });

      s.on('notification:new', (notif) => {
        dispatch(pushLiveNotification(notif));
        if (notif?.title) {
          toast.info(`${notif.title}${notif.message ? `: ${notif.message}` : ''}`, {
            duration: 7000,
            action: notif._id
              ? {
                  label: 'Okay',
                  onClick: () => dispatch(markNotificationRead(notif._id)),
                }
              : null,
          });
          showDeviceNotification({
            title: notif.title,
            body: notif.message || '',
            link: notif.link || '/notifications',
            tag: notif._id ? `elvory-${notif._id}` : undefined,
          });
        }
      });

      setSocket(s);

      // Keep FCM device token synced automatically if notification permission is already granted
      syncGrantedPushToken(user._id).catch(() => {});

      const { subscribeForegroundFcm } = await import('../services/firebase');
      if (cancelled) return;
      const unsub = await subscribeForegroundFcm((payload) => {
        const title = payload.notification?.title || payload.data?.title || 'Elvory';
        const body = payload.notification?.body || payload.data?.body || '';
        const link = payload.data?.link || '/notifications';
        const notifId = payload.data?.notificationId;
        toast.info(`${title}${body ? `: ${body}` : ''}`);
        showDeviceNotification({
          title,
          body,
          link,
          tag: notifId ? `elvory-${notifId}` : undefined,
        });
        dispatch(fetchNotifications({ limit: 30 }));
      });
      if (cancelled) {
        unsub?.();
        return;
      }
      unsubFcm = unsub;
    })();

    return () => {
      cancelled = true;
      if (activeSocket) {
        activeSocket.disconnect();
      }
      setSocket(null);
      unsubFcm?.();
    };
  }, [user?._id]);

  return <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>;
}

export function useSocket() {
  return useContext(SocketContext);
}
