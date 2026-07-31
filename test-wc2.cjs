const fs = require('fs');
const md = fs.readFileSync('public/guide.md', 'utf8');

const wordsCurrent = md.trim().split(/\s+/).length;
console.log("Current method word count:", wordsCurrent);

const textOnly = md
    .replace(/<[^>]*>?/gm, '') // remove HTML tags
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // replace Markdown links with just text
    .replace(/[#*`_~>-]/g, '') // remove markdown symbols
    .trim();
const wordsNew = textOnly.split(/\s+/).filter(w => w.length > 0).length;
console.log("New method word count:", wordsNew);
