import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';
import { buildApiOpenApi } from './openapi.js';

export function createOpenApiRouter() {
  const router = Router();
  const document = buildApiOpenApi();
  const options = {
    customSiteTitle: document.info.title,
    swaggerOptions: {
      url: '../openapi.json',
      validatorUrl: null,
    },
  };

  router.get('/openapi.json', (_req, res) => res.json(document));
  router.use('/docs', swaggerUi.serveFiles(null, options), swaggerUi.setup(null, options));
  return router;
}
