const fs = require('fs');
let content = fs.readFileSync('app.js', 'utf8');

content = content.replace(
    /document\.getElementById\('trip-code-display'\)\.style\.display = 'inline-flex';/g,
    "document.getElementById('trip-code-display').style.display = 'inline-flex';\n        document.getElementById('logout-btn').style.display = 'block';"
);

// wait, the first one was already replaced. g flag might duplicate it. Let's reset first.
