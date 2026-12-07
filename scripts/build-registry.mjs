#!/usr/bin/env node
// Builds the Yoho Music plugin registry from this repository:
//
//   dist/<id>-v<version>.zip   one archive per plugin, plugin.json at its root
//   index.json                 what the app reads, with a download URL of each
//
// Node 18 or newer, no npm dependencies. It packs with the system `zip` and
// hashes with Node's crypto, so a checkout and Node are all a build needs:
//
//   node scripts/build-registry.mjs
//
// Options:
//   --release-tag <tag>  Release the download URLs point at (default: plugins-v1,
//                        or $RELEASE_TAG)
//   --repo <owner/repo>  Repository of those URLs (default: Yohoia/yoho-music-plugin)
//   --dist <dir>         Where the archives go (default: dist)
//   --allow-unlisted     Build a plugin missing from PLUGINS below, with a
//                        description from its manifest instead of failing
//
// Packs are reproducible: entry order is sorted and every timestamp is the one
// in $SOURCE_DATE_EPOCH, so the same tree gives the same bytes and the same
// sha256. Set $SOURCE_DATE_EPOCH in CI to keep updatedAt stable too.

import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(SCRIPT_DIR, '..')

const SCHEMA_VERSION = 1
const DEFAULT_RELEASE_TAG = 'plugins-v1'
const DEFAULT_REPO = 'Yohoia/yoho-music-plugin'
const DEFAULT_DIST = 'dist'

// The plugins in the order the app and the README show them: the ones people
// reach for most first. `description` and `category` are the registry's own,
// since a plugin.json has no room for either; `license` is SPDX where the
// folder carries a LICENSE, and "Proprietary" where it carries none.
const PLUGINS = [
  { id: 'yoho-netease', category: 'domestic', license: 'AGPL-3.0-only', description: '网易云音乐音源连接器' },
  { id: 'yoho-qqmusic', category: 'domestic', license: 'AGPL-3.0-only', description: 'QQ 音乐音源连接器' },
  { id: 'yoho-bilibili', category: 'domestic', license: 'MIT', description: '哔哩哔哩音频与播客连接器' },
  { id: 'yoho-kugou', category: 'domestic', license: 'MIT', description: '酷狗音乐音源连接器' },
  { id: 'yoho-bodian', category: 'domestic', license: 'MIT', description: '波点音乐音源连接器' },
  { id: 'yoho-kuwo', category: 'domestic', license: 'Proprietary', description: '酷我音乐音源连接器' },
  { id: 'yoho-migu', category: 'domestic', license: 'Proprietary', description: '咪咕音乐音源连接器' },
  { id: 'yoho-qianqian', category: 'domestic', license: 'Proprietary', description: '千千音乐音源连接器' },
  { id: 'yoho-youtube-music', category: 'global', license: 'Proprietary', description: 'YouTube Music 音源连接器' },
  { id: 'yoho-spotify', category: 'global', license: 'AGPL-3.0-only', description: 'Spotify 音源连接器（借 YouTube 音源播放）' },
  { id: 'yoho-xiaoyuzhou', category: 'podcast', license: 'MIT', description: '小宇宙播客连接器' },
  { id: 'yoho-ximalaya', category: 'podcast', license: 'AGPL-3.0-only', description: '喜马拉雅音频与播客连接器' },
  { id: 'yoho-qingting', category: 'podcast', license: 'Proprietary', description: '蜻蜓 FM 广播与播客连接器' },
  { id: 'yoho-missevan', category: 'podcast', license: 'Proprietary', description: '猫耳 FM 音频与声剧连接器' },
  { id: 'yoho-tingbook', category: 'podcast', license: 'MIT', description: '天方听书有声书连接器' },
  { id: 'yoho-lrts', category: 'podcast', license: 'Proprietary', description: '懒人听书有声书连接器' },
  { id: 'yoho-overcast', category: 'podcast', license: 'MIT', description: 'Overcast 播客连接器' },
  { id: 'yoho-pocketcasts', category: 'podcast', license: 'MIT', description: 'Pocket Casts 播客连接器' },
  { id: 'yoho-radio', category: 'podcast', license: 'Proprietary', description: 'RoamDial 网络电台连接器' },
]

const CATEGORIES = new Set(['domestic', 'global', 'podcast'])

