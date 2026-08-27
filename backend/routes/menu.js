const express = require('express');
const prisma = require('../prismaClient');
const router = express.Router();

// ดูเมนูทั้งหมด
router.get('/', async (req, res) => {
  const items = await prisma.menuItem.findMany();
  res.json(items);
});

// เพิ่มเมนู (Admin)
router.post('/', async (req, res) => {
  const { name, price, category } = req.body;
  const item = await prisma.menuItem.create({ data: { name, price, category } });
  res.json(item);
});

module.exports = router;