#!/usr/bin/env node
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { convertAll, DEFAULT_QUALITY } from '../src/convert.js';
import { LOG_LEVELS, Reporter } from '../src/reporter.js';
import { scan, SOURCES } from '../src/scan.js';

const HELP = `Cách dùng: imgconv <thư-mục> --to webp|avif|png [tùy chọn]

Ảnh được chọn:
  --to webp, avif     từ .png, .jpg, .jpeg
  --to png            từ .webp, .avif

Tùy chọn:
  --to <định dạng>    định dạng đích (bắt buộc)
  --out <thư mục>     nơi lưu, giữ cấu trúc thư mục con (mặc định: cạnh ảnh gốc)
  --quality <1-100>   chất lượng (mặc định: webp ${DEFAULT_QUALITY.webp}, avif ${DEFAULT_QUALITY.avif}); không dùng với png
  --no-recursive      không duyệt thư mục con
  --overwrite         ghi đè file đích đã có
  --jobs <1-4>        số ảnh chạy song song (mặc định: 4)
  --log <mức>         quiet | normal | verbose (mặc định: normal)
  -h, --help          hiện hướng dẫn này

Mã thoát: 0 thành công, 1 có ảnh thất bại, 2 sai tham số.`;

class UsageError extends Error {}

function integer(name, value, min, max) {
  const number = Number(value);
  if (!/^\d+$/.test(value) || number < min || number > max) {
    throw new UsageError(`--${name} phải là số nguyên từ ${min} đến ${max}`);
  }
  return number;
}

function choice(name, value, allowed) {
  if (!allowed.includes(value)) {
    throw new UsageError(`--${name} phải là một trong: ${allowed.join(', ')}`);
  }
  return value;
}

async function readOptions() {
  let parsed;
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: {
        to: { type: 'string' },
        out: { type: 'string' },
        quality: { type: 'string' },
        'no-recursive': { type: 'boolean', default: false },
        overwrite: { type: 'boolean', default: false },
        jobs: { type: 'string', default: '4' },
        log: { type: 'string', default: 'normal' },
        help: { type: 'boolean', short: 'h', default: false },
      },
    });
  } catch (error) {
    throw new UsageError(error.message);
  }
  const { values, positionals } = parsed;
  if (values.help) return null;

  if (positionals.length !== 1) throw new UsageError('cần đúng một thư mục đầu vào');
  if (values.to === undefined) throw new UsageError('thiếu --to');
  const to = choice('to', values.to.toLowerCase(), Object.keys(SOURCES));
  if (to === 'png' && values.quality !== undefined) {
    throw new UsageError('--quality không dùng với png vì png không mất dữ liệu');
  }
  if (values.out === '') throw new UsageError('--out không được để trống');

  const root = path.resolve(positionals[0]);
  const info = await stat(root).catch(() => null);
  if (!info?.isDirectory()) throw new UsageError(`không tìm thấy thư mục: ${root}`);

  return {
    root,
    to,
    outDir: values.out === undefined ? root : path.resolve(values.out),
    quality: values.quality === undefined ? undefined : integer('quality', values.quality, 1, 100),
    jobs: integer('jobs', values.jobs, 1, 4),
    level: choice('log', values.log, LOG_LEVELS),
    recursive: !values['no-recursive'],
    overwrite: values.overwrite,
  };
}

async function main() {
  const options = await readOptions();
  if (options === null) {
    console.log(HELP);
    return;
  }
  const reporter = new Reporter({ level: options.level, root: options.root });
  const { tasks, skipped } = await scan({ ...options, onWarn: (message) => reporter.warn(message) });
  reporter.start(tasks, skipped);
  await convertAll(tasks, options, reporter);
  reporter.finish();
  if (reporter.failedCount > 0) process.exitCode = 1;
}

main().catch((error) => {
  if (error instanceof UsageError) {
    console.error(`Lỗi: ${error.message}\nXem hướng dẫn: imgconv --help`);
    process.exitCode = 2;
  } else {
    console.error(`Lỗi: ${error.message}`);
    process.exitCode = 1;
  }
});