// What never belongs in a plugin archive: version control, editor and Finder
// leftovers, and anything installed. A nested zip is a build artifact of the
// plugin's own and only makes the archive bigger.
const SKIP_DIRS = new Set(['.git', '.github', '.yoho-cache', '__MACOSX', 'node_modules'])
const SKIP_FILES = new Set(['.DS_Store', 'Thumbs.db'])
const SKIP_EXTENSIONS = new Set(['.zip'])

// EPOCH is the time inside every archive entry: 1980-01-01Z unless
// $SOURCE_DATE_EPOCH says otherwise, which is what makes a pack reproducible.
// updatedAt is that time too when it's set, and else when the build ran.
const EPOCH = Number(process.env.SOURCE_DATE_EPOCH || 0) || 315532800 // 1980-01-01Z
const UPDATED_AT = process.env.SOURCE_DATE_EPOCH ? new Date(EPOCH * 1000) : new Date()

const USAGE = `Builds dist/<id>-v<version>.zip and index.json for the Yoho Music plugin registry.

  node scripts/build-registry.mjs [options]

  --release-tag <tag>  Release the download URLs point at (default: ${DEFAULT_RELEASE_TAG})
  --repo <owner/repo>  Repository of those URLs (default: ${DEFAULT_REPO})
  --dist <dir>         Where the archives go (default: ${DEFAULT_DIST})
  --allow-unlisted     Build a plugin missing from PLUGINS, with fallback
                       metadata, instead of failing
  --verify             Only check that index.json matches dist/: every ZIP
                       present, each sha256 and size as listed, nothing extra
  --notes <file>       Also write release notes for the built registry there
  -h, --help           This text

Environment: RELEASE_TAG, RELEASE_REPO, SOURCE_DATE_EPOCH (reproducible packs).`

function parseArgs(argv) {
  const opts = {
    releaseTag: process.env.RELEASE_TAG || DEFAULT_RELEASE_TAG,
    repo: process.env.RELEASE_REPO || DEFAULT_REPO,
    dist: DEFAULT_DIST,
    allowUnlisted: false,
    verify: false,
    notes: '',
  }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const value = () => {
      const v = argv[++i]
      if (v === undefined || v.startsWith('--')) fail(`${arg} needs a value`)
      return v
    }
    switch (arg) {
      case '--release-tag':
        opts.releaseTag = value()
        break
      case '--repo':
        opts.repo = value()
        break
      case '--dist':
        opts.dist = value()
        break
      case '--allow-unlisted':
        opts.allowUnlisted = true
        break
      case '--verify':
        opts.verify = true
        break
      case '--notes':
        opts.notes = value()
        break
      case '-h':
      case '--help':
        console.log(USAGE)
        process.exit(0)
        break
      default:
        fail(`unknown option: ${arg}`)
    }
  }
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(opts.repo)) fail(`--repo isn't owner/repo: ${opts.repo}`)
  if (!/^[A-Za-z0-9._-]+$/.test(opts.releaseTag)) fail(`--release-tag isn't a tag: ${opts.releaseTag}`)
  return opts
}

function fail(message) {
  console.error(`build-registry: ${message}`)
  process.exit(1)
}

function info(message) {
  console.log(message)
}

function sizeLabel(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

function sha256(file) {
  const hash = createHash('sha256')
  const fd = fs.openSync(file, 'r')
  try {
    const buffer = Buffer.allocUnsafe(1024 * 1024)
    for (;;) {
      const read = fs.readSync(fd, buffer, 0, buffer.length, null)
      if (read <= 0) break
      hash.update(buffer.subarray(0, read))
    }
  } finally {
    fs.closeSync(fd)
  }
  return hash.digest('hex')
}

// copyPlugin copies one plugin folder into stage, skipping what a plugin archive
// never needs. It returns what it left out, to say so.
function copyPlugin(from, stage) {
  const skipped = []
  const walk = (srcDir, destDir) => {
    for (const name of fs.readdirSync(srcDir).sort()) {
      const src = path.join(srcDir, name)
      const dest = path.join(destDir, name)
      const stat = fs.lstatSync(src)
      const rel = path.relative(from, src)
      if (stat.isDirectory()) {
        if (SKIP_DIRS.has(name)) {
          skipped.push(`${rel}/`)
          continue
        }
        fs.mkdirSync(dest, { recursive: true })
        walk(src, dest)
      } else if (stat.isSymbolicLink()) {
        fs.symlinkSync(fs.readlinkSync(src), dest)
      } else if (stat.isFile()) {
        if (SKIP_FILES.has(name) || SKIP_EXTENSIONS.has(path.extname(name).toLowerCase())) {
          skipped.push(rel)
          continue
        }
        fs.copyFileSync(src, dest)
      }
    }
  }
  fs.mkdirSync(stage, { recursive: true })
  walk(from, stage)
  return skipped
}

// stamp gives every file and folder the same time, so zip's entries do too and
// packing the same tree twice gives the same sha256.
function stamp(dir, time) {
  const when = new Date(time * 1000)
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name)
    const stat = fs.lstatSync(p)
    if (stat.isDirectory()) stamp(p, time)
    if (stat.isSymbolicLink()) continue
    fs.utimesSync(p, when, when)
  }
  fs.utimesSync(dir, when, when)
}

