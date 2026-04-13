import pino from 'pino';

const isProduction = process.env.NODE_ENV === 'production';

export const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  ...(isProduction
    ? {
        // Cloud Logging severity mapping
        formatters: {
          level(label: string) {
            const severityMap: Record<string, string> = {
              trace: 'DEBUG',
              debug: 'DEBUG',
              info: 'INFO',
              warn: 'WARNING',
              error: 'ERROR',
              fatal: 'CRITICAL',
            };
            return { severity: severityMap[label] ?? 'DEFAULT' };
          },
        },
        messageKey: 'message',
      }
    : {
        transport: {
          target: 'pino-pretty',
          options: { colorize: true },
        },
      }),
});

export function createChildLogger(name: string) {
  return logger.child({ module: name });
}
