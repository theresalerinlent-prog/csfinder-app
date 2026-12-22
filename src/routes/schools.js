// Searching and ranking schools. Anyone can use this, no login needed.
const express = require('express');
const { rankSchools, priceOf } = require('../lib/score');

function createSchoolsRouter({ prisma }) {
  const router = express.Router();

  // Turns "?costWeight=70" into a safe number, or falls back to a default if it's junk.
  const num = (value, fallback) => {
    const n = Number(value);
    return value !== undefined && value !== '' && Number.isFinite(n) ? n : fallback;
  };

  // Example: /api/schools?online=true&state=FL&maxPrice=15000&costWeight=70&reputationWeight=30
  router.get('/', async (req, res) => {
    const where = {};
    if (req.query.online === 'true') where.offersOnlineCs = true;
    if (/^[A-Za-z]{2}$/.test(req.query.state || '')) where.state = req.query.state.toUpperCase();
    if (req.query.q) where.name = { contains: String(req.query.q).slice(0, 100), mode: 'insensitive' };

    const limit = Math.min(Math.max(Math.trunc(num(req.query.limit, 25)), 1), 100);
    const maxPrice = num(req.query.maxPrice, null);

    // Ranking has to see the whole group to compare fairly, so grab a good-sized batch first.
    const candidates = await prisma.school.findMany({ where, take: 1000 });
    const ranked = rankSchools(candidates, {
      cost: num(req.query.costWeight, 50),
      reputation: num(req.query.reputationWeight, 50),
    });

    const results = maxPrice === null ? ranked : ranked.filter((s) => priceOf(s) !== null && priceOf(s) <= maxPrice);
    res.json(results.slice(0, limit));
  });

  router.get('/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'That school id is not valid.' });
    const school = await prisma.school.findUnique({ where: { id } });
    if (!school) return res.status(404).json({ error: 'School not found.' });
    res.json(school);
  });

  return router;
}

module.exports = { createSchoolsRouter };
