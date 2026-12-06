import { createContext, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { useDispatch, useSelector } from 'react-redux';
import {
  fetchNotifications,
  markNotificationRead,
  pushLiveNotification,
} from '../features/notifications/notificationsSlice';
import { subscribeForegroundFcm } from '../services/firebase';
import { useToast } from './ToastContext';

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

    const socketUrl = import.meta.env.VITE_SOCKET_URL || undefined;
    const s = io(socketUrl, {
      auth: (cb) => cb({ token: localStorage.getItem('taskflow_access_token') }),
      transports: ['websocket', 'polling'],
    });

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
      }
    });

    let unsubFcm = () => {};
    subscribeForegroundFcm((payload) => {
      const title = payload.notification?.title || payload.data?.title || 'Elvory';
      const body = payload.notification?.body || payload.data?.body || '';
      toast.info(`${title}${body ? `: ${body}` : ''}`);
      dispatch(fetchNotifications({ limit: 30 }));
    }).then((unsub) => {
      unsubFcm = unsub;
    });

    setSocket(s);
    return () => {
      s.disconnect();
      setSocket(null);
      unsubFcm?.();
    };
  }, [user?._id]);

  return <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>;
}

export function useSocket() {
  return useContext(SocketContext);
}
