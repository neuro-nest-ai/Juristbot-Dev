require('dotenv').config({ path: '.env.Dev' });
process.env.NODE_ENV = 'Dev';
process.env.PORT = process.env.PORT || '3002';
process.env.DEMO_AUTH_ENABLED = 'true';
process.env.DEMO_LOGIN_EMAIL = 'steffi.francis98@gmail.com';
process.env.DEMO_LOGIN_PASSWORD = 'Demo@12345';
process.env.DEMO_ADVOCATE_LOGIN_EMAIL = 'steffi.francis98@gmail.com';
process.env.DEMO_ADMIN_NOTIFICATION_EMAIL = 'steffi@neuronestai.in';
process.env.DEMO_ADMIN_LOGIN_EMAIL = 'demo.admin@juristbot.local';
process.env.DEMO_ADMIN_LOGIN_PASSWORD = 'Admin@12345';
process.env.CORS_ORIGIN_CLIENT = 'http://localhost:3000,http://localhost:3004,http://localhost:3012,http://localhost:5173,http://127.0.0.1:3000,http://127.0.0.1:3004,http://127.0.0.1:3012,http://127.0.0.1:5173,http://192.168.1.105:3000';
// Marketplace data must persist in MySQL across API restarts.
process.env.MARKETPLACE_MEMORY_MODE = 'false';
process.env.MARKETPLACE_DB_ONLY = 'true';
// Local demo settlement uses the marketplace test branch, never a real transfer.
process.env.RAZORPAY_LOCAL_TEST_BYPASS = 'false';
process.env.ADMIN_RAZORPAY_LOCAL_TEST = 'true';
process.env.RAZORPAY_CHECKOUT_KEY_ID = 'rzp_test_1DP5mmOlF5G5ag';
process.env.RAZORPAY_ROUTE_ACCOUNT_ID = 'acc_test_demo_advocate';
process.env.MARKETPLACE_DB_HOST = '127.0.0.1';
process.env.MARKETPLACE_DB_PORT = '3307';
process.env.MARKETPLACE_DB_NAME = 'juristbot_dev';
process.env.MARKETPLACE_DB_USER = 'juristbot_dev';
process.env.MARKETPLACE_DB_PASSWORD = 'juristbot_local_dev';
require('./App');
