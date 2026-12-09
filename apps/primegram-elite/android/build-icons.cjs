// Renders android/icon.svg to the launcher icons and the Prime Store icon. Run: node android/build-icons.cjs
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
(async () => {
  const svg = fs.readFileSync(path.join(__dirname, 'icon.svg'), 'utf8');
  const out = [['res/drawable-xhdpi/icon.png', 96], ['res/drawable-xxhdpi/icon.png', 144], ['res/drawable-xxxhdpi/icon.png', 192], ['../../../assets/elite-icon.png', 256]];
  const b = await chromium.launch();
  for (const [file, size] of out) {
    const p = await b.newPage({ viewport: { width: size, height: size } });
    await p.setContent(`<style>html,body{margin:0;background:transparent}svg{width:${size}px;height:${size}px;display:block}</style>${svg}`);
    const target = path.join(__dirname, file); fs.mkdirSync(path.dirname(target), { recursive: true });
    await p.screenshot({ path: target, omitBackground: true });
    console.log(file, size);
  }
  await b.close();
})();
