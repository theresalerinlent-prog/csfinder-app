// Sign up and log in.
// We never store passwords. We store a scrambled version (a hash) that can't be turned back into the original.
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

// Used when an email doesn't exist, so a wrong email takes just as long as a wrong password.
// Otherwise the speed difference would tell a stranger which emails have accounts.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

function createAuthRouter({ prisma, jwtSecret }) {
  const router = express.Router();

  const emailOk = (e) => typeof e === 'string' && e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
  const tokenFor = (user) => jwt.sign({ sub: user.id }, jwtSecret, { expiresIn: '7d' });

  router.post('/register', async (req, res) => {
    const { email, password } = req.body || {};
    if (!emailOk(email)) return res.status(400).json({ error: 'Please enter a valid email.' });
    // bcrypt only reads the first 72 characters, so longer passwords add nothing.
    if (typeof password !== 'string' || password.length < 8 || password.length > 72) {
      return res.status(400).json({ error: 'Password needs to be 8 to 72 characters.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    if (await prisma.user.findUnique({ where: { email: cleanEmail } })) {
      return res.status(409).json({ error: 'That email already has an account.' });
    }

    try {
      const passwordHash = await bcrypt.hash(password, 10);
      const user = await prisma.user.create({ data: { email: cleanEmail, passwordHash } });
      res.status(201).json({ token: tokenFor(user), email: user.email });
    } catch (err) {
      // Two people signing up with the same email at the exact same moment.
      if (err.code === 'P2002') return res.status(409).json({ error: 'That email already has an account.' });
      throw err;
    }
  });

  router.post('/login', async (req, res) => {
    const { email, password } = req.body || {};
    if (!emailOk(email) || typeof password !== 'string') {
      return res.status(400).json({ error: 'Enter your email and password.' });
    }
    const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    const match = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
    // Same message for both cases on purpose. It never says which part was wrong.
    if (!user || !match) return res.status(401).json({ error: 'Wrong email or password.' });
    res.json({ token: tokenFor(user), email: user.email });
  });

  return router;
}

module.exports = { createAuthRouter };
