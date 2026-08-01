import { Test, TestingModule } from '@nestjs/testing';
import { AppLogger } from './app-logger.service';
import * as fs from 'fs';

jest.mock('fs');

describe('AppLogger', () => {
  let logger: AppLogger;

  beforeEach(async () => {
    jest.clearAllMocks();

    (fs.existsSync as jest.Mock).mockReturnValue(false);
    (fs.readdirSync as jest.Mock).mockReturnValue([]);
    (fs.statSync as jest.Mock).mockReturnValue({
      size: 1000,
      mtime: new Date(),
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [AppLogger],
    }).compile();

    logger = module.get<AppLogger>(AppLogger);
  });

  it('should be defined', () => {
    expect(logger).toBeDefined();
  });

  it('should log messages for all log levels', () => {
    const consoleLogSpy = jest
      .spyOn(console, 'log')
      .mockImplementation(() => {});
    const consoleErrorSpy = jest
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    logger.log('Info message', 'Context');
    expect(consoleLogSpy).toHaveBeenCalledWith(expect.stringContaining('INFO'));

    logger.warn('Warn message', 'Context');
    expect(consoleLogSpy).toHaveBeenCalledWith(expect.stringContaining('WARN'));

    logger.debug('Debug message', 'Context');
    expect(consoleLogSpy).toHaveBeenCalledWith(
      expect.stringContaining('DEBUG'),
    );

    logger.verbose('Verbose message', 'Context');
    expect(consoleLogSpy).toHaveBeenCalledWith(
      expect.stringContaining('VERBOSE'),
    );

    logger.error('Error message', 'trace stack', 'Context');
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('ERROR'),
    );

    logger.critical('Critical issue', 'Context', 'stack', { extra: 1 });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('CRITICAL'),
    );

    logger.security('Security warning', 'Context', { ip: '127.0.0.1' });
    logger.integration('HL7 integration', 'Context', { port: 51214 });
    logger.audit('User audit', 'Context', { mutation: 'create' });

    expect(fs.appendFileSync).toHaveBeenCalled();

    consoleLogSpy.mockRestore();
    consoleErrorSpy.mockRestore();
  });

  it('should handle log rotation when files exceed size limits', () => {
    // Prevent infinite loop by returning false for any suffix path containing .2.log
    (fs.existsSync as jest.Mock).mockImplementation((p: string) => {
      if (p.includes('.2.log')) return false;
      return true;
    });

    (fs.statSync as jest.Mock).mockReturnValue({
      size: 11 * 1024 * 1024, // 11MB, exceeds 10MB limit
      mtime: new Date(),
    });

    const consoleLogSpy = jest
      .spyOn(console, 'log')
      .mockImplementation(() => {});

    logger.log('Log rotation trigger');

    expect(fs.appendFileSync).toHaveBeenCalled();
    expect(fs.statSync).toHaveBeenCalled();

    consoleLogSpy.mockRestore();
  });

  it('should clean up logs older than 7 days on initialization', () => {
    (fs.existsSync as jest.Mock).mockReturnValue(true);
    (fs.readdirSync as jest.Mock).mockReturnValue([
      'app-old.log',
      'app-new.log',
    ]);
    (fs.statSync as jest.Mock).mockImplementation((filePath: string) => {
      if (filePath.includes('app-old.log')) {
        return {
          mtime: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000), // 8 days old
        };
      }
      return {
        mtime: new Date(),
      };
    });

    new AppLogger();

    expect(fs.unlinkSync).toHaveBeenCalledWith(
      expect.stringContaining('app-old.log'),
    );
    expect(fs.unlinkSync).not.toHaveBeenCalledWith(
      expect.stringContaining('app-new.log'),
    );
  });

  it('should handle write errors gracefully', () => {
    (fs.existsSync as jest.Mock).mockReturnValue(false);
    (fs.appendFileSync as jest.Mock).mockImplementation(() => {
      throw new Error('Disk full');
    });

    const consoleErrorSpy = jest
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    logger.log('Failed write message');

    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('Failed to write log file'),
      expect.any(Error),
    );

    consoleErrorSpy.mockRestore();
  });

  it('should handle cleanup errors gracefully', () => {
    (fs.existsSync as jest.Mock).mockReturnValue(true);
    (fs.readdirSync as jest.Mock).mockImplementation(() => {
      throw new Error('Read error');
    });

    const consoleErrorSpy = jest
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    new AppLogger();

    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('Failed to cleanup old logs'),
      expect.any(Error),
    );

    consoleErrorSpy.mockRestore();
  });
});
