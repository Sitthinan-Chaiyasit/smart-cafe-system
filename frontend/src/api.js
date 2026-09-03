import axios from 'axios';
import { io } from 'socket.io-client';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
});

const socket = io(import.meta.env.VITE_SOCKET_URL || window.location.origin, { autoConnect: false });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('smart-cafe-token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export { socket };
export default api;
