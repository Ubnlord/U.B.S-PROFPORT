import app from '../appServer.ts';

// Route all API requests not handled by dedicated Vercel functions through the
// existing Express application. This keeps the established auth, authorization,
// rate limiting, validation, and banking routes available in production.
export default app;
