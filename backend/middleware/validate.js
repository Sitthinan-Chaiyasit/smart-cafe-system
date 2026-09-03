function validateBody(rules) {
  return (req, res, next) => {
    const errors = [];
    for (const [field, rule] of Object.entries(rules)) {
      const value = req.body?.[field];
      if (rule.required && (value === undefined || value === null || value === '')) {
        errors.push(`${field} is required`);
        continue;
      }
      if (value !== undefined && rule.type && typeof value !== rule.type) {
        errors.push(`${field} must be ${rule.type}`);
      }
      if (value !== undefined && rule.min !== undefined && value < rule.min) {
        errors.push(`${field} is too small`);
      }
      if (value !== undefined && rule.max !== undefined && value > rule.max) {
        errors.push(`${field} is too large`);
      }
    }
    if (errors.length) return res.status(400).json({ error: 'ข้อมูลไม่ถูกต้อง', details: errors });
    next();
  };
}

module.exports = { validateBody };
