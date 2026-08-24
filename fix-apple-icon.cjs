const sharp = require('sharp');
const fs = require('fs');

async function fix() {
  await sharp('public/icons/icon-512.png')
    .resize(180, 180)
    .flatten({ background: { r: 2, g: 9, b: 14 } })
    .removeAlpha()
    .toFile('public/apple-touch-icon-new.png');
    
  fs.renameSync('public/apple-touch-icon-new.png', 'public/apple-touch-icon.png');
  console.log('Done!');
}
fix();
