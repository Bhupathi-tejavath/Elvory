import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import api from '../../services/api';

export const fetchNotifications = createAsyncThunk('notifications/list', async (params = {}) => {
  const { data } = await api.get('/notifications', { params });
  return data;
});

export const markNotificationRead = createAsyncThunk('notifications/read', async (id) => {
  const { data } = await api.patch(`/notifications/${id}/read`);
  return data.notification;
});

export const markAllNotificationsRead = createAsyncThunk('notifications/readAll', async () => {
  await api.patch('/notifications/read-all');
  return true;
});

export const deleteNotificationItem = createAsyncThunk('notifications/deleteOne', async (id) => {
  await api.delete(`/notifications/${id}`);
  return id;
});

export const clearAllNotifications = createAsyncThunk('notifications/deleteAll', async () => {
  await api.delete('/notifications');
  return true;
});

const notificationsSlice = createSlice({
  name: 'notifications',
  initialState: {
    items: [],
    unreadCount: 0,
    loading: false,
  },
  reducers: {
    pushLiveNotification(state, action) {
      const exists = state.items.some((n) => n._id === action.payload._id);
      if (!exists) {
        state.items.unshift(action.payload);
        if (!action.payload.isRead) state.unreadCount += 1;
      }
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchNotifications.pending, (state) => {
        state.loading = true;
      })
      .addCase(fetchNotifications.fulfilled, (state, action) => {
        state.items = action.payload.notifications || [];
        state.unreadCount = action.payload.unreadCount || 0;
        state.loading = false;
      })
      .addCase(fetchNotifications.rejected, (state) => {
        state.loading = false;
      })
      .addCase(markNotificationRead.fulfilled, (state, action) => {
        const idx = state.items.findIndex((n) => n._id === action.payload._id);
        if (idx !== -1) {
          if (!state.items[idx].isRead) state.unreadCount = Math.max(0, state.unreadCount - 1);
          state.items[idx] = action.payload;
        }
      })
      .addCase(markAllNotificationsRead.fulfilled, (state) => {
        state.items = state.items.map((n) => ({ ...n, isRead: true }));
        state.unreadCount = 0;
      })
      .addCase(deleteNotificationItem.fulfilled, (state, action) => {
        const idx = state.items.findIndex((n) => n._id === action.payload);
        if (idx !== -1) {
          if (!state.items[idx].isRead) state.unreadCount = Math.max(0, state.unreadCount - 1);
          state.items.splice(idx, 1);
        }
      })
      .addCase(clearAllNotifications.fulfilled, (state) => {
        state.items = [];
        state.unreadCount = 0;
      });
  },
});

export const { pushLiveNotification } = notificationsSlice.actions;
export default notificationsSlice.reducer;
