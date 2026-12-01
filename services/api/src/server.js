import { loadConfig } from './config.js';
import { createApp, logger } from './app.js';

const config = loadConfig();
const app = createApp({ serviceName: 'api' });

app.listen(config.PORT, () => {
  logger.info(`api đang chạy tại cổng ${config.PORT}`);
});
