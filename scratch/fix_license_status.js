const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '../src/main.js');
let content = fs.readFileSync(file, 'utf8');

// Insert sendLicenseStatusToUI right before sendLicensePromptToUI
content = content.replace(
  /function sendLicensePromptToUI\(\)/,
  `function sendLicenseStatusToUI(valid, data = null) {\r\n  if (mainWindow && !mainWindow.isDestroyed()) {\r\n    mainWindow.webContents.send('license-status', {\r\n      valid: valid,\r\n      data: data\r\n    });\r\n  }\r\n}\r\n\r\nfunction sendLicensePromptToUI()`
);

fs.writeFileSync(file, content, 'utf8');
console.log('Successfully added sendLicenseStatusToUI to main.js');
