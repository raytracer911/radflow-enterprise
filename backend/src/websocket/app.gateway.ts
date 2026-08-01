import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, WebSocket } from 'ws';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '../config/config.service';

@Injectable()
@WebSocketGateway({ path: '/ws' })
export class AppGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  constructor(private readonly configService: ConfigService) {}

  private clients: Set<WebSocket> = new Set();

  handleConnection(client: WebSocket) {
    this.clients.add(client);
    console.log('WS Client connected, total active:', this.clients.size);

    client.on('message', async (data) => {
      try {
        const isMaintenance =
          await this.configService.getBoolean('maintenance_mode');
        if (isMaintenance) {
          const parsed = JSON.parse(data.toString());
          const isWriteMutation =
            parsed.event &&
            (parsed.event.includes('create') ||
              parsed.event.includes('update') ||
              parsed.event.includes('delete') ||
              parsed.event.includes('reassign') ||
              parsed.event.includes('cancel') ||
              parsed.event.includes('complete') ||
              parsed.event.includes('accept') ||
              parsed.event.includes('reject'));
          if (isWriteMutation) {
            client.send(
              JSON.stringify({
                event: 'error',
                data: { message: '503 System Under Maintenance' },
              }),
            );
          }
        }
      } catch (err) {}
    });
  }

  handleDisconnect(client: WebSocket) {
    this.clients.delete(client);
    console.log('WS Client disconnected, total active:', this.clients.size);
  }

  broadcast(event: string, data: any) {
    const payload = JSON.stringify({ event, data });
    for (const client of this.clients) {
      if (client.readyState === WebSocket.OPEN) {
        try {
          client.send(payload);
        } catch (err) {
          console.error('Failed to send WS message to client', err);
        }
      }
    }
  }
}
