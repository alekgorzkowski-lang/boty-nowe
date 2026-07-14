const fs = require('fs');
let content = fs.readFileSync('src/main.js', 'utf8');

const target = `async initializeLicenseSystem() {\r
  sendLicenseStatusToUI(true, { user: "Developer", expires_at: "Nigdy" });\r
}`;

const replacement = `async function initializeLicenseSystem() {\r
  Logger.license('🔒 Inicjalizacja systemu...');\r
  \r
  const savedConfig = await configManager.load();\r
  \r
  if (savedConfig) {\r
    if (savedConfig.commandDelay !== undefined) {\r
      currentCommandDelay = savedConfig.commandDelay;\r
    }\r
    if (mainWindow && !mainWindow.isDestroyed()) {\r
      mainWindow.webContents.send('load-saved-config', savedConfig);\r
    }\r
    const webhookConf = savedConfig.webhookConfig || (savedConfig.profiles && savedConfig.activeProfile && savedConfig.profiles[savedConfig.activeProfile] ? savedConfig.profiles[savedConfig.activeProfile].webhookConfig : null);\r
    if (webhookConf) {\r
      setupWebhookReporter(webhookConf);\r
    }\r
  }\r
  \r
  sendLicenseStatusToUI(true, { user: "Developer", expires_at: "Nigdy" });\r
}`;

if (content.includes(target)) {
  content = content.replace(target, replacement);
  fs.writeFileSync('src/main.js', content, 'utf8');
  console.log('SUCCESSFULLY FIXED STARTUP CONFIG LOADING');
} else {
  // Try LF variant
  const targetLF = target.replace(/\r/g, '');
  const replacementLF = replacement.replace(/\r/g, '');
  if (content.includes(targetLF)) {
    content = content.replace(targetLF, replacementLF);
    fs.writeFileSync('src/main.js', content, 'utf8');
    console.log('SUCCESSFULLY FIXED STARTUP CONFIG LOADING (LF)');
  } else {
    console.log('Target not found!');
  }
}
