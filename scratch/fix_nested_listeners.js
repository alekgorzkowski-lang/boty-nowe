const fs = require('fs');
let content = fs.readFileSync('src/main.js', 'utf8');

const startStr = "ipcMain.on('save-config-only', async (event, data) => {\r\n  const { accounts, serverConfig, delay, commandDelay, webhookConfig } = data;";
const endStr = "  const activeProfileData = profiles[activeProfile];\r\n  if (activeProfileData && activeProfileData.webhookConfig) {\r\n    setupWebhookReporter(activeProfileData.webhookConfig);\r\n  }\r\n});";

const startIdx = content.indexOf(startStr);
const endIdx = content.indexOf(endStr);

if (startIdx !== -1 && endIdx !== -1) {
  const replacement = `ipcMain.on('save-config-only', async (event, data) => {\r
  const { profiles, activeProfile } = data;\r
  const currentConfig = configManager.getConfig() || {};\r
  \r
  const configToSave = {\r
    licenseKey: licenseManager.licenseKey || currentConfig.licenseKey,\r
    profiles: profiles,\r
    activeProfile: activeProfile,\r
    savedAt: new Date().toISOString()\r
  };\r
  \r
  await configManager.save(configToSave);\r
  \r
  const activeProfileData = profiles[activeProfile];\r
  if (activeProfileData && activeProfileData.webhookConfig) {\r
    setupWebhookReporter(activeProfileData.webhookConfig);\r
  }\r
});`;
  
  content = content.substring(0, startIdx) + replacement + content.substring(endIdx + endStr.length);
  fs.writeFileSync('src/main.js', content, 'utf8');
  console.log('Successfully fixed nested listeners');
} else {
  console.log('Start or end string not found!');
}
