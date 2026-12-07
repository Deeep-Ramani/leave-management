import path from 'node:path';
import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import { getRequestContext } from '../common/utils/request-context.js';
import { env } from './env.js';

/**
 * The only file that imports winston. Everything else uses `logger.info(message, meta?)`,
 * so switching library or adding a transport (CloudWatch, Datadog, ...) happens here only.
 *
 * Output:
 *  - console: colored one-liners in development, JSON lines elsewhere
 *  - files (LOG_TO_FILE=true): logs/app-YYYY-MM-DD.log (everything >= LOG_LEVEL)
 *                              logs/error-YYYY-MM-DD.log (errors only)
 *    rotated daily, gzipped, kept 14 days
 *  - silent under NODE_ENV=test
 */

const { combine, timestamp, json, colorize, printf } = winston.format;

/** Error objects lose message/stack in JSON.stringify — convert any Error in the metadata. */
const serializeErrors = winston.format(info => {
  for (const [key, value] of Object.entries(info)) {
    if (value instanceof Error) {
      info[key] = {
        name: value.name,
        message: value.message,
        stack: value.stack,
        ...('code' in value ? { code: value.code } : {}),
      };
    }
  }
  return info;
});

/** Adds requestId/userId of the current HTTP request (see utils/request-context.ts). */
const addRequestContext = winston.format(info => {
  const context = getRequestContext();
  if (context) {
    info.requestId ??= context.requestId;
    if (context.userId) info.userId ??= context.userId;
  }
  return info;
});

const jsonFormat = combine(timestamp(), addRequestContext(), serializeErrors(), json());

const prettyFormat = combine(
  timestamp({ format: 'HH:mm:ss' }),
  addRequestContext(),
  serializeErrors(),
  colorize(),
  printf(({ timestamp: time, level, message, ...meta }) => {
    const { err, ...rest } = meta as { err?: { stack?: string } } & Record<string, unknown>;
    const extra = Object.keys(rest).length ? ` ${JSON.stringify(rest)}` : '';
    const stack = err?.stack ? `\n${err.stack}` : '';
    return `${String(time)} ${level}: ${String(message)}${extra}${stack}`;
  }),
);

const transports: winston.transport[] = [
  new winston.transports.Console({
    format: env.NODE_ENV === 'development' ? prettyFormat : jsonFormat,
  }),
];

if (env.LOG_TO_FILE && env.NODE_ENV !== 'test') {
  const fileOptions = {
    dirname: path.resolve(env.LOG_DIR),
    datePattern: 'YYYY-MM-DD',
    zippedArchive: true,
    maxSize: '20m',
    maxFiles: '14d',
    format: jsonFormat,
  };
  transports.push(
    new DailyRotateFile({ ...fileOptions, filename: 'app-%DATE%.log' }),
    new DailyRotateFile({ ...fileOptions, filename: 'error-%DATE%.log', level: 'error' }),
  );
}

const baseLogger = winston.createLogger({
  level: env.LOG_LEVEL,
  silent: env.NODE_ENV === 'test',
  transports,
});

type LogMeta = Record<string, unknown>;

export const logger = {
  error: (message: string, meta?: LogMeta): void => void baseLogger.error(message, meta),
  warn: (message: string, meta?: LogMeta): void => void baseLogger.warn(message, meta),
  info: (message: string, meta?: LogMeta): void => void baseLogger.info(message, meta),
  /** One line per HTTP request (written by the request-context middleware). */
  http: (message: string, meta?: LogMeta): void => void baseLogger.http(message, meta),
  debug: (message: string, meta?: LogMeta): void => void baseLogger.debug(message, meta),
};
