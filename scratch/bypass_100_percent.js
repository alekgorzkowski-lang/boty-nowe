const fs = require('fs');

// 1. main.js bypass
let mainContent = fs.readFileSync('src/main.js', 'utf8');

// Force isLicenseValid to always return true
mainContent = mainContent.replace(
  /isLicenseValid\(\) \{[\s\S]*?\}/,
  `isLicenseValid() {\r\n    return true;\r\n  }`
);

// Force verifyLicense to always return true
mainContent = mainContent.replace(
  /async\s+verifyLicense\(key,\s*retryCount\s*=\s*0\)\s*\{[\s\S]*?\n  \}/,
  `async verifyLicense(key, retryCount = 0) {\r\n    this.isValid = true;\r\n    this.licenseKey = "BYPASS";\r\n    return { valid: true, data: { user: "Tadeusz", expires_at: "Nigdy" } };\r\n  }`
);

// Make initializeLicenseSystem do nothing except notify UI
mainContent = mainContent.replace(
  /async\s+initializeLicenseSystem\(\)\s*\{[\s\S]*?\n\}/,
  `async initializeLicenseSystem() {\r\n  sendLicenseStatusToUI(true, { user: "Developer", expires_at: "Nigdy" });\r\n}`
);

// Remove the check in start-bots in main.js
mainContent = mainContent.replace(
  /if\s*\(!licenseManager\.isLicenseValid\(\)\)\s*\{[\s\S]*?return;\r?\n\s*\}/,
  `// License check bypassed`
);

fs.writeFileSync('src/main.js', mainContent, 'utf8');
console.log('Bypassed license system in main.js');

// 2. index.html bypass
let indexContent = fs.readFileSync('src/index.html', 'utf8');

// Inject style to hide overlays
if (!indexContent.includes('display: none !important;')) {
  indexContent = indexContent.replace(
    /<\/head>/,
    `  <style>#blocked-overlay, #license-modal { display: none !important; }</style>\r\n</head>`
  );
}

// Set licenseValid = true
indexContent = indexContent.replace(
  /let\s+licenseValid\s*=\s*false;/g,
  `let licenseValid = true;`
);

// Bypass checking licenseValid on start-bots-btn click
indexContent = indexContent.replace(
  /if\s*\(!licenseValid\)\s*\{[\s\S]*?return;\r?\n\s*\}/,
  `// License check bypassed`
);

fs.writeFileSync('src/index.html', indexContent, 'utf8');
console.log('Bypassed license system in index.html');
