import type { FastifyReply } from 'fastify';

interface SseClient {
  id: string;
  userId: number;
  reply: FastifyReply;
}

const clients = new Map<string, SseClient>();

export function addSseClient(id: string, userId: number, reply: FastifyReply): void {
  clients.set(id, { id, userId, reply });
  reply.raw.on('close', () => {
    clients.delete(id);
  });
}

export function broadcastEvent(userId: number, event: string, payload: unknown): void {
  const message = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const [id, client] of clients.entries()) {
    if (client.userId !== userId) continue;
    try {
      client.reply.raw.write(message);
    } catch {
      clients.delete(id);
    }
  }
}

setInterval(() => {
  const ping = `: ping ${Date.now()}\n\n`;
  for (const [id, client] of clients.entries()) {
    try {
      client.reply.raw.write(ping);
    } catch {
      clients.delete(id);
    }
  }
}, 25000).unref();
