import { io } from 'socket.io-client';

const socket = io('http://localhost:5000');

socket.on('orderStatusChanged', (order) => {
  console.log('สถานะออเดอร์เปลี่ยน:', order);
  // อัปเดต state ในหน้าจอ Barista หรือ Customer
});