const fs = require('fs');

// 1. Remove licensing from main.js
let mainContent = fs.readFileSync('src/main.js', 'utf8');

// Force isLicenseValid to always return true
mainContent = mainContent.replace(
  /isLicenseValid\(\) \{\r?\n\s*return\s+this\.isValid\s*===\s*true\s*&&\s*this\.licenseKey\s*!==\s*null;/g,
  `isLicenseValid() {\r\n    return true;`
);

// Force verifyLicense to always return true
mainContent = mainContent.replace(
  /verifyLicense\(key,\s*retryCount\s*=\s*0\)\s*\{[\s\S]*?Tadeusz\s+discord\.gg\/ZZFktGgmjG![\s\S]*?\}/g,
  `verifyLicense(key, retryCount = 0) {\r\n    this.isValid = true;\r\n    this.licenseKey = "BYPASS";\r\n    return { valid: true, data: { user: "Tadeusz", expires_at: "Nigdy" } };\r\n  }`
);

// Make initializeLicenseSystem do nothing except notify UI
mainContent = mainContent.replace(
  /async\s+initializeLicenseSystem\(\)\s*\{[\s\S]*?sendLicensePromptToUI\(\);\r?\n\}/g,
  `async initializeLicenseSystem() {\r\n  sendLicenseStatusToUI(true, { user: "Developer", expires_at: "Nigdy" });\r\n}`
);

// Remove the check in start-bots in main.js
mainContent = mainContent.replace(
  /if\s*\(!licenseManager\.isLicenseValid\(\)\)\s*\{[\s\S]*?sendLicensePromptToUI\(\);\r?\n\s*return;\r?\n\s*\}/g,
  `// License check bypassed`
);

fs.writeFileSync('src/main.js', mainContent, 'utf8');
console.log('Bypassed license system in main.js');

// 2. Remove licensing from index.html
let indexContent = fs.readFileSync('src/index.html', 'utf8');

// Inject style to hide overlays
indexContent = indexContent.replace(
  /<\/head>/,
  `  <style>#blocked-overlay, #license-modal { display: none !important; }</style>\r\n</head>`
);

// Set licenseValid = true
indexContent = indexContent.replace(
  /let\s+licenseValid\s*=\s*(false|true);/g,
  `let licenseValid = true;`
);

// Bypass checking licenseValid on start-bots-btn click
indexContent = indexContent.replace(
  /if\s*\(!licenseValid\)\s*\{[\s\S]*?return;\r?\n\s*\}/g,
  `// License check bypassed`
);

fs.writeFileSync('src/index.html', indexContent, 'utf8');
console.log('Bypassed license system in index.html');
