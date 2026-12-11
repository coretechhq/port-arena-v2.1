import { createApp } from './app.mjs';

const port = Number(process.env.PORT || 3000);
const origin = process.env.PUBLIC_ORIGIN || `http://localhost:${port}`;
const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret, HOST: host = '127.0.0.1' } = process.env;
if (Boolean(clientId) !== Boolean(clientSecret)) throw new Error('Set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.');
if (!clientId) console.warn('Google sign-in is disabled until OAuth credentials are configured.');
createApp({ origin, clientId, clientSecret }).listen(port, host, () => console.log(`PortArena: ${origin}`));
