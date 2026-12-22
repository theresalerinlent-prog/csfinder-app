// A person's shortlist. Every route here needs a login, and every query is
// filtered by userId so nobody can ever see or change someone else's list.
const express = require('express');

function createSavedRouter({ prisma }) {
  const router = express.Router();

  router.get('/', async (req, res) => {
    const saved = await prisma.savedSchool.findMany({
      where: { userId: req.userId },
      include: { school: true },
      orderBy: { createdAt: 'desc' },
    });
    res.json(saved);
  });

  router.post('/', async (req, res) => {
    const { schoolId, note } = req.body || {};
    if (!Number.isInteger(schoolId)) return res.status(400).json({ error: 'schoolId must be a whole number.' });
    if (note !== undefined && (typeof note !== 'string' || note.length > 500)) {
      return res.status(400).json({ error: 'Notes can be up to 500 characters.' });
    }
    if (!(await prisma.school.findUnique({ where: { id: schoolId } }))) {
      return res.status(404).json({ error: 'School not found.' });
    }
    // Saving the same school twice just updates the note instead of making a duplicate.
    const saved = await prisma.savedSchool.upsert({
      where: { userId_schoolId: { userId: req.userId, schoolId } },
      update: { note: note ?? null },
      create: { userId: req.userId, schoolId, note: note ?? null },
    });
    res.status(201).json(saved);
  });

  router.delete('/:schoolId', async (req, res) => {
    const schoolId = Number(req.params.schoolId);
    if (!Number.isInteger(schoolId)) return res.status(400).json({ error: 'That school id is not valid.' });
    await prisma.savedSchool.deleteMany({ where: { userId: req.userId, schoolId } });
    res.status(204).end();
  });

  return router;
}

module.exports = { createSavedRouter };
