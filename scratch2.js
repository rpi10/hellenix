const fs = require('fs');
const content = fs.readFileSync('server/index.js', 'utf8');
console.log("Has fetch-epub:", content.includes('fetch-epub'));
console.log("Has import-url:", content.includes('import-url'));
