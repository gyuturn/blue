import * as Sentry from '@sentry/nextjs';
import { sentryServerOptions } from '@/lib/sentryOptions';

Sentry.init(sentryServerOptions);
