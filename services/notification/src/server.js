import { loadConfig } from './config.js';
import { createApp, logger } from './app.js';

const config = loadConfig();
const app = createApp({ serviceName: 'notification' });

app.listen(config.PORT, () => {
  logger.info(`notification đang chạy tại cổng ${config.PORT}`);
});
