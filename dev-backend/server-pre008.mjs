// LOCAL-ONLY: fake backend with migrations 005-007 but WITHOUT the photo album (tests graceful behavior before 008 is applied).
import { startServer } from './server.mjs';
await startServer({ dbOptions: { album: false } });
