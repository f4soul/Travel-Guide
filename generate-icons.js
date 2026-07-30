import sharp from 'sharp';
import fs from 'fs';

const svgBuffer = fs.readFileSync('icon.svg');

async function generate() {
  if (!fs.existsSync('public/icons')) {
    fs.mkdirSync('public/icons', { recursive: true });
  }

  // maskable 512
  await sharp(svgBuffer)
    .resize(512, 512)
    .toFile('public/icons/icon-512-maskable.png');

  // maskable 192
  await sharp(svgBuffer)
    .resize(192, 192)
    .toFile('public/icons/icon-192-maskable.png');

  // apple touch icon (needs to be solid background, which it is)
  await sharp(svgBuffer)
    .resize(180, 180)
    .toFile('public/apple-touch-icon.png');

  // any purpose icons (we can make them have a transparent rounded background)
  const roundedSvg = Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
      <rect width="512" height="512" fill="#ef4444" rx="112" />
      <path d="M256 120C198 120 152 166 152 224c0 78 104 168 104 168s104-90 104-168c0-58-46-104-104-104zm0 152c-26.5 0-48-21.5-48-48s21.5-48 48-48 48 21.5 48 48-21.5 48-48 48z" fill="#ffffff"/>
    </svg>
  `);

  await sharp(roundedSvg)
    .resize(512, 512)
    .png()
    .toFile('public/icons/icon-512.png');

  await sharp(roundedSvg)
    .resize(192, 192)
    .png()
    .toFile('public/icons/icon-192.png');

  // favicon 32x32
  await sharp(roundedSvg)
    .resize(32, 32)
    .png()
    .toFile('public/favicon.ico');
    
  // favicon.svg
  fs.writeFileSync('public/favicon.svg', roundedSvg);

  console.log('Icons generated successfully.');
}

generate().catch(console.error);
