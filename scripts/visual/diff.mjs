// Visual-regression diff harness for watch-wave.
// Usage: node diff.mjs <baselineDir> <candidateDir> <reportDir>
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';

const [, , baselineDir, candidateDir, reportDir] = process.argv;

if (!baselineDir || !candidateDir || !reportDir) {
  console.error('Usage: node diff.mjs <baselineDir> <candidateDir> <reportDir>');
  process.exit(1);
}

const THRESHOLD = 0.1; // pixelmatch per-pixel threshold
const FAIL_PCT = 0.5; // percent mismatch that flags FAIL

fs.mkdirSync(reportDir, { recursive: true });

function readManifest(dir) {
  const p = path.join(dir, 'manifest.json');
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf-8'));
}

function readPng(filePath) {
  return PNG.sync.read(fs.readFileSync(filePath));
}

function diffImagePair(baselinePath, candidatePath, diffPath) {
  const img1 = readPng(baselinePath);
  const img2 = readPng(candidatePath);

  const width = Math.max(img1.width, img2.width);
  const height = Math.max(img1.height, img2.height);

  const a = new PNG({ width, height });
  const b = new PNG({ width, height });
  PNG.bitblt(img1, a, 0, 0, img1.width, img1.height, 0, 0);
  PNG.bitblt(img2, b, 0, 0, img2.width, img2.height, 0, 0);

  const diff = new PNG({ width, height });
  const mismatchedPixels = pixelmatch(a.data, b.data, diff.data, width, height, {
    threshold: THRESHOLD,
  });

  fs.writeFileSync(diffPath, PNG.sync.write(diff));

  const totalPixels = width * height;
  const mismatchPct = totalPixels ? (mismatchedPixels / totalPixels) * 100 : 0;
  return {
    mismatchedPixels,
    totalPixels,
    mismatchPct,
    dimensionsDiffer: img1.width !== img2.width || img1.height !== img2.height,
    baselineDims: { width: img1.width, height: img1.height },
    candidateDims: { width: img2.width, height: img2.height },
  };
}

function diffManifestEntry(baseEntry, candEntry) {
  const diffs = [];
  if (!baseEntry || !candEntry) {
    diffs.push('page missing from one of the manifests');
    return diffs;
  }
  if (baseEntry.title !== candEntry.title) {
    diffs.push(`title changed: "${baseEntry.title}" -> "${candEntry.title}"`);
  }
  if (baseEntry.imgCount !== candEntry.imgCount) {
    diffs.push(`img count changed: ${baseEntry.imgCount} -> ${candEntry.imgCount}`);
  }
  if (baseEntry.linkCount !== candEntry.linkCount) {
    diffs.push(`link count changed: ${baseEntry.linkCount} -> ${candEntry.linkCount}`);
  }
  const baseHeadings = JSON.stringify(baseEntry.headings || []);
  const candHeadings = JSON.stringify(candEntry.headings || []);
  if (baseHeadings !== candHeadings) {
    diffs.push(`headings changed: ${baseHeadings} -> ${candHeadings}`);
  }
  const baseErrs = (baseEntry.consoleErrors || []).length;
  const candErrs = (candEntry.consoleErrors || []).length;
  if (baseErrs !== candErrs) {
    diffs.push(`console error count changed: ${baseErrs} -> ${candErrs}`);
  }
  if (candEntry.error && !baseEntry.error) {
    diffs.push(`candidate has new capture error: ${candEntry.error}`);
  }
  return diffs;
}

