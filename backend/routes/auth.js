const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const prisma = require('../prismaClient');
const { validateBody } = require('../middleware/validate');

const router = express.Router();

// สมัครสมาชิก
router.post('/register', validateBody({ name: { required: true, type: 'string' }, email: { required: true, type: 'string' }, password: { required: true, type: 'string' } }), async (req, res) => {
  const { name, email, password } = req.body;
  if (password.length < 8 || !email.includes('@')) return res.status(400).json({ error: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' });
  const hashedPassword = await bcrypt.hash(password, 10);
  try {
    const user = await prisma.user.create({
      data: { name, email, password: hashedPassword },
    });
    res.json({ id: user.id, name: user.name, email: user.email });
  } catch (err) {
    res.status(400).json({ error: 'อีเมลนี้ถูกใช้แล้ว' });
  }
});

// เข้าสู่ระบบ
router.post('/login', validateBody({ email: { required: true, type: 'string' }, password: { required: true, type: 'string' } }), async (req, res) => {
  const { email, password } = req.body;
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) return res.status(401).json({ error: 'ไม่พบผู้ใช้งาน' });

  const isValid = await bcrypt.compare(password, user.password);
  if (!isValid) return res.status(401).json({ error: 'รหัสผ่านไม่ถูกต้อง' });

  const token = jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: '7d',
  });
  res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});

module.exports = router;