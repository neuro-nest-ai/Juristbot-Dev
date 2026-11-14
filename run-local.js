require('dotenv').config({ path: '.env.Dev' });
process.env.PORT = '3002';
process.env.DEMO_AUTH_ENABLED = 'true';
process.env.DEMO_LOGIN_EMAIL = 'demo.user@juristbot.local';
process.env.DEMO_LOGIN_PASSWORD = 'Demo@12345';
process.env.DEMO_ADMIN_LOGIN_EMAIL = 'demo.admin@juristbot.local';
process.env.DEMO_ADMIN_LOGIN_PASSWORD = 'Admin@12345';
process.env.CORS_ORIGIN_CLIENT = 'http://localhost:3000,http://localhost:3004,http://localhost:5173,http://127.0.0.1:3000,http://127.0.0.1:3004,http://127.0.0.1:5173';
// Marketplace data must persist in MySQL across API restarts.
process.env.MARKETPLACE_MEMORY_MODE = 'false';
process.env.MARKETPLACE_DB_ONLY = 'true';
process.env.MARKETPLACE_DB_HOST = '127.0.0.1';
process.env.MARKETPLACE_DB_PORT = '3307';
process.env.MARKETPLACE_DB_NAME = 'juristbot_dev';
process.env.MARKETPLACE_DB_USER = 'juristbot_dev';
process.env.MARKETPLACE_DB_PASSWORD = 'juristbot_local_dev';
require('./App');
