// Guards routes that need a logged-in person.
// The browser sends its login token in a header that looks like: Authorization: Bearer <token>.
// If the token is missing, fake or expired, we stop right here and the route never runs.
const jwt = require('jsonwebtoken');

function requireAuth(jwtSecret) {
  return (req, res, next) => {
    const header = req.headers.authorization || '';
    const [type, token] = header.split(' ');
    if (type !== 'Bearer' || !token) {
      return res.status(401).json({ error: 'Please log in first.' });
    }
    try {
      // Naming the algorithm on purpose. It blocks a known trick where an attacker picks a weaker one.
      const payload = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
      req.userId = Number(payload.sub);
      next();
    } catch {
      res.status(401).json({ error: 'Your login expired. Please log in again.' });
    }
  };
}

module.exports = { requireAuth };
