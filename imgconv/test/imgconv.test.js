import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { Reporter } from '../src/reporter.js';
import { assignTargets } from '../src/scan.js';

const CLI = fileURLToPath(new URL('../bin/imgconv.js', import.meta.url));
let dir;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'imgconv-'));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const at = (...parts) => path.join(dir, ...parts);
const run = (...args) => spawnSync(process.execPath, [CLI, dir, ...args], { encoding: 'utf8' });
const metadata = async (file) => sharp(await readFile(file)).metadata();

async function makeImage(name, format, { alpha = format !== 'jpeg' } = {}) {
  await mkdir(path.dirname(at(name)), { recursive: true });
  const background = alpha ? { r: 200, g: 40, b: 40, alpha: 0.5 } : { r: 200, g: 40, b: 40 };
  const image = sharp({ create: { width: 32, height: 20, channels: alpha ? 4 : 3, background } });
  await writeFile(at(name), await image.toFormat(format).toBuffer());
}

for (const [extension, inputFormat, to] of [
  ['png', 'png', 'webp'],
  ['png', 'png', 'avif'],
  ['jpg', 'jpeg', 'webp'],
  ['jpg', 'jpeg', 'avif'],
  ['webp', 'webp', 'png'],
  ['avif', 'avif', 'png'],
]) {
  test(`${extension} sang ${to}`, async () => {
    await makeImage(`a.${extension}`, inputFormat);
    const original = await readFile(at(`a.${extension}`));
    const result = run('--to', to);
    assert.equal(result.status, 0, result.stderr);

    const info = await metadata(at(`a.${to}`));
    assert.equal(info.format, to === 'avif' ? 'heif' : to);
    if (to === 'avif') assert.equal(info.compression, 'av1');
    assert.deepEqual([info.width, info.height], [32, 20]);
    assert.equal(info.hasAlpha, inputFormat !== 'jpeg');
    assert.deepEqual(await readFile(at(`a.${extension}`)), original);
  });
}

test('chỉ chọn ứng viên phù hợp, không phân biệt hoa thường', async () => {
  await makeImage('a.PNG', 'png');
  await makeImage('b.JPEG', 'jpeg');
  await makeImage('c.webp', 'webp');
  await writeFile(at('note.txt'), 'x');
  const result = run('--to', 'avif');
  assert.match(result.stdout, /Tổng kết: 2 hoàn thành, 0 thất bại, 0 bỏ qua/);
  assert.ok(existsSync(at('a.avif')) && existsSync(at('b.avif')) && !existsSync(at('c.avif')));
});

test('ảnh hỏng được tính thất bại, các ảnh khác vẫn xong', async () => {
  await makeImage('a.png', 'png');
  await makeImage('c.png', 'png');
  await writeFile(at('b.png'), 'không phải ảnh');
  const result = run('--to', 'webp');
  assert.equal(result.status, 1);
  assert.match(result.stdout, /100% \| 3\/3 \| hoàn thành 2 \| thất bại 1/);
  assert.match(result.stdout, /Tổng kết: 2 hoàn thành, 1 thất bại, 0 bỏ qua/);
  assert.match(result.stderr, /LỖI b\.png/);
  assert.deepEqual((await readdir(dir)).sort(), ['a.png', 'a.webp', 'b.png', 'c.png', 'c.webp']);
});

test('bỏ qua file đích đã có, --overwrite thì ghi đè', async () => {
  await makeImage('a.png', 'png');
  await makeImage('b.png', 'png');
  await writeFile(at('a.webp'), 'cũ');
  const first = run('--to', 'webp');
  assert.match(first.stdout, /100% \| 1\/1/);
  assert.match(first.stdout, /1 hoàn thành, 0 thất bại, 1 bỏ qua/);
  assert.equal(await readFile(at('a.webp'), 'utf8'), 'cũ');

  assert.match(run('--to', 'webp', '--overwrite').stdout, /2 hoàn thành, 0 thất bại, 0 bỏ qua/);
  assert.equal((await metadata(at('a.webp'))).format, 'webp');
});

test('trùng tên đích thì giữ đuôi gốc', async () => {
  await makeImage('a.png', 'png');
  await makeImage('a.jpg', 'jpeg');
  assert.equal(run('--to', 'webp').status, 0);
  assert.ok(existsSync(at('a.png.webp')) && existsSync(at('a.jpg.webp')) && !existsSync(at('a.webp')));
});

test('tên đích luôn duy nhất khi trùng dây chuyền', () => {
  const root = path.resolve('r');
  const sources = ['a.jpg', 'a.png', 'a.jpg.png'].map((name) => path.join(root, name));
  const targets = assignTargets(sources, root, root, 'webp').map(({ target }) => path.basename(target));
  assert.deepEqual(targets, ['a.jpg.webp', 'a.png.webp', 'a.jpg.png.webp']);
});

