import { readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

/** Đuôi file nguồn được chấp nhận cho từng định dạng đích. */
export const SOURCES = {
  webp: ['.png', '.jpg', '.jpeg'],
  avif: ['.png', '.jpg', '.jpeg'],
  png: ['.webp', '.avif'],
};

async function walk(root, extensions, recursive, onWarn) {
  const found = [];
  const pending = [root];
  while (pending.length > 0) {
    const dir = pending.pop();
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (error) {
      if (dir === root) throw error;
      onWarn(`không đọc được thư mục ${dir}: ${error.message}`);
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (recursive) pending.push(full);
      } else if (entry.isFile() && extensions.includes(path.extname(entry.name).toLowerCase())) {
        found.push(full);
      }
    }
  }
  return found.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/**
 * Gán file đích cho từng nguồn. Các nguồn tranh cùng một đích (a.png, a.jpg)
 * đều giữ đuôi gốc: a.png.webp, a.jpg.webp. Lặp lại vì tên mới có thể trùng
 * tiếp với file khác (a.jpg.png cũng ra a.jpg.webp).
 */
export function assignTargets(sources, root, outDir, to) {
  const items = sources.map((source) => ({ source, keepExtension: false }));
  const targetOf = ({ source, keepExtension }) => {
    const relative = path.relative(root, source);
    const base = keepExtension ? relative : relative.slice(0, -path.extname(relative).length);
    return path.join(outDir, `${base}.${to}`);
  };

  for (let changed = true; changed; ) {
    changed = false;
    const groups = new Map();
    for (const item of items) {
      // So sánh không phân biệt hoa thường vì Windows và macOS coi là một file.
      const key = targetOf(item).toLowerCase();
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      for (const item of group) {
        if (!item.keepExtension) {
          item.keepExtension = true;
          changed = true;
        }
      }
    }
  }
  return items.map((item) => ({ source: item.source, target: targetOf(item) }));
}

/** Trả về { tasks, skipped }: ảnh cần chuyển và ảnh bỏ qua vì đích đã có. */
export async function scan({ root, outDir, to, recursive, overwrite, onWarn }) {
  const sources = await walk(root, SOURCES[to], recursive, onWarn);
  const tasks = [];
  const skipped = [];
  for (const item of assignTargets(sources, root, outDir, to)) {
    (!overwrite && existsSync(item.target) ? skipped : tasks).push(item);
  }
  return { tasks, skipped };
}
