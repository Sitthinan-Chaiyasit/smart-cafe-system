const express = require('express');
const prisma = require('../prismaClient');
const { requireAuth, requireRole } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const router = express.Router();

// ดูเมนูทั้งหมด
router.get('/', requireAuth, async (req, res) => {
  const items = await prisma.menuItem.findMany();
  res.json(items);
});

// เพิ่มเมนู (Admin)
router.post('/', requireAuth, requireRole('ADMIN'), validateBody({ name: { required: true, type: 'string' }, price: { required: true, type: 'number', min: 0 }, category: { required: true, type: 'string' } }), async (req, res) => {
  try {
    const { name, price, category } = req.body;
    const item = await prisma.menuItem.create({
      data: { name, price: Number(price), category }
    });
    res.json(item);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: 'ไม่สามารถเพิ่มเมนูได้' });
  }
});

// แก้ไขเมนู (Admin)
router.put('/:id', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    const { name, price, category, isAvailable } = req.body;
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'รหัสเมนูไม่ถูกต้อง' });
    if (price !== undefined && (typeof price !== 'number' || price < 0)) return res.status(400).json({ error: 'ราคาไม่ถูกต้อง' });
    const item = await prisma.menuItem.update({
      where: { id },
      data: {
        ...(name !== undefined && { name }),
        ...(price !== undefined && { price: Number(price) }),
        ...(category !== undefined && { category }),
        ...(isAvailable !== undefined && { isAvailable: Boolean(isAvailable) })
      }
    });
    res.json(item);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: 'ไม่สามารถแก้ไขเมนูได้' });
  }
});

// เปลี่ยนสถานะสินค้าพร้อมขาย/หมด (Admin)
router.patch('/:id/availability', requireAuth, requireRole('ADMIN'), validateBody({ isAvailable: { required: true, type: 'boolean' } }), async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const item = await prisma.menuItem.update({
      where: { id },
      data: { isAvailable: Boolean(req.body.isAvailable) }
    });
    res.json(item);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: 'ไม่สามารถเปลี่ยนสถานะเมนูได้' });
  }
});

// ลบเมนู (Admin)
router.delete('/:id', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    await prisma.menuItem.delete({ where: { id } });
    res.status(204).send();
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: 'ไม่สามารถลบเมนูได้' });
  }
});

module.exports = router;