function main() {
  const baseManifest = readManifest(baselineDir);
  const candManifest = readManifest(candidateDir);

  const baselineFiles = fs
    .readdirSync(baselineDir)
    .filter((f) => f.endsWith('.png'));

  const results = [];

  for (const file of baselineFiles) {
    const baselinePath = path.join(baselineDir, file);
    const candidatePath = path.join(candidateDir, file);
    const diffPath = path.join(reportDir, file.replace(/\.png$/, '.diff.png'));

    if (!fs.existsSync(candidatePath)) {
      results.push({
        file,
        status: 'FAIL',
        reason: 'missing in candidate',
      });
      continue;
    }

    try {
      const stat = diffImagePair(baselinePath, candidatePath, diffPath);
      results.push({
        file,
        status: stat.mismatchPct > FAIL_PCT ? 'FAIL' : 'PASS',
        mismatchPct: Number(stat.mismatchPct.toFixed(4)),
        mismatchedPixels: stat.mismatchedPixels,
        totalPixels: stat.totalPixels,
        dimensionsDiffer: stat.dimensionsDiffer,
        baselineDims: stat.baselineDims,
        candidateDims: stat.candidateDims,
        diffImage: path.basename(diffPath),
      });
    } catch (e) {
      results.push({
        file,
        status: 'FAIL',
        reason: `diff error: ${e.message}`,
      });
    }
  }

  // Candidate-only files (present in candidate but not baseline)
  const candidateFiles = fs.existsSync(candidateDir)
    ? fs.readdirSync(candidateDir).filter((f) => f.endsWith('.png'))
    : [];
  const extraInCandidate = candidateFiles.filter((f) => !baselineFiles.includes(f));

  // Manifest-level diffs, keyed by slug
  const manifestDiffs = [];
  if (baseManifest && candManifest) {
    const baseBySlug = Object.fromEntries((baseManifest.pages || []).map((p) => [p.slug, p]));
    const candBySlug = Object.fromEntries((candManifest.pages || []).map((p) => [p.slug, p]));
    const allSlugs = new Set([...Object.keys(baseBySlug), ...Object.keys(candBySlug)]);
    for (const slug of allSlugs) {
      const diffs = diffManifestEntry(baseBySlug[slug], candBySlug[slug]);
      if (diffs.length) manifestDiffs.push({ slug, diffs });
    }
  } else {
    manifestDiffs.push({ slug: '*', diffs: ['manifest.json missing from baseline and/or candidate dir'] });
  }

  const failCount = results.filter((r) => r.status === 'FAIL').length;

  const report = {
    baselineDir,
    candidateDir,
    generatedAt: new Date().toISOString(),
    threshold: THRESHOLD,
    failThresholdPct: FAIL_PCT,
    summary: {
      total: results.length,
      pass: results.length - failCount,
      fail: failCount,
      extraInCandidate,
    },
    results,
    manifestDiffs,
  };

  fs.writeFileSync(path.join(reportDir, 'report.json'), JSON.stringify(report, null, 2));

  const md = [];
  md.push('# Visual Regression Report');
  md.push('');
  md.push(`Baseline: \`${baselineDir}\``);
  md.push(`Candidate: \`${candidateDir}\``);
  md.push(`Generated: ${report.generatedAt}`);
  md.push('');
  md.push(`**Summary: ${report.summary.pass}/${report.summary.total} PASS, ${report.summary.fail} FAIL**`);
  md.push('');
  md.push('| File | Status | Mismatch % | Notes |');
  md.push('|---|---|---|---|');
  for (const r of results) {
    md.push(
      `| ${r.file} | ${r.status} | ${r.mismatchPct !== undefined ? r.mismatchPct + '%' : '-'} | ${
        r.reason || (r.dimensionsDiffer ? 'dimensions differ' : '')
      } |`
    );
  }
  md.push('');
  if (extraInCandidate.length) {
    md.push('## Extra files in candidate (not in baseline)');
    for (const f of extraInCandidate) md.push(`- ${f}`);
    md.push('');
  }
  md.push('## Manifest differences (title, img/link counts, headings, console errors)');
  if (manifestDiffs.length === 0) {
    md.push('None.');
  } else {
    for (const m of manifestDiffs) {
      md.push(`### ${m.slug}`);
      for (const d of m.diffs) md.push(`- ${d}`);
    }
  }
  fs.writeFileSync(path.join(reportDir, 'report.md'), md.join('\n'));

  console.log(`Diff complete: ${report.summary.pass}/${report.summary.total} PASS, ${report.summary.fail} FAIL`);
  console.log(`Report written to ${reportDir}/report.json and report.md`);
}

main();
