const fs = require('fs');

// 1. Restore main.js
let mainContent = fs.readFileSync('src/main.js', 'utf8');

// Restore isLicenseValid
mainContent = mainContent.replace(
  /isLicenseValid\(\) \{\r?\n\s*return\s+true;\r?\n\s*\}/g,
  `isLicenseValid() {\r\n    return this.isValid === true && this.licenseKey !== null;\r\n  }`
);

// Restore verifyLicense validation logic
const originalVerifyLicense = `  async verifyLicense(key, retryCount = 0) {\r
    if (!key || key.trim() === '') {\r
      Logger.error('❌ Pusty klucz licencji');\r
      return { valid: false, error: 'Pusty klucz licencji' };\r
    }\r
\r
    const cleanedKey = key.trim();\r
    const licenseRegex = /^Boty-SZCZUR=\d[^a-zA-Z0-9\\s]\\d[a-z]\\d-\\d[a-z]-\\d[A-Z]\\d{3}-[a-z]-[^a-zA-Z0-9\\s]\\d[^a-zA-Z0-9\\s]\\d+$/;\r
\r
    if (!licenseRegex.test(cleanedKey)) {\r
      Logger.error('❌ Nieprawidłowy format klucza licencji');\r
      return { valid: false, error: 'Nieprawidłowy format licencji' };\r
    }\r
\r
    Logger.success('Tadeusz discord.gg/ZZFktGgmjG!');\r
    \r
    const fakeResponseData = {\r
      valid: true,\r
      user: "Tadeusz",\r
      expires_at: "Nigdy "\r
    };\r
\r
    this.isValid = true;\r
    this.licenseKey = cleanedKey;\r
    this.licenseData = fakeResponseData;\r
    \r
    Logger.info(\`👤 Użytkownik: \${fakeResponseData.user}\`);\r
    Logger.info(\`📅 Wygasa: \${fakeResponseData.expires_at}\`);\r
    \r
    await this.saveLicense(cleanedKey);\r
    this.startPeriodicVerification();\r
    \r
    return { valid: true, data: fakeResponseData };\r
  }`;

mainContent = mainContent.replace(
  /async\s+verifyLicense\(key,\s*retryCount\s*=\s*0\)\s*\{\r?\n\s*this\.isValid\s*=\s*true;\r?\n\s*this\.licenseKey\s*=\s*"BYPASS";\r?\n\s*return\s*\{[\s\S]*?\};\r?\n\s*\}/g,
  originalVerifyLicense
);

// Restore initializeLicenseSystem
const originalInitializeLicenseSystem = `async function initializeLicenseSystem() {\r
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
}`;

mainContent = mainContent.replace(
  /async\s+initializeLicenseSystem\(\)\s*\{\r?\n\s*sendLicenseStatusToUI\([\s\S]*?\);\r?\n\}/g,
  originalInitializeLicenseSystem
);

// Restore start-bots license check
const originalStartBotsCheck = `  if (!licenseManager.isLicenseValid()) {\r
    Logger.error('🔒 BRAK WAŻNEJ LICENCJI - blokada uruchomienia botów');\r
    \r
    if (mainWindow && !mainWindow.isDestroyed()) {\r
      mainWindow.webContents.send('license-required', {\r
        message: 'Wymagana ważna licencja do uruchomienia botów'\r
      });\r
    }\r
    \r
    sendLicensePromptToUI();\r
    return;\r
  }`;

mainContent = mainContent.replace(
  /\/\/ License check bypassed/g,
  originalStartBotsCheck
);

fs.writeFileSync('src/main.js', mainContent, 'utf8');
console.log('Restored license system in main.js');

// 2. Restore index.html
let indexContent = fs.readFileSync('src/index.html', 'utf8');

// Remove injected styles that hid the modal
indexContent = indexContent.replace(
  /\s*<style>#blocked-overlay, #license-modal { display: none !important; }<\/style>\r?\n/g,
  ''
);

// Restore H1 title
indexContent = indexContent.replace(
  /<h1>Panel Sterowania Botami<\/h1>/g,
  '<h1>Botowanie by pato_lovee</h1>'
);

// Restore title tag
indexContent = indexContent.replace(
  /<title>Panel Sterowania Botami<\/title>/g,
  '<title>Botowanie by pato_lovee - License Protected Edition</title>'
);

// Change licenseValid = false on startup
indexContent = indexContent.replace(
  /let\s+licenseValid\s*=\s*true;/g,
  `let licenseValid = false;`
);

// Restore start-bots-btn license check
const originalStartBotsBtnCheck = `            if (!licenseValid) {\r
                showToast('🔒 Wymagana ważna licencja!');\r
                showLicenseModal();\r
                return;\r
            }`;

// Let's replace the bypassed check
indexContent = indexContent.replace(
  /\/\/ License check bypassed/g,
  originalStartBotsBtnCheck
);

fs.writeFileSync('src/index.html', indexContent, 'utf8');
console.log('Restored license system in index.html');