test('--out giữ cấu trúc thư mục con, --no-recursive bỏ thư mục con', async () => {
  await makeImage('in/a.png', 'png');
  await makeImage('in/sub/b.png', 'png');
  const runIn = (...args) =>
    spawnSync(process.execPath, [CLI, at('in'), '--to', 'webp', ...args], { encoding: 'utf8' });
  runIn('--out', at('out'));
  assert.ok(existsSync(at('out/a.webp')) && existsSync(at('out/sub/b.webp')));
  runIn('--out', at('flat'), '--no-recursive');
  assert.deepEqual(await readdir(at('flat')), ['a.webp']);
});

test('xoay ảnh theo EXIF', async () => {
  const image = sharp({ create: { width: 32, height: 20, channels: 3, background: 'red' } });
  await writeFile(at('a.jpg'), await image.jpeg().withMetadata({ orientation: 6 }).toBuffer());
  run('--to', 'webp');
  const { width, height } = await metadata(at('a.webp'));
  assert.deepEqual([width, height], [20, 32]);
});

test('webp động sang png lấy khung đầu và cảnh báo', async () => {
  const frame = (background) =>
    sharp({ create: { width: 16, height: 16, channels: 3, background } }).png().toBuffer();
  const frames = await Promise.all([frame('red'), frame('blue')]);
  await writeFile(at('a.webp'), await sharp(frames, { join: { animated: true } }).webp().toBuffer());
  const result = run('--to', 'png');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /CẢNH BÁO a\.webp: ảnh động có 2 khung/);
  assert.equal((await metadata(at('a.png'))).height, 16);
});

test('--quality ảnh hưởng dung lượng', async () => {
  const noise = { type: 'gaussian', mean: 128, sigma: 40 };
  const image = sharp({ create: { width: 128, height: 128, channels: 3, background: 'gray', noise } });
  await writeFile(at('a.png'), await image.png().toBuffer());
  run('--to', 'webp', '--quality', '10', '--out', at('low'));
  run('--to', 'webp', '--quality', '95', '--out', at('high'));
  const [low, high] = await Promise.all([readFile(at('low/a.webp')), readFile(at('high/a.webp'))]);
  assert.ok(low.length < high.length);
});

test('ba mức log', async () => {
  await makeImage('a.png', 'png');
  await makeImage('b.png', 'png');
  await writeFile(at('b.webp'), 'cũ');
  const output = (level) => run('--to', 'webp', '--log', level, '--out', at(level)).stdout;

  assert.match(output('quiet'), /^Tổng kết: .*\n$/);
  const normal = output('normal');
  assert.match(normal, /50% \| 1\/2/);
  assert.doesNotMatch(normal, /OK |\r/);
  assert.match(output('verbose'), /OK a\.png -> .*a\.webp \| .* -> .* \((giảm|tăng) .*%\) \| .*s/);
  assert.match(run('--to', 'webp', '--log', 'verbose').stdout, /BỎ QUA b\.png: đã có b\.webp/);
});

test('trên terminal thanh tiến độ vẽ lại một dòng và không tràn bề rộng', () => {
  let text = '';
  const stdout = { isTTY: true, columns: 40, write: (chunk) => (text += chunk) };
  const reporter = new Reporter({ level: 'normal', root: dir, stdout, stderr: stdout });
  const task = { source: at('a.png'), target: at('a.webp') };
  reporter.start([task, task], []);
  reporter.completed(task, { inputBytes: 100, outputBytes: 50, ms: 1 });
  reporter.failed(task, new Error('hỏng'));
  reporter.finish();
  const bars = text.split(/\r\x1b\[K|\n/).filter((line) => line.startsWith('['));
  assert.deepEqual(bars.map((bar) => bar.match(/\d+%/)[0]), ['0%', '50%', '100%']);
  assert.ok(bars.every((bar) => bar.length < 40));
  assert.match(text, /\r\x1b\[KLỖI a\.png: hỏng\n/);
});

test('không có ứng viên thì mã thoát 0', () => {
  const result = run('--to', 'webp');
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Tổng kết: 0 hoàn thành, 0 thất bại, 0 bỏ qua/);
});

test('tham số sai thì mã thoát 2', () => {
  for (const args of [
    [],
    ['--to', 'gif'],
    ['--to', 'webp', '--quality', '0'],
    ['--to', 'webp', '--quality', '1.5'],
    ['--to', 'png', '--quality', '80'],
    ['--to', 'webp', '--jobs', '5'],
    ['--to', 'webp', '--log', 'debug'],
    ['--to', 'webp', '--unknown'],
    ['--to', 'webp', 'thu-muc-thua'],
  ]) {
    assert.equal(run(...args).status, 2, args.join(' '));
  }
  const missing = spawnSync(process.execPath, [CLI, at('khong-co'), '--to', 'webp']);
  assert.equal(missing.status, 2);
});
