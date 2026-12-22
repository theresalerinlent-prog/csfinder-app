// The starting point. This file only plugs the real pieces together and turns the server on.
// The actual app lives in src/createApp.js.
require('dotenv').config();
const prisma = require('./src/lib/prisma');
const { createApp } = require('./src/createApp');

const app = createApp({ prisma, jwtSecret: process.env.JWT_SECRET });

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Listening on port ${PORT}`);
});
