'use strict';
// Builds the Windows installer on Linux, no Wine needed:  npm run build  ->  dist/Aurora-Browser-Setup.exe
// Needs network access to GitHub once (Electron for Windows, the NSIS tools).
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const builder = require('electron-builder');
const { execFileSync } = require('child_process');
const os = require('os');
const ResEdit = require('resedit');

const root = path.join(__dirname, '..');
const pkg = require('../package.json');

async function icons() {
  const src = path.join(__dirname, 'icon-src.png');
  // A square master with the liquid glass icon on a transparent background, upscaled once from the 192 px source.
  const master = await sharp(src).resize(512, 512, { kernel: 'lanczos3' }).png().toBuffer();
  fs.writeFileSync(path.join(__dirname, 'icon.png'), master);
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const pngs = await Promise.all(sizes.map(s => sharp(master).resize(s, s, { kernel: 'lanczos3' }).png().toBuffer()));
  // ICO container with PNG frames (Windows Vista and newer).
  const head = Buffer.alloc(6); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
  let offset = 6 + 16 * sizes.length;
  const dir = sizes.map((s, i) => {
    const e = Buffer.alloc(16);
    e[0] = s === 256 ? 0 : s; e[1] = s === 256 ? 0 : s; e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(pngs[i].length, 8); e.writeUInt32LE(offset, 12); offset += pngs[i].length; return e;
  });
  fs.writeFileSync(path.join(__dirname, 'icon.ico'), Buffer.concat([head, ...dir, ...pngs]));
}

// electron-builder cannot edit the exe without Wine, so the icon and version details are written here.
async function stamp(context) {
  const exe = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`);
  const data = fs.readFileSync(exe);
  const pe = ResEdit.NtExecutable.from(data);
  const res = ResEdit.NtExecutableResource.from(pe);
  const ico = ResEdit.Data.IconFile.from(fs.readFileSync(path.join(__dirname, 'icon.ico')));
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, 1, 1033, ico.icons.map(i => i.data));
  const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
  const [maj, min, pat] = pkg.version.split('.').map(Number);
  vi.setFileVersion(maj, min, pat, 0, 1033);
  vi.setProductVersion(maj, min, pat, 0, 1033);
  vi.setStringValues({ lang: 1033, codepage: 1200 }, {
    ProductName: 'Aurora Browser', FileDescription: 'Aurora Browser', CompanyName: 'Aurora Empire',
    LegalCopyright: 'Aurora Empire', OriginalFilename: `${context.packager.appInfo.productFilename}.exe`, InternalName: 'Aurora Browser',
  });
  vi.outputToResourceEntries(res.entries);
  res.outputResource(pe);
  fs.writeFileSync(exe, Buffer.from(pe.generate()));
}

(async () => {
  await icons();
  fs.rmSync(path.join(root, 'dist'), { recursive: true, force: true });
  await builder.build({
    targets: builder.Platform.WINDOWS.createTarget('dir', builder.Arch.x64),
    config: {
      appId: 'ke.co.primegramx.aurorabrowser',
      productName: 'Aurora Browser',
      copyright: 'Aurora Empire',
      directories: { output: path.join(root, 'dist') },
      files: ['src/**/*', 'package.json', 'installer/icon.png'],
      asar: true,
      electronLanguages: ['en-US'],
      afterPack: stamp,
      win: { icon: path.join(__dirname, 'icon.ico'), signAndEditExecutable: false },
    },
    publish: 'never',
  });
  // electron-builder's own installer step needs Wine, so the installer is made with NSIS directly.
  const nsis = path.join(os.homedir(), '.cache', 'electron-builder', 'nsis', 'nsis-3.0.4.1');
  const out = path.join(root, 'dist', 'Aurora-Browser-Setup.exe');
  execFileSync(path.join(nsis, 'linux', 'makensis'), [
    '-V2', `-DVERSION=${pkg.version}`, `-DOUTFILE=${out}`, `-DICON=${path.join(__dirname, 'icon.ico')}`,
    `-DSOURCE=${path.join(root, 'dist', 'win-unpacked')}`, path.join(__dirname, 'installer.nsi'),
  ], { stdio: 'inherit', env: { ...process.env, NSISDIR: nsis, NSISCONFDIR: nsis } });
  console.log('built', out, (fs.statSync(out).size / 1048576).toFixed(1) + ' MB');
})().catch(e => { console.error(e); process.exit(1); });
