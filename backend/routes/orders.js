const express = require('express');
const prisma = require('../prismaClient');
const { requireAuth, requireRole } = require('../middleware/auth');
const { createPromptPayCharge, retrieveCharge } = require('../services/opn');
const router = express.Router();

const orderInclude = {
  orderItems: { include: { menuItem: true } },
  user: { select: { name: true, email: true } },
};

// ดูออเดอร์ทั้งหมด (ใช้โดย Barista และ Tracker ของ Customer)
router.get('/', requireAuth, async (req, res) => {
  try {
    const where = ['BARISTA', 'ADMIN'].includes(req.user.role) ? {} : { userId: req.user.id };
    const orders = await prisma.order.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: orderInclude,
    });
    res.json(orders);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'ไม่สามารถดึงข้อมูลออเดอร์ได้' });
  }
});

// สร้างออเดอร์ใหม่ (สถานะเริ่มต้น PENDING)
router.post('/', requireAuth, async (req, res) => {
  const { items } = req.body;
  if (!Array.isArray(items) || items.length < 1 || items.length > 50) return res.status(400).json({ error: 'รายการสินค้าไม่ถูกต้อง' });
  try {
    const normalizedItems = items.map((item) => ({ menuItemId: Number.parseInt(item.menuItemId, 10), quantity: Number.parseInt(item.quantity, 10), customization: typeof item.customization === 'string' ? item.customization.slice(0, 500) : null }));
    if (normalizedItems.some((item) => !Number.isInteger(item.menuItemId) || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99)) return res.status(400).json({ error: 'จำนวนสินค้าหรือรหัสเมนูไม่ถูกต้อง' });
    const menuItems = await prisma.menuItem.findMany({ where: { id: { in: normalizedItems.map((item) => item.menuItemId) }, isAvailable: true } });
    if (menuItems.length !== new Set(normalizedItems.map((item) => item.menuItemId)).size) return res.status(400).json({ error: 'มีสินค้าหมดหรือไม่พบเมนู' });
    const subtotal = normalizedItems.reduce((sum, item) => sum + menuItems.find((menuItem) => menuItem.id === item.menuItemId).price * item.quantity, 0);
    const totalPrice = subtotal + Math.round(subtotal * 0.07);
    const order = await prisma.order.create({
      data: {
        userId: req.user.id,
        totalPrice,
        orderItems: {
          create: items.map((i) => ({
            menuItemId: i.menuItemId,
            quantity: i.quantity,
            customization: i.customization,
          })),
        },
      },
      include: orderInclude,
    });

    const io = req.app.get('socketio');
    if (io) {
      io.emit('orderStatusChanged', order);
    }

    res.json(order);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: 'ไม่สามารถสร้างออเดอร์ได้' });
  }
});

// อัปเดตสถานะออเดอร์ (ใช้โดย Barista)
router.patch('/:id/status', requireAuth, requireRole('BARISTA', 'ADMIN'), async (req, res) => {
  const orderId = parseInt(req.params.id);
  const { status } = req.body;
  if (!['PAID', 'PREPARING', 'READY', 'COMPLETED'].includes(status)) return res.status(400).json({ error: 'สถานะไม่ถูกต้อง' });
  try {
    const order = await prisma.order.update({
      where: { id: orderId },
      data: { status },
      include: {
        orderItems: {
          include: {
            menuItem: true,
          },
        },
        user: {
          select: { name: true, email: true },
        },
      },
    });

    const io = req.app.get('socketio');
    if (io) {
      io.emit('orderStatusChanged', order);
    }

    res.json(order);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: 'ไม่สามารถอัปเดตสถานะออเดอร์ได้' });
  }
});

// จำลองการสร้าง QR Code ชำระเงิน (ตาม Sequence Diagram หน้า 8)
router.post('/:id/pay/qr', requireAuth, async (req, res) => {
  const orderId = parseInt(req.params.id);
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order || (req.user.role === 'CUSTOMER' && order.userId !== req.user.id)) return res.status(404).json({ error: 'ไม่พบออเดอร์' });
  if (!process.env.OPN_SECRET_KEY || process.env.OPN_SECRET_KEY.includes('xxx')) return res.status(503).json({ error: 'ระบบชำระเงินยังไม่ได้ตั้งค่า OPN_SECRET_KEY จริง' });
  try {
    const charge = await createPromptPayCharge({ amount: order.totalPrice, orderId });
    const qrCodeUrl = charge.source?.scannable_code?.image?.download_uri;
    if (!qrCodeUrl) throw new Error('Opn did not return a PromptPay QR code');
    const payment = await prisma.payment.upsert({ where: { orderId }, update: { providerPaymentId: charge.id, status: charge.status || 'PENDING', method: 'PROMPTPAY' }, create: { orderId, providerPaymentId: charge.id, method: 'PROMPTPAY', status: charge.status || 'PENDING' } });
    res.json({ qrCodeUrl, orderId, paymentId: payment.id, providerPaymentId: charge.id, amount: order.totalPrice });
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: 'ไม่สามารถสร้าง QR ชำระเงินได้' });
  }
});

router.get('/:id/pay/status', requireAuth, async (req, res) => {
  const orderId = Number.parseInt(req.params.id, 10);
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: { payment: true } });
  if (!order || (req.user.role === 'CUSTOMER' && order.userId !== req.user.id)) return res.status(404).json({ error: 'ไม่พบออเดอร์' });
  res.json({ orderId, status: order.payment?.status || 'PENDING' });
});

// Webhook รับผลชำระเงินจาก Payment Gateway
router.post('/webhook/payment', async (req, res) => {
  const chargeId = req.body?.data?.object?.id || req.body?.object?.id || req.body?.chargeId;
  if (!chargeId || !process.env.OPN_SECRET_KEY) return res.status(400).json({ error: 'ข้อมูล webhook ไม่ถูกต้อง' });
  try {
    const charge = await retrieveCharge(chargeId);
    const orderId = Number.parseInt(charge.metadata?.orderId, 10);
    if (!Number.isInteger(orderId) || charge.status !== 'successful') return res.status(200).json({ received: true });
    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order || Math.round(order.totalPrice * 100) !== charge.amount) return res.status(400).json({ error: 'ยอดชำระเงินไม่ตรงกับออเดอร์' });
    try {
      const queueNumber = `A-${String(orderId).padStart(3, '0')}`;
      const order = await prisma.$transaction(async (tx) => {
        const existing = await tx.order.findUnique({ where: { id: orderId } });
        if (!existing) throw new Error('ORDER_NOT_FOUND');
        await tx.payment.upsert({ where: { orderId }, update: { providerPaymentId: charge.id, status: 'PAID', paidAt: new Date() }, create: { orderId, providerPaymentId: charge.id, method: 'PROMPTPAY', status: 'PAID', paidAt: new Date() } });
        return tx.order.update({ where: { id: orderId }, data: { status: 'PAID', queueNumber }, include: orderInclude });
      });

      const io = req.app.get('socketio');
      if (io) {
        io.emit('orderStatusChanged', order);
      }

      res.json({ success: true, order });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'ไม่สามารถบันทึกสถานะชำระเงินได้' });
    }
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: 'ไม่สามารถตรวจสอบการชำระเงินกับ Opn ได้' });
  }
});

module.exports = router;
