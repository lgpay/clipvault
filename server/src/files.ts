import fs from 'node:fs';
import type { FastifyReply, FastifyRequest } from 'fastify';

function encodeContentDisposition(fileName: string, inline: boolean): string {
  const cleanName = fileName.replace(/[\r\n"]/g, '_');
  const asciiFallback = cleanName.replace(/[^\x20-\x7E]/g, '_') || 'download';
  const encoded = encodeURIComponent(cleanName);
  const disposition = inline ? 'inline' : 'attachment';
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

export function streamFileWithRange(
  req: FastifyRequest,
  reply: FastifyReply,
  options: {
    filePath: string;
    fileName: string;
    mimeType: string;
    inline?: boolean;
    cacheControl?: string;
  },
) {
  if (!fs.existsSync(options.filePath)) {
    return reply.code(404).send({ error: 'File not found on disk' });
  }

  const stat = fs.statSync(options.filePath);
  const fileSize = stat.size;
  const rangeHeader = req.headers.range;

  reply.header('X-Content-Type-Options', 'nosniff');
  reply.header('Accept-Ranges', 'bytes');
  reply.header('Content-Type', options.mimeType || 'application/octet-stream');
  reply.header('Content-Disposition', encodeContentDisposition(options.fileName, Boolean(options.inline)));
  if (options.cacheControl) {
    reply.header('Cache-Control', options.cacheControl);
  }

  if (rangeHeader && rangeHeader.startsWith('bytes=')) {
    const [startStr, endStr] = rangeHeader.replace(/^bytes=/, '').split('-');
    let start = startStr ? Number.parseInt(startStr, 10) : 0;
    let end = endStr ? Number.parseInt(endStr, 10) : fileSize - 1;

    if (Number.isNaN(start)) {
      const suffixLength = Number.parseInt(endStr, 10);
      start = Math.max(0, fileSize - suffixLength);
      end = fileSize - 1;
    }
    if (Number.isNaN(end) || end >= fileSize) {
      end = fileSize - 1;
    }

    if (start < 0 || start > end || start >= fileSize) {
      reply.header('Content-Range', `bytes */${fileSize}`);
      return reply.code(416).send();
    }

    const chunkSize = end - start + 1;
    reply.code(206);
    reply.header('Content-Range', `bytes ${start}-${end}/${fileSize}`);
    reply.header('Content-Length', chunkSize);
    return reply.send(fs.createReadStream(options.filePath, { start, end }));
  }

  reply.header('Content-Length', fileSize);
  return reply.send(fs.createReadStream(options.filePath));
}
