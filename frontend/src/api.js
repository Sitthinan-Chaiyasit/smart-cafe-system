import axios from 'axios';
import { io } from 'socket.io-client';

const api = axios.create({
  baseURL: 'http://localhost:5000',
});

const socket = io('http://localhost:5000');

socket.on('orderStatusChanged', (order) => {
  console.log('สถานะออเดอร์เปลี่ยน:', order);
  // อัปเดต state ในหน้าจอ Barista หรือ Customer
});

export default api;

