import { loadConfig } from './config.js';
import { createApp, logger } from './app.js';

const config = loadConfig();
const app = createApp({ serviceName: 'payment' });

app.listen(config.PORT, () => {
  logger.info(`payment đang chạy tại cổng ${config.PORT}`);
});
