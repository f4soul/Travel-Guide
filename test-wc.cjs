const fs = require('fs');
const marked = require('marked');
const md = fs.readFileSync('public/guide.md', 'utf8');

// Current method
const wordsCurrent = md.trim().split(/\s+/).length;
console.log("Current method word count:", wordsCurrent);

// Strip markdown by parsing to html and removing tags
const html = marked.parse(md);
const textOnly = html.replace(/<[^>]*>?/gm, '');
const wordsNew = textOnly.trim().split(/\s+/).filter(w => w.length > 0).length;
console.log("New method word count:", wordsNew);
