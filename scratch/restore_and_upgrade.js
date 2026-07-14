const fs = require('fs');
let content = fs.readFileSync('src/main.js', 'utf8');

// 1. Restore createWindow and initializeLicenseSystem (we replace from function createWindow() to before check-license-status)
const startIdx = content.indexOf('function createWindow()');
const endIdx = content.indexOf("ipcMain.on('check-license-status'");

if (startIdx !== -1 && endIdx !== -1) {
  const oldChunk = content.substring(startIdx, endIdx);
  const newChunk = `function createWindow() {\r
  mainWindow = new BrowserWindow({\r
    width: 1800,\r
    height: 1100,\r
    minWidth: 1200,\r
    minHeight: 800,\r
    backgroundColor: '#0a0e27',\r
    webPreferences: {\r
      nodeIntegration: true,\r
      contextIsolation: false,\r
      enableRemoteModule: true\r
    },\r
    title: 'Minecraft Bot Manager v3.4 - License Protected Edition',\r
    show: false\r
  });\r
\r
  mainWindow.loadFile('index.html');\r
  \r
  if (process.env.NODE_ENV === 'development') {\r
    mainWindow.webContents.openDevTools();\r
  }\r
  \r
  mainWindow.once('ready-to-show', () => {\r
    mainWindow.show();\r
    printStartupBanner();\r
    \r
    setTimeout(() => {\r
      initializeLicenseSystem();\r
    }, 1000);\r
  });\r
  \r
  mainWindow.on('closed', () => {\r
    mainWindow = null;\r
  });\r
}\r
\r
async function initializeLicenseSystem() {\r
  Logger.license('🔒 Inicjalizacja systemu licencji...');\r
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
  const licenseKey = savedConfig ? savedConfig.licenseKey : null;\r
  \r
  if (licenseKey) {\r
    Logger.license('🔄 Znaleziono zapisany klucz licencji - weryfikacja...');\r
    const result = await licenseManager.verifyLicense(licenseKey);\r
    \r
    if (result.valid) {\r
      Logger.license('✅ Licencja automatycznie załadowana i zweryfikowana!');\r
      sendLicenseStatusToUI(true, licenseManager.getLicenseData());\r
      return;\r
    } else {\r
      Logger.license('❌ Zapisany klucz nieważny - wymagana nowa licencja');\r
      await licenseManager.resetLicense();\r
    }\r
  }\r
  \r
  Logger.license('🔐 Wymagana weryfikacja licencji');\r
  sendLicensePromptToUI();\r
}\r
\r
`;
  content = content.substring(0, startIdx) + newChunk + content.substring(endIdx);
} else {
  console.log('Error locating createWindow or check-license-status!');
}

// 2. Locate and rebuild save-config-only
// In our corrupted file, the save-config-only start was deleted, and only the end remained.
// The end is:
//   await configManager.save(configToSave);\r\n  setupWebhookReporter(webhookConfig);\r\n});
// Let's replace that end chunk with the full new profile-based listener.
const corruptedSaveConfigEnd = `  await configManager.save(configToSave);\r\n  setupWebhookReporter(webhookConfig);\r\n});`;
const corruptedSaveConfigEndCRLF = `  await configManager.save(configToSave);\r\n  setupWebhookReporter(webhookConfig);\r\n});`;

content = content.replace(
  /  await configManager\.save\(configToSave\);\r?\n  setupWebhookReporter\(webhookConfig\);\r?\n\}\);/,
  `ipcMain.on('save-config-only', async (event, data) => {\r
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
});`
);

// 3. Update start-bots listener to save using profiles instead of flat config.
const oldStartBotsSave = `  const configToSave = {\r
    licenseKey: licenseManager.licenseKey,\r
    accounts: accounts,\r
    serverConfig: serverConfig,\r
    joinDelay: delay,\r
    commandDelay: commandDelay,\r
    webhookConfig: webhookConfig,\r
    savedAt: new Date().toISOString()\r
  };\r
  \r
  await configManager.save(configToSave);`;

const newStartBotsSave = `  const currentConfig = configManager.getConfig() || {};\r
  if (currentConfig.profiles) {\r
    currentConfig.licenseKey = licenseManager.licenseKey || currentConfig.licenseKey;\r
    if (currentConfig.activeProfile) {\r
      currentConfig.profiles[currentConfig.activeProfile] = {\r
        accounts,\r
        serverConfig,\r
        joinDelay: delay,\r
        commandDelay,\r
        webhookConfig\r
      };\r
    }\r
    await configManager.save(currentConfig);\r
  } else {\r
    const configToSave = {\r
      licenseKey: licenseManager.licenseKey,\r
      accounts: accounts,\r
      serverConfig: serverConfig,\r
      joinDelay: delay,\r
      commandDelay: commandDelay,\r
      webhookConfig: webhookConfig,\r
      savedAt: new Date().toISOString()\r
    };\r
    await configManager.save(configToSave);\r
  }`;

content = content.replace(oldStartBotsSave, newStartBotsSave);

fs.writeFileSync('src/main.js', content, 'utf8');
console.log('Restored and upgraded main.js successfully');
