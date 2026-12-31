import path from 'node:path';

export const LOG_LEVELS = ['quiet', 'normal', 'verbose'];

const BAR_WIDTH = 20;

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

function formatChange(before, after) {
  const percent = (1 - after / before) * 100;
  return `${percent >= 0 ? 'giảm' : 'tăng'} ${Math.abs(percent).toFixed(1)}%`;
}

/** Hiển thị tiến độ. Lỗi và cảnh báo ra stderr, phần còn lại ra stdout. */
export class Reporter {
  constructor({ level, root, stdout = process.stdout, stderr = process.stderr }) {
    this.level = level;
    this.root = root;
    this.stdout = stdout;
    this.stderr = stderr;
    this.total = 0;
    this.skippedCount = 0;
    this.completedCount = 0;
    this.failedCount = 0;
    this.inputBytes = 0;
    this.outputBytes = 0;
  }

  start(tasks, skipped) {
    this.total = tasks.length;
    this.skippedCount = skipped.length;
    if (this.level === 'verbose') {
      for (const { source, target } of skipped) {
        this.#print(`BỎ QUA ${this.#name(source)}: đã có ${this.#name(target)}`);
      }
    }
    if (this.level !== 'quiet') {
      this.#print(`Tìm thấy ${this.total} ảnh cần chuyển, bỏ qua ${this.skippedCount} ảnh đã có file đích.`);
    }
    if (this.stdout.isTTY) this.#drawProgress();
  }

  completed({ source, target }, { inputBytes, outputBytes, ms, warning }) {
    this.completedCount++;
    this.inputBytes += inputBytes;
    this.outputBytes += outputBytes;
    if (warning) this.warn(`${this.#name(source)}: ${warning}`);
    if (this.level === 'verbose') {
      this.#print(
        `OK ${this.#name(source)} -> ${this.#name(target)} | ` +
          `${formatBytes(inputBytes)} -> ${formatBytes(outputBytes)} ` +
          `(${formatChange(inputBytes, outputBytes)}) | ${(ms / 1000).toFixed(2)}s`,
      );
    }
    this.#drawProgress();
  }

  failed({ source }, error) {
    this.failedCount++;
    this.#print(`LỖI ${this.#name(source)}: ${error.message.trim().replace(/\s*\n\s*/g, ' | ')}`, this.stderr);
    this.#drawProgress();
  }

  warn(message) {
    this.#print(`CẢNH BÁO ${message}`, this.stderr);
  }

  finish() {
    const counts =
      `Tổng kết: ${this.completedCount} hoàn thành, ` +
      `${this.failedCount} thất bại, ${this.skippedCount} bỏ qua`;
    const sizes =
      this.completedCount > 0
        ? ` | ${formatBytes(this.inputBytes)} -> ${formatBytes(this.outputBytes)} ` +
          `(${formatChange(this.inputBytes, this.outputBytes)})`
        : '';
    if (this.stdout.isTTY && this.level !== 'quiet' && this.total > 0) this.stdout.write('\n');
    this.stdout.write(`${counts}${sizes}\n`);
  }

  #name(file) {
    const relative = path.relative(this.root, file);
    return relative.startsWith('..') || path.isAbsolute(relative) ? file : relative;
  }

  #print(line, stream = this.stdout) {
    // Xóa thanh tiến độ đang nằm trên dòng hiện tại trước khi in.
    if (this.stdout.isTTY && this.level !== 'quiet') this.stdout.write('\r\x1b[K');
    stream.write(`${line}\n`);
  }

  #drawProgress() {
    if (this.level === 'quiet' || this.total === 0) return;
    const done = this.completedCount + this.failedCount;
    const filled = Math.floor((done / this.total) * BAR_WIDTH);
    const line =
      `[${'#'.repeat(filled)}${'-'.repeat(BAR_WIDTH - filled)}] ` +
      `${Math.floor((done / this.total) * 100)}% | ${done}/${this.total} | ` +
      `hoàn thành ${this.completedCount} | thất bại ${this.failedCount}`;
    if (this.stdout.isTTY) {
      // Cắt theo bề rộng terminal: dòng bị xuống hàng thì \r không xóa hết được.
      this.stdout.write(`\r\x1b[K${line.slice(0, (this.stdout.columns || 80) - 1)}`);
    } else {
      this.stdout.write(`${line}\n`);
    }
  }
}