// entryNames lists what the archive holds, from zip itself rather than unzip,
// so a build needs one tool. zip -sf prints two spaces before each entry.
// listFiles is every file in dir, relative and sorted, which is the order zip
// packs them in: a folder's own order differs between file systems, and sorting
// is what keeps two builds of one tree byte for byte the same.
function listFiles(dir, base = dir, out = []) {
  for (const name of fs.readdirSync(dir).sort()) {
    const p = path.join(dir, name)
    const stat = fs.lstatSync(p)
    if (stat.isDirectory()) listFiles(p, base, out)
    else if (stat.isFile()) out.push(path.relative(base, p).split(path.sep).join('/'))
  }
  return out.sort()
}

function entryNames(zipFile) {
  const out = execFileSync('zip', ['-sf', zipFile], { encoding: 'utf8' })
  return out
    .split('\n')
    .filter((line) => line.startsWith('  ') && !line.startsWith('  Total '))
    .map((line) => line.slice(2).replace(/\/$/, ''))
}

function readManifest(dir) {
  const file = path.join(dir, 'plugin.json')
  if (!fs.existsSync(file)) return null
  let manifest
  try {
    manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (err) {
    fail(`${path.basename(dir)}/plugin.json isn't valid JSON: ${err.message}`)
  }
  if (typeof manifest.id !== 'string' || !manifest.id) fail(`${path.basename(dir)}/plugin.json needs an id`)
  if (manifest.id !== path.basename(dir)) {
    fail(`${path.basename(dir)}: id ${JSON.stringify(manifest.id)} isn't the folder's name`)
  }
  if (typeof manifest.version !== 'string' || !/^\d+\.\d+\.\d+/.test(manifest.version)) {
    fail(`${manifest.id}: version isn't a version such as 1.0.0`)
  }
  if (manifest.main !== undefined && !fs.existsSync(path.join(dir, manifest.main))) {
    fail(`${manifest.id}: main ${JSON.stringify(manifest.main)} isn't in the folder`)
  }
  return manifest
}

// verify checks a built tree the way a client would: every entry in index.json
// has its archive, its hashes and size, a URL on the index's own release, and
// plugin.json at the archive's root, and nothing stale sits in dist/.
function verify(opts) {
  const distDir = path.resolve(ROOT, opts.dist)
  const indexPath = path.join(ROOT, 'index.json')
  if (!fs.existsSync(indexPath)) fail('index.json is missing: run this script without --verify first')
  if (!fs.existsSync(distDir)) fail(`${path.relative(ROOT, distDir)}/ is missing: run this script without --verify first`)
  const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'))
  if (index.schemaVersion !== SCHEMA_VERSION) fail(`index.json has schemaVersion ${index.schemaVersion}, want ${SCHEMA_VERSION}`)
  if (!Array.isArray(index.plugins) || index.plugins.length === 0) fail('index.json lists no plugins')

  const wanted = new Set()
  for (const p of index.plugins) {
    for (const key of ['id', 'name', 'version', 'description', 'category', 'minAppVersion', 'license', 'downloadUrl', 'sha256', 'size', 'permissions', 'navigationCount']) {
      if (!(key in p)) fail(`${p.id || 'an entry'}: index.json has no ${key}`)
    }
    if (!CATEGORIES.has(p.category)) fail(`${p.id}: category ${p.category} isn't domestic, global or podcast`)
    if (!/[\u4e00-\u9fff]/.test(p.description)) fail(`${p.id}: description isn't Chinese`)
    const file = `${p.id}-v${p.version}.zip`
    wanted.add(file)
    const archive = path.join(distDir, file)
    if (!fs.existsSync(archive)) fail(`${p.id}: ${file} is missing from ${path.relative(ROOT, distDir)}/`)
    const size = fs.statSync(archive).size
    if (size !== p.size) fail(`${p.id}: ${file} is ${size} bytes, index.json says ${p.size}`)
    const hash = sha256(archive)
    if (hash !== p.sha256) fail(`${p.id}: ${file} sha256 ${hash} isn't index.json's ${p.sha256}`)
    if (!p.downloadUrl.endsWith(`/${index.releaseTag}/${file}`)) fail(`${p.id}: downloadUrl isn't ${index.releaseTag}/${file}`)
    const names = entryNames(archive)
    if (!names.includes('plugin.json')) fail(`${p.id}: ${file} has no plugin.json at its root`)
    const manifest = readManifest(path.join(ROOT, p.id))
    if (manifest && !names.includes((manifest.main || 'index.js'))) {
      fail(`${p.id}: ${file} has no ${manifest.main || 'index.js'} at its root`)
    }
  }
  const extra = fs.readdirSync(distDir).filter((n) => n.endsWith('.zip') && !wanted.has(n))
  if (extra.length > 0) fail(`${path.relative(ROOT, distDir)}/ has archives index.json doesn't list: ${extra.join(', ')}`)
  info(`index.json and ${index.plugins.length} archives agree (release ${index.releaseTag})`)
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.verify) {
    verify(opts)
    return
  }
  const distDir = path.resolve(ROOT, opts.dist)
  const listed = new Map(PLUGINS.map((p, i) => [p.id, { ...p, order: i }]))

  for (const p of PLUGINS) {
    if (!CATEGORIES.has(p.category)) fail(`${p.id}: category ${p.category} isn't domestic, global or podcast`)
    if (!p.description || !/[\u4e00-\u9fff]/.test(p.description)) {
      fail(`${p.id}: needs a Chinese description`)
    }
  }
  if (new Set(PLUGINS.map((p) => p.id)).size !== PLUGINS.length) fail('PLUGINS lists an id twice')

  let zipAvailable = true
  try {
    execFileSync('zip', ['-v'], { stdio: 'ignore' })
  } catch {
    zipAvailable = false
  }
  if (!zipAvailable) fail('needs the system zip command (it is part of macOS and most Linux images)')

  const dirs = fs
    .readdirSync(ROOT, { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name.startsWith('yoho-'))
    .map((e) => e.name)
    .sort()

  if (dirs.length === 0) fail(`no yoho-* plugin folders in ${ROOT}`)
  info(`Building ${dirs.length} plugins from ${ROOT}`)

  const found = dirs.map((name) => ({ dir: path.join(ROOT, name), manifest: readManifest(path.join(ROOT, name)) }))
    .filter((p) => p.manifest !== null)

  const unlisted = found.filter((p) => !listed.has(p.manifest.id)).map((p) => p.manifest.id)
  if (unlisted.length > 0 && !opts.allowUnlisted) {
    fail(`PLUGINS in scripts/build-registry.mjs needs ${unlisted.join(', ')} (description, category, license), or pass --allow-unlisted`)
  }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yoho-registry-'))
  try {
    fs.rmSync(distDir, { recursive: true, force: true })
    fs.mkdirSync(distDir, { recursive: true })

    const entries = []
    for (const { dir, manifest } of found) {
      const meta = listed.get(manifest.id) || {
        id: manifest.id,
        category: 'domestic',
        license: 'Proprietary',
        description: manifest.name || manifest.id,
        order: PLUGINS.length,
      }
      const id = manifest.id
      const file = `${id}-v${manifest.version}.zip`
      const stage = path.join(tmp, id)
      const skipped = copyPlugin(dir, stage)
      stamp(stage, EPOCH)

      const out = path.join(distDir, file)
      const files = listFiles(stage)
      execFileSync('zip', ['-9', '-q', '-X', out, '-@'], { cwd: stage, input: `${files.join('\n')}\n` })

      const names = entryNames(out)
      const needed = ['plugin.json', manifest.main || 'index.js']
      for (const entry of needed) {
        if (!names.includes(entry)) fail(`${id}: archive has no ${entry} at its root`)
      }
      if (names.some((n) => n.startsWith('.git/') || n.includes('node_modules/') || n.endsWith('.DS_Store'))) {
        fail(`${id}: archive still holds .git, node_modules or .DS_Store`)
      }

      const size = fs.statSync(out).size
      entries.push({
        meta,
        id,
        name: typeof manifest.name === 'string' && manifest.name ? manifest.name : id,
        version: manifest.version,
        description: meta.description,
        category: meta.category,
        minAppVersion: manifest.minAppVersion || '',
        license: meta.license,
        downloadUrl: `https://github.com/${opts.repo}/releases/download/${opts.releaseTag}/${file}`,
        sha256: sha256(out),
        size,
        permissions: manifest.permissions || {},
        navigationCount: Array.isArray(manifest.navigation) ? manifest.navigation.length : 0,
        file,
        skipped,
      })
    }

    entries.sort((a, b) => a.meta.order - b.meta.order)

    const index = {
      schemaVersion: SCHEMA_VERSION,
      releaseTag: opts.releaseTag,
      updatedAt: UPDATED_AT.toISOString(),
      plugins: entries.map(({ meta, file, skipped, ...plugin }) => plugin),
    }
    // updatedAt says when the plugins last changed, not when this last ran, so
    // that rebuilding an unchanged tree leaves index.json unchanged and CI has
    // nothing to commit. $SOURCE_DATE_EPOCH overrides it.
    const indexPath = path.join(ROOT, 'index.json')
    if (!process.env.SOURCE_DATE_EPOCH && fs.existsSync(indexPath)) {
      try {
        const prior = JSON.parse(fs.readFileSync(indexPath, 'utf8'))
        const same = prior.schemaVersion === SCHEMA_VERSION
          && prior.releaseTag === opts.releaseTag
          && JSON.stringify(prior.plugins) === JSON.stringify(index.plugins)
        if (same && !Number.isNaN(Date.parse(prior.updatedAt))) index.updatedAt = new Date(prior.updatedAt).toISOString()
      } catch {
        // An unreadable index.json is simply replaced.
      }
    }
    fs.writeFileSync(indexPath, `${JSON.stringify(index, null, 2)}\n`)

    const width = Math.max(...entries.map((e) => e.id.length))
    for (const e of entries) {
      info(
        `  ${e.id.padEnd(width)}  v${e.version.padEnd(9)} ${String(e.category).padEnd(8)} ${sizeLabel(e.size).padStart(8)}  ${e.sha256.slice(0, 12)}…  ${e.description}`,
      )
      if (e.skipped.length > 0) info(`  ${' '.repeat(width)}  left out: ${e.skipped.join(', ')}`)
    }
    const total = entries.reduce((n, e) => n + e.size, 0)
    info(`\nindex.json: ${entries.length} plugins, ${sizeLabel(total)} of archives`)
    info(`  ${path.relative(ROOT, indexPath)}`)
    info(`  download base: https://github.com/${opts.repo}/releases/download/${opts.releaseTag}/`)
    if (unlisted.length > 0) info(`warning: unlisted plugins used fallback metadata: ${unlisted.join(', ')}`)

    if (opts.notes) {
      const rows = index.plugins
        .map((p) => `| ${p.name} | \`${p.id}\` | ${p.version} | ${p.category} | ${p.description} | \`${p.sha256.slice(0, 16)}…\` |`)
        .join('\n')
      const notes = [
        `# Yoho Music Plugins ${opts.releaseTag.replace(/^plugins-/, '')}`,
        '',
        `${index.plugins.length} 个经 Yoho Music 宿主实测可加载的插件，ZIP 与 \`index.json\` 由 \`scripts/build-registry.mjs\` 生成并通过校验。`,
        '',
        '| 插件 | ID | 版本 | 分类 | 说明 | SHA-256 |',
        '| --- | --- | --- | --- | --- | --- |',
        rows,
        '',
        '安装：下载对应 ZIP，在 Yoho Music 的插件页点「+」选择「从 ZIP 安装」。索引见 `index.json`，校验值见上表。',
        '',
      ].join('\n')
      const notesPath = path.resolve(opts.notes)
      fs.mkdirSync(path.dirname(notesPath), { recursive: true })
      fs.writeFileSync(notesPath, notes)
      info(`  release notes: ${notesPath}`)
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

main()
