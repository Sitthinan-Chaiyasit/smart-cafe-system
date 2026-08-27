const express = require('express');
const prisma = require('../prismaClient');
const router = express.Router();

// สร้างออเดอร์ใหม่ (สถานะเริ่มต้น PENDING)
router.post('/', async (req, res) => {
  const { userId, items, totalPrice } = req.body; // items = [{menuItemId, quantity, customization}]
  const order = await prisma.order.create({
    data: {
      userId,
      totalPrice,
      orderItems: {
        create: items.map((i) => ({
          menuItemId: i.menuItemId,
          quantity: i.quantity,
          customization: i.customization,
        })),
      },
    },
    include: { orderItems: true },
  });
  res.json(order);
});

// จำลองการสร้าง QR Code ชำระเงิน (ตาม Sequence Diagram หน้า 8)
router.post('/:id/pay/qr', async (req, res) => {
  const orderId = parseInt(req.params.id);
  // TODO: ในของจริงจะเรียก Payment Gateway API ตรงนี้เพื่อขอ QR Code จริง
  res.json({ qrCodeUrl: 'https://example.com/fake-qr.png', orderId });
});

// Webhook รับผลชำระเงินจาก Payment Gateway
router.post('/webhook/payment', async (req, res) => {
  const { orderId, success } = req.body;
  if (success) {
    const queueNumber = `A-${String(orderId).padStart(3, '0')}`;
    const order = await prisma.order.update({
      where: { id: orderId },
      data: { status: 'PAID', queueNumber },
    });
    // TODO: ยิง event ผ่าน socket.io แจ้ง Barista และ Customer แบบ real-time
    io.emit('orderStatusChanged', order);
  } else {
    res.status(400).json({ error: 'ชำระเงินไม่สำเร็จ' });
  }
});

module.exports = router;