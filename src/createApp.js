// Builds the whole Express app. It takes the database as an input instead of grabbing it itself.
// That one choice is what lets the tests swap in a fake database and run without internet.
const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const { requireAuth } = require('./middleware/auth');
const { createAuthRouter } = require('./routes/auth');
const { createSchoolsRouter } = require('./routes/schools');
const { createSavedRouter } = require('./routes/saved');

function createApp({ prisma, jwtSecret, authLimit = 20 }) {
  if (!jwtSecret) throw new Error('JWT_SECRET is missing. Add it to your .env file.');

  const app = express();
  // Hosting sites put a middleman in front of us. This tells Express to read the visitor's real address
  // from it, otherwise the login limit below would treat everyone on the internet as one person.
  app.set('trust proxy', 1);
  app.use(helmet()); // Adds a bundle of safety headers to every response. One line, a lot of protection.
  app.use(cors()); // Lets a frontend on another address talk to this server.
  app.use(express.json({ limit: '10kb' })); // Without this, request bodies show up empty. The limit blocks giant junk.
  app.use(express.static(path.join(__dirname, '..', 'public'))); // Serves the website in /public.

  // Hosting sites ping this to see if we're alive. It's also the first thing I check when something breaks.
  app.get('/health', (req, res) => res.json({ status: 'ok' }));

  // Stops someone from guessing passwords all day. 20 tries per 15 minutes is plenty for a real person.
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: authLimit,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many attempts. Please wait a few minutes and try again.' },
  });
  app.use('/api/auth', authLimiter, createAuthRouter({ prisma, jwtSecret }));
  app.use('/api/schools', createSchoolsRouter({ prisma }));
  app.use('/api/saved', requireAuth(jwtSecret), createSavedRouter({ prisma }));

  // Anything under /api that we didn't build gets a clean answer instead of an HTML error page.
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

  // The safety net. Any crash lands here. We log the real error for me, and show the visitor nothing scary.
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'That request was not valid JSON.' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on our end.' });
  });

  return app;
}

module.exports = { createApp };
