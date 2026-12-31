import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

export const DEFAULT_QUALITY = { webp: 80, avif: 50 };

/** Chuyển một ảnh. Ném lỗi nếu thất bại; không để lại file đích dở dang. */
export async function convertImage({ source, target }, { to, quality }) {
  const started = performance.now();
  const input = await readFile(source);
  const image = sharp(input);

  let warning;
  if (to === 'png') {
    const { pages = 1 } = await image.metadata();
    if (pages > 1) warning = `ảnh động có ${pages} khung, chỉ lấy khung đầu`;
  }

  const options = to === 'png' ? {} : { quality: quality ?? DEFAULT_QUALITY[to] };
  // autoOrient: metadata EXIF không được giữ lại nên phải xoay sẵn điểm ảnh.
  const output = await image.autoOrient().toFormat(to, options).toBuffer();

  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${process.pid}.tmp`;
  try {
    await writeFile(temporary, output);
    await rename(temporary, target);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }

  return {
    inputBytes: input.length,
    outputBytes: output.length,
    ms: performance.now() - started,
    warning,
  };
}

/** Chạy tối đa `jobs` ảnh cùng lúc. Ảnh lỗi không làm dừng các ảnh còn lại. */
export async function convertAll(tasks, { jobs, ...options }, reporter) {
  sharp.concurrency(Math.max(1, Math.floor(availableParallelism() / jobs)));
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const task = tasks[next++];
      let result;
      try {
        result = await convertImage(task, options);
      } catch (error) {
        reporter.failed(task, error);
        continue;
      }
      reporter.completed(task, result);
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, tasks.length) }, worker));
}
