import type { ChildProcessWithoutNullStreams } from 'child_process';
import { Router, type Request, type Response } from 'express';
import { exec as ytdlpExec } from 'yt-dlp-exec';
import { queryParam } from '../lib/query';

const router = Router();

function normalizeYoutubeUrl(input: string): string {
  try {
    const parsed = new URL(input);
    if (parsed.hostname === 'youtu.be') {
      const videoId = parsed.pathname.slice(1);
      return videoId ? `https://www.youtube.com/watch?v=${videoId}` : input;
    }

    if (parsed.hostname.endsWith('youtube.com')) {
      const videoId = parsed.searchParams.get('v');
      if (videoId) {
        return `https://www.youtube.com/watch?v=${videoId}`;
      }
    }
  } catch (error) {
    console.error('Invalid URL format', error);
  }

  return input;
}

router.get('/download', async (req: Request, res: Response) => {
  const url = queryParam(req.query.url);
  const filename = queryParam(req.query.filename) ?? 'video.mp4';

  if (!url) {
    res.status(400).send('Invalid YouTube URL');
    return;
  }

  const videoUrl = normalizeYoutubeUrl(url);

  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Content-Type', 'video/mp4');

  try {
    const child = ytdlpExec(
      videoUrl,
      {
        output: '-',
        format: 'best[ext=mp4]/best',
        quiet: true,
        noWarnings: true,
        noProgress: true,
      },
      {
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    ) as unknown as ChildProcessWithoutNullStreams;

    child.stdout.pipe(res);

    child.stderr.on('data', (chunk: Buffer) => {
      console.error('yt-dlp stderr:', chunk.toString());
    });

    child.on('close', (code) => {
      if (code !== 0 && !res.writableEnded) {
        res.status(500).end('YouTube download failed');
      }
    });

    child.on('error', (error) => {
      console.error('yt-dlp error:', error);
      if (!res.writableEnded) {
        res.status(500).end('YouTube download failed');
      }
    });

    res.on('close', () => {
      if (!child.killed) {
        child.kill();
      }
    });
  } catch (error) {
    console.error(error);
    if (!res.writableEnded) {
      res.status(500).end('Failed to download YouTube video');
    }
  }
});

export default router;
