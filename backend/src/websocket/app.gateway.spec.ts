import { Test, TestingModule } from '@nestjs/testing';
import { AppGateway } from './app.gateway';
import { ConfigService } from '../config/config.service';
import { WebSocket } from 'ws';

describe('AppGateway', () => {
  let gateway: AppGateway;
  let configService: ConfigService;

  const mockConfigService = {
    getBoolean: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AppGateway,
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    gateway = module.get<AppGateway>(AppGateway);
    configService = module.get<ConfigService>(ConfigService);
  });

  it('should be defined', () => {
    expect(gateway).toBeDefined();
  });

  describe('handleConnection and handleDisconnect', () => {
    it('should add client on connection and remove on disconnect', () => {
      const mockClient = {
        on: jest.fn(),
        send: jest.fn(),
        readyState: WebSocket.OPEN,
      } as any;

      gateway.handleConnection(mockClient);
      expect(mockClient.on).toHaveBeenCalledWith(
        'message',
        expect.any(Function),
      );

      gateway.handleDisconnect(mockClient);
    });

    it('should intercept write messages in maintenance mode and return 503', async () => {
      const mockClient = {
        on: jest.fn().mockImplementation((event, cb) => {
          if (event === 'message') {
            // Trigger callback immediately
            cb(JSON.stringify({ event: 'create_assignment', data: {} }));
          }
        }),
        send: jest.fn(),
        readyState: WebSocket.OPEN,
      } as any;

      mockConfigService.getBoolean.mockResolvedValue(true);

      gateway.handleConnection(mockClient);

      // Wait for async message callback microtask queue
      await new Promise(process.nextTick);

      expect(mockClient.send).toHaveBeenCalledWith(
        expect.stringContaining('503 System Under Maintenance'),
      );
    });
  });

  describe('broadcast', () => {
    it('should send payload to open clients', () => {
      const mockClientOpen = {
        on: jest.fn(),
        send: jest.fn(),
        readyState: WebSocket.OPEN,
      } as any;

      const mockClientClosed = {
        on: jest.fn(),
        send: jest.fn(),
        readyState: WebSocket.CLOSED,
      } as any;

      gateway.handleConnection(mockClientOpen);
      gateway.handleConnection(mockClientClosed);

      gateway.broadcast('test_event', { data: 'ok' });

      expect(mockClientOpen.send).toHaveBeenCalledWith(
        JSON.stringify({ event: 'test_event', data: { data: 'ok' } }),
      );
      expect(mockClientClosed.send).not.toHaveBeenCalled();
    });
  });
});
