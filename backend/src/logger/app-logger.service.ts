import { LoggerService, Injectable } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class AppLogger implements LoggerService {
  private logDir = path.resolve(process.cwd(), 'logs');

  constructor() {
    if (!fs.existsSync(this.logDir)) {
      fs.mkdirSync(this.logDir, { recursive: true });
    }
    this.cleanupOldLogs();
  }

  log(message: any, context?: string) {
    this.write('app', 'INFO', message, context);
  }

  error(message: any, trace?: string, context?: string) {
    this.write('error', 'ERROR', message, context, trace);
  }

  warn(message: any, context?: string) {
    this.write('app', 'WARN', message, context);
  }

  debug(message: any, context?: string) {
    this.write('app', 'DEBUG', message, context);
  }

  verbose(message: any, context?: string) {
    this.write('app', 'VERBOSE', message, context);
  }

  // Decoupled logging streams
  security(message: string, context?: string, payload?: any) {
    this.write('security', 'WARN', message, context, undefined, payload);
  }

  integration(message: string, context?: string, payload?: any) {
    this.write('integration', 'INFO', message, context, undefined, payload);
  }

  audit(message: string, context?: string, payload?: any) {
    this.write('audit', 'INFO', message, context, undefined, payload);
  }

  critical(message: string, context?: string, trace?: string, payload?: any) {
    this.write('error', 'CRITICAL', message, context, trace, payload);
  }

  private write(
    stream: 'app' | 'security' | 'integration' | 'audit' | 'error',
    level: string,
    message: any,
    context?: string,
    trace?: string,
    payload?: any,
  ) {
    const timestamp = new Date().toISOString();
    const formattedMessage =
      typeof message === 'object' ? JSON.stringify(message) : String(message);

    const logEntry = {
      timestamp,
      level,
      context: context || 'Application',
      message: formattedMessage,
      ...(trace && { trace }),
      ...(payload && { payload }),
    };

    const logLine = JSON.stringify(logEntry);

    // Output to stdout/stderr in dev mode
    if (level === 'ERROR' || level === 'CRITICAL') {
      console.error(
        `[${timestamp}] [${level}] [${context || 'Application'}] ${formattedMessage}`,
      );
      if (trace) console.error(trace);
    } else {
      console.log(
        `[${timestamp}] [${level}] [${context || 'Application'}] ${formattedMessage}`,
      );
    }

    const dateStr = new Date().toISOString().split('T')[0];
    const baseFilePath = path.join(this.logDir, `${stream}-${dateStr}.log`);

    this.writeWithRotation(baseFilePath, logLine);
  }

  private writeWithRotation(filePath: string, logLine: string) {
    try {
      if (fs.existsSync(filePath)) {
        const stats = fs.statSync(filePath);
        if (stats.size >= 10 * 1024 * 1024) {
          // 10MB limit
          let i = 1;
          let suffixPath = filePath.replace('.log', `.${i}.log`);
          while (fs.existsSync(suffixPath)) {
            const suffixStats = fs.statSync(suffixPath);
            if (suffixStats.size < 10 * 1024 * 1024) {
              break;
            }
            i++;
            suffixPath = filePath.replace('.log', `.${i}.log`);
          }
          fs.appendFileSync(suffixPath, logLine + '\n');
          return;
        }
      }
      fs.appendFileSync(filePath, logLine + '\n');
    } catch (err) {
      console.error('Failed to write log file with rotation:', err);
    }
  }

  private cleanupOldLogs() {
    try {
      if (!fs.existsSync(this.logDir)) return;
      const files = fs.readdirSync(this.logDir);
      const now = Date.now();
      const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

      files.forEach((file) => {
        const filePath = path.join(this.logDir, file);
        const stats = fs.statSync(filePath);
        const age = now - stats.mtime.getTime();

        if (age > sevenDaysMs) {
          fs.unlinkSync(filePath);
        }
      });
    } catch (err) {
      console.error('Failed to cleanup old logs:', err);
    }
  }
}
