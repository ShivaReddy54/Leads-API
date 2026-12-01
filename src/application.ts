import express, { type Express } from 'express';
import {
  contentSecurityPolicy,
  crossOriginEmbedderPolicy,
  crossOriginOpenerPolicy,
  crossOriginResourcePolicy,
  originAgentCluster,
  referrerPolicy,
  strictTransportSecurity,
  xContentTypeOptions,
  xDnsPrefetchControl,
  xDownloadOptions,
  xFrameOptions,
  xPermittedCrossDomainPolicies,
  xXssProtection,
} from 'helmet';
import { apiKeyAuth } from './middleware/apiKeyAuth.js';
import { errorHandler } from './middleware/errorHandler.js';
import { methodNotAllowed, notFound } from './middleware/notFound.js';
import leadsRoutes from './routes/leads.routes.js';
import healthRoutes from './routes/health.routes.js';

export function buildApp(): Express {
  return configureApp(express());
}

export function configureApp(app: Express): Express {
  app.disable('x-powered-by');

  // Apply Helmet's default security headers.
  app.use(
    contentSecurityPolicy(),
    crossOriginEmbedderPolicy(),
    crossOriginOpenerPolicy(),
    crossOriginResourcePolicy(),
    originAgentCluster(),
    referrerPolicy(),
    strictTransportSecurity(),
    xContentTypeOptions(),
    xDnsPrefetchControl(),
    xDownloadOptions(),
    xFrameOptions(),
    xPermittedCrossDomainPolicies(),
    xXssProtection()
  );

  // Auth runs BEFORE body parsing: an unauthenticated request never gets a
  // more specific error (404, parse error, ...) than 401. Auth beats 404.
  app.use(apiKeyAuth);

  // strict: false so a well-formed JSON body that isn't an object (a string,
  // an array) reaches our validation and produces a consistent 422 instead of
  // an opaque parser 400. Malformed JSON still fails here -> 400.
  app.use(express.json({ limit: '100kb', strict: false }));

  // Real routes.
  app.use(leadsRoutes);
  app.use(healthRoutes);

  // Known paths with unsupported methods -> 405 + Allow (after real routes,
  // so the real handlers always win).
  app.all('/api/leads', methodNotAllowed(['GET', 'POST']));
  app.all('/api/leads/:id', methodNotAllowed(['GET', 'PATCH']));
  app.all('/api/health', methodNotAllowed(['GET']));

  // Everything else -> 404.
  app.use(notFound);

  // Central error envelope.
  app.use(errorHandler);

  return app;
}
