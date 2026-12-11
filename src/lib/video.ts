// Instagram Reels 仕様準拠の FFMPEG 設定とジョブキューの共通モジュール
// - upload / retry / upload-complete の全ルートから共有利用する
// - 仕様変更時はここのみ修正すれば全ルートに反映される

import crypto from 'crypto';
import fs from 'fs/promises';
import { createWriteStream } from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSiteUrl } from '@/lib/constants';
import { getConfig } from '@/lib/instagram';
import { pipeline } from 'stream/promises';
import { Readable } from 'stream';
import dns from 'dns/promises';
import net from 'net';
import { MAX_UPLOAD_BYTES } from '@/lib/security-utils';

export type FfmpegMode = 'fast' | 'balanced' | 'high-quality';

/** FFmpeg 並列実行上限（CPU/メモリ枯渇によるサーバー停止を防ぐ） */
export const MAX_CONCURRENT_FFMPEG = 2;

function isPrivateAddress(address: string): boolean {
  const value = address.toLowerCase();
  if (value.startsWith('::ffff:')) return isPrivateAddress(value.slice(7));
  if (value.includes(':')) return value === '::1' || value.startsWith('fc') || value.startsWith('fd') || value.startsWith('fe80:') || value === '::';
  const octets = value.split('.').map(Number);
  if (octets.length !== 4 || octets.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = octets;
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
}

let activeFfmpegJobs = 0;
const ffmpegQueue: (() => void)[] = [];

function processFfmpegQueue() {
  if (activeFfmpegJobs >= MAX_CONCURRENT_FFMPEG || ffmpegQueue.length === 0) return;
  const nextJob = ffmpegQueue.shift();
  if (nextJob) {
    activeFfmpegJobs++;
    nextJob();
  }
}

/** ジョブをキューに追加し、空きが出次第実行する */
export function queueFfmpegJob(job: () => Promise<void>) {
  ffmpegQueue.push(async () => {
    try {
      await job();
    } finally {
      activeFfmpegJobs--;
      processFfmpegQueue();
    }
  });
  processFfmpegQueue();
}

/**
 * Instagram Reels 仕様準拠の FFMPEG 引数を生成する
 * - H.264 high@4.2, yuv420p, 偶数解像度, 30fps固定
 * - GOP=60 (= 2秒 closed GOP), maxrate 5M
 * - 音声 AAC 48kHz ステレオ 128kbps, +faststart
 *
 * これらは Meta Graph API のメディアコンテナ取り込みエラー
 * (例: code 2207076 "Media upload has failed") の主要因を排除するためのもの。
 */
export function buildReelsFfmpegArgs(
  inputPath: string,
  outputPath: string,
  mode: FfmpegMode = 'balanced'
): string[] {
  let preset = 'fast';
  let crf = '23';
  if (mode === 'fast') { preset = 'ultrafast'; crf = '28'; }
  if (mode === 'high-quality') { preset = 'slow'; crf = '18'; }

  return [
    '-y',
    '-protocol_whitelist', 'file',
    '-t', '600',
    '-i', inputPath,
    '-c:v', 'libx264',
    '-profile:v', 'high',
    '-level', '4.2',
    '-preset', preset,
    '-crf', crf,
    '-pix_fmt', 'yuv420p',
    '-vf', 'scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2,fps=30',
    '-g', '60',
    '-keyint_min', '60',
    '-sc_threshold', '0',
    '-maxrate', '5M',
    '-bufsize', '10M',
    '-c:a', 'aac',
    '-b:a', '128k',
    '-ar', '48000',
    '-ac', '2',
    '-movflags', '+faststart',
    outputPath,
  ];
}

export interface NormalizeReelsOptions {
  /** 入力 (ローカルパスまたは http(s) URL。ffmpeg はどちらも入力可) */
  input: string;
  /** 対象 media_library レコードID */
  mediaId: string;
  /** ffmpeg 品質モード */
  mode?: FfmpegMode;
  /** 変換成功後に削除するローカル元ファイルパス (リモートURLなら不要) */
  cleanupRawPath?: string;
  /** ログラベル (例: 'UPLOAD', 'RETRY', 'NORMALIZE') */
  label?: string;
  /** ログファイルを上書きするか (true=w / false=a) */
  truncateLog?: boolean;
}

/**
 * 動画を Reels 仕様に正規化し、結果を Supabase media_storage にアップロードして
 * media_library.file_url を差し替える。共通ジョブキュー経由で実行される。
 *
 * 成功: status='queued' / file_url=Supabase公開URL
 * 失敗: status='failed'
 *
 * upload, retry, upload-complete の全経路で本関数を共有する。
 */
export function scheduleReelsNormalization(
  supabase: SupabaseClient,
  opts: NormalizeReelsOptions
): void {
  const { input, mediaId, mode = 'balanced', cleanupRawPath, label = 'FFMPEG', truncateLog = true } = opts;

  queueFfmpegJob(async () => {
    return new Promise<void>((resolve) => {
      // 重要: いかなる経路でも resolve() が呼ばれるよう保証する。
      // resolve漏れがあると activeFfmpegJobs が減らずキューが永久に詰まる。
      let resolved = false;
      const safeResolve = () => {
        if (!resolved) { resolved = true; resolve(); }
      };
      const markFailed = async (reason: string, _err?: unknown) => {
        console.error(`[${label} FAIL] ${reason} mediaId=${mediaId}`);
        try {
          await supabase.from('media_library').update({ status: 'failed' }).eq('id', mediaId);
        } catch (dbErr) {
          console.error(`[${label} FAIL → DB UPDATE ERROR]`);
        }
        safeResolve();
      };

      (async () => {
        const uploadDir = path.join(process.cwd(), 'public', 'uploads');
        await fs.mkdir(uploadDir, { recursive: true }).catch(() => {});

        let safeInput = input;
        if (/^https?:\/\//i.test(input)) {
          const parsed = new URL(input);
          const config = getConfig();
          const trustedHosts = new Set<string>();
          for (const raw of [config.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_URL, getSiteUrl(config)]) {
            try { trustedHosts.add(new URL(raw!).hostname.toLowerCase()); } catch { /* unset/invalid */ }
          }
          const ipLike = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/i.test(parsed.hostname);
          if (parsed.username || parsed.password || ipLike || !trustedHosts.has(parsed.hostname.toLowerCase())) throw new Error('Untrusted video input URL');
          if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost') throw new Error('Video input URL must use HTTPS');
          const addresses = net.isIP(parsed.hostname) ? [{ address: parsed.hostname }] : await dns.lookup(parsed.hostname, { all: true });
          if (!addresses.length || addresses.some(({ address }) => isPrivateAddress(address))) throw new Error('Private video input host is not allowed');
          const response = await fetch(parsed, { signal: AbortSignal.timeout(30000), redirect: 'error' });
          const length = Number(response.headers.get('content-length') || 0);
          if (!response.ok || length > MAX_UPLOAD_BYTES || !response.body) throw new Error('Video input exceeds size limit or download failed');
          const downloadedPath = path.join(uploadDir, `raw_${crypto.randomUUID()}.mp4`);
          let total = 0;
          const limiter = new (await import('stream')).Transform({ transform(chunk, _enc, callback) { total += chunk.length; callback(total > MAX_UPLOAD_BYTES ? new Error('Video input exceeds size limit') : null, chunk); } });
          try {
            await pipeline(Readable.fromWeb(response.body as never), limiter, createWriteStream(downloadedPath));
          } catch (error) {
            await fs.unlink(downloadedPath).catch(() => {});
            throw error;
          }
          safeInput = downloadedPath;
        } else {
          const resolved = path.resolve(input);
          if (!resolved.startsWith(path.resolve(uploadDir) + path.sep)) throw new Error('Video input path is not allowed');
          const stat = await fs.stat(resolved);
          if (stat.size > MAX_UPLOAD_BYTES) throw new Error('Video input exceeds size limit');
        }

        const finalFilename = `${Date.now()}_${crypto.randomUUID()}.mp4`;
        const finalFilePath = path.join(uploadDir, finalFilename);
        const finalUrl = `${getSiteUrl()}/uploads/${finalFilename}`;

        const logDir = path.join(uploadDir, 'logs');
        const logFilePath = path.join(logDir, `${mediaId}.log`);
        await fs.mkdir(logDir, { recursive: true }).catch(() => {});

        const logStream = createWriteStream(logFilePath, { flags: truncateLog ? 'w' : 'a' });
        logStream.write(`=== ${label} START (${new Date().toISOString()}) ===\nMode: ${mode}\nInput: ${safeInput.startsWith('http') ? '[remote media]' : path.basename(safeInput)}\n`);

        const ffmpeg = spawn('ffmpeg', buildReelsFfmpegArgs(safeInput, finalFilePath, mode));
        const timeout = setTimeout(() => ffmpeg.kill('SIGKILL'), 10 * 60 * 1000);
        ffmpeg.stderr.pipe(logStream, { end: false });
        let hasErrorOccurred = false;

        ffmpeg.on('close', async (code) => {
          clearTimeout(timeout);
          if (safeInput !== input) await fs.unlink(safeInput).catch(() => {});
          if (!hasErrorOccurred) {
            logStream.write(`\n=== ${label} FINISHED WITH CODE ${code} ===\n`);
            logStream.end();
          }

          if (code !== 0) {
            await markFailed(`ffmpeg exited code=${code}`);
            return;
          }

          console.log(`[${label} SUCCESS] ${finalFilename}`);
          try {
            if (cleanupRawPath) {
              await fs.unlink(cleanupRawPath).catch(() => {});
            }
            const { error: updateErr } = await supabase.from('media_library')
              .update({ file_url: finalUrl, status: 'queued' })
              .eq('id', mediaId);
            if (updateErr) {
              await markFailed('DB update to queued failed', updateErr);
              return;
            }
          } catch (updateErr) {
            await markFailed('DB update threw', updateErr);
            return;
          }
          safeResolve();
        });

        ffmpeg.on('error', async (err) => {
          clearTimeout(timeout);
          hasErrorOccurred = true;
          logStream.write(`\nSPAWN ERROR: ${err.message}\n`);
          logStream.end();
          await markFailed('ffmpeg spawn error', err);
        });
      })().catch(async (err) => {
        // IIFE 内で spawn 前に発生した例外 (fs.mkdir, path.join 等) を捕捉。
        // ここで resolve しないとキューが永久に詰まる。
        await markFailed('pre-spawn exception', err);
      });
    });
  });
}
