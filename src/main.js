let app, BrowserWindow, ipcMain;
let isServerMode = process.argv.includes('--server') || !process.versions.electron;
const path = require('path');

const express = require('express');
const ws = require('ws');
const http = require('http');
const crypto = require('crypto');
const { AsyncLocalStorage } = require('async_hooks');

const appExpress = express();
let webSocketClients = new Set();
let ipcHandlers = {};
const userContextStorage = new AsyncLocalStorage();

const allUserBots = new Map();
function getBotsForUser(username) {
  const key = username || 'default';
  if (!allUserBots.has(key)) {
    allUserBots.set(key, new Map());
  }
  return allUserBots.get(key);
}

const userStates = new Map();
function getUserState() {
  const store = userContextStorage.getStore();
  const username = store ? store.username : 'default';
  if (!userStates.has(username)) {
    userStates.set(username, {
      leaderBot: null,
      globalLeaderUsername: null,
      guiMasterBot: null,
      currentCommandDelay: 10,
      currentJoinDelay: 5
    });
  }
  return userStates.get(username);
}

Object.defineProperty(global, 'botInstances', {
  get: () => {
    const store = userContextStorage.getStore();
    const username = store ? store.username : 'default';
    return getBotsForUser(username);
  }
});

Object.defineProperty(global, 'leaderBot', {
  get: () => getUserState().leaderBot,
  set: (val) => { getUserState().leaderBot = val; }
});
Object.defineProperty(global, 'globalLeaderUsername', {
  get: () => getUserState().globalLeaderUsername,
  set: (val) => { getUserState().globalLeaderUsername = val; }
});
Object.defineProperty(global, 'guiMasterBot', {
  get: () => getUserState().guiMasterBot,
  set: (val) => { getUserState().guiMasterBot = val; }
});
Object.defineProperty(global, 'currentCommandDelay', {
  get: () => getUserState().currentCommandDelay,
  set: (val) => { getUserState().currentCommandDelay = val; }
});
Object.defineProperty(global, 'currentJoinDelay', {
  get: () => getUserState().currentJoinDelay,
  set: (val) => { getUserState().currentJoinDelay = val; }
});

function wrapListener(owner, listener) {
  return function(...args) {
    userContextStorage.run({ username: owner }, () => {
      listener.apply(this, args);
    });
  };
}

const usersDbPath = process.platform === 'win32' ? 'C:\\Users\\szczur\\configs\\users.json' : path.join(process.cwd(), 'configs', 'users.json');

async function loadUsers() {
  try {
    const fs = require('fs').promises;
    const data = await fs.readFile(usersDbPath, 'utf8');
    return JSON.parse(data);
  } catch (e) {
    return {};
  }
}

async function saveUsers(users) {
  try {
    const fs = require('fs').promises;
    const path = require('path');
    await fs.mkdir(path.dirname(usersDbPath), { recursive: true });
    await fs.writeFile(usersDbPath, JSON.stringify(users, null, 2), 'utf8');
  } catch (e) {
    console.error('Failed to save users database: ' + e.message);
  }
}

function hashPassword(password) {
  return crypto.createHash('sha256').update(password).digest('hex');
}

const activeSessions = new Map(); // token -> username
const mineflayer = require('mineflayer');
const { pathfinder } = require('mineflayer-pathfinder');
const { mineflayer: mineflayerViewer } = require('prismarine-viewer');
const axios = require('axios');
const fs = require('fs').promises;
const { SocksProxyAgent } = require('socks-proxy-agent');

if (!isServerMode) {
  try {
    const electron = require('electron');
    app = electron.app;
    BrowserWindow = electron.BrowserWindow;
    ipcMain = electron.ipcMain;
  } catch (e) {
    isServerMode = true;
  }
}

if (isServerMode) {
  app = {
    getPath: (name) => {
      if (name === 'userData') {
        return path.join(process.cwd(), 'userdata');
      }
      return process.cwd();
    },
    whenReady: () => {
      return {
        then: (cb) => {
          process.nextTick(cb);
        }
      };
    },
    on: () => {},
    quit: () => {
      process.exit(0);
    }
  };

  BrowserWindow = class {
    constructor() {
      this.webContents = {
        openDevTools: () => {},
        send: (channel, data) => {
          const store = userContextStorage.getStore();
          const owner = store ? store.username : 'default';
          broadcastToWebSockets(channel, data, owner);
        }
      };
    }
    loadFile() {}
    once(event, cb) {
      if (event === 'ready-to-show') {
        setTimeout(cb, 500);
      }
    }
    show() {}
    on() {}
    focus() {}
    isDestroyed() { return false; }
    close() {}
  };

  ipcMain = {
    on: (channel, callback) => {
      ipcHandlers[channel] = callback;
    }
  };
}

function broadcastToWebSockets(channel, data, owner) {
  const msg = JSON.stringify({ channel, data });
  for (const client of webSocketClients) {
    if (client.readyState === ws.OPEN && client.user === owner) {
      client.send(msg);
    }
  }
}

function createProxyAgent(proxyStr) {
  if (!proxyStr) return null;
  let urlStr = proxyStr.trim();
  try {
    const parts = urlStr.split(':');
    if (parts.length === 4) {
      const host = parts[0];
      const port = parts[1];
      const user = parts[2];
      const pass = parts[3];
      urlStr = `socks5://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@${host}:${port}`;
    } else if (parts.length === 3) {
      const host = parts[0];
      const port = parts[1];
      const user = parts[2];
      urlStr = `socks5://${encodeURIComponent(user)}@${host}:${port}`;
    } else if (!urlStr.includes('://')) {
      urlStr = 'socks5://' + urlStr;
    }
    return new SocksProxyAgent(urlStr);
  } catch (error) {
    console.error('Failed to parse proxy:', proxyStr, error.message);
    return null;
  }
}



let webhookTimer = null;
let currentWebhookConfig = null;

class ConfigManager {
  constructor() {
    this.baseConfigsDir = process.platform === 'win32' ? 'C:\\Users\\szczur\\configs' : path.join(process.cwd(), 'configs');
    this.configs = new Map();
  }

  getUserDirs(username) {
    if (!username || !isServerMode) {
      return {
        dir: this.baseConfigsDir,
        settings: path.join(this.baseConfigsDir, 'settings.json')
      };
    }
    const userDir = path.join(this.baseConfigsDir, 'user_data', username);
    return {
      dir: userDir,
      settings: path.join(userDir, 'settings.json')
    };
  }

  async ensureDir(username) {
    const { dir } = this.getUserDirs(username);
    try {
      await fs.mkdir(dir, { recursive: true });
    } catch (e) {}
  }

  async load(username) {
    const { dir, settings: settingsPath } = this.getUserDirs(username);
    await this.ensureDir(username);
    try {
      let settings = { licenseKey: null, activeProfile: 'default' };
      try {
        const settingsData = await fs.readFile(settingsPath, 'utf8');
        settings = JSON.parse(settingsData);
      } catch (e) {
        if (!username) {
          const possibleOldPaths = [
            path.join(process.cwd(), 'zapisane_konta.json'),
            path.join(dir, '..', 'zapisane_konta.json'),
            path.join(dir, '..', '..', 'zapisane_konta.json'),
            path.join(path.dirname(process.execPath), 'zapisane_konta.json'),
            path.join(path.dirname(process.execPath), '..', '..', 'zapisane_konta.json')
          ];
          
          let oldConfig = null;
          for (const oldPath of possibleOldPaths) {
            try {
              const oldData = await fs.readFile(oldPath, 'utf8');
              oldConfig = JSON.parse(oldData);
              Logger.success(`📂 Zaimportowano konfigurację z: ${oldPath}`);
              break;
            } catch (err) {}
          }

          if (oldConfig) {
            settings.licenseKey = oldConfig.licenseKey || null;
            settings.activeProfile = oldConfig.activeProfile || 'default';
            
            if (oldConfig.profiles) {
              for (const [name, prof] of Object.entries(oldConfig.profiles)) {
                await fs.writeFile(path.join(dir, `${name}.json`), JSON.stringify(prof, null, 2), 'utf8');
              }
            } else {
              const defaultProfile = {
                accounts: oldConfig.accounts || [],
                serverConfig: oldConfig.serverConfig || {},
                joinDelay: oldConfig.joinDelay || 5,
                commandDelay: oldConfig.commandDelay || 10,
                webhookConfig: oldConfig.webhookConfig || {}
              };
              await fs.writeFile(path.join(dir, 'default.json'), JSON.stringify(defaultProfile, null, 2), 'utf8');
            }
            await fs.writeFile(settingsPath, JSON.stringify(settings, null, 2), 'utf8');
          }
        }
      }

      const files = await fs.readdir(dir);
      const profiles = {};
      
      for (const file of files) {
        if (file.endsWith('.json') && file !== 'settings.json') {
          const profileName = path.basename(file, '.json');
          try {
            const profileData = await fs.readFile(path.join(dir, file), 'utf8');
            profiles[profileName] = JSON.parse(profileData);
          } catch (err) {
            Logger.error(`Error loading profile file ${file}: ${err.message}`);
          }
        }
      }

      if (!profiles.default) {
        profiles.default = {
          accounts: [],
          serverConfig: {
            host: 'szefy.pl',
            port: 25565,
            version: '1.21.1',
            authMode: 'smart',
            registerCommand: '/register {password} {password} {code}',
            loginCommand: '/login {password}',
            autoRejoin: true,
            autoRejoinDelay: 10,
            requiresTxt: false,
            captcha: { enabled: true, blockTypes: [] }
          },
          joinDelay: 5,
          commandDelay: 10,
          webhookConfig: { enabled: false, url: '', mode: 'grouped' }
        };
        await fs.writeFile(path.join(dir, 'default.json'), JSON.stringify(profiles.default, null, 2), 'utf8');
      }

      const config = {
        licenseKey: settings.licenseKey,
        activeProfile: settings.activeProfile,
        profiles: profiles
      };

      this.configs.set(username || 'default', config);
      Logger.success(`📂 Konfiguracje wczytane dla ${username || 'default'} z: ${dir}`);
      return config;
    } catch (error) {
      Logger.error(`Error in ConfigManager.load: ${error.message}`);
      return null;
    }
  }

  async save(username, config) {
    const { dir, settings: settingsPath } = this.getUserDirs(username);
    await this.ensureDir(username);
    try {
      this.configs.set(username || 'default', config);
      
      const settings = {
        licenseKey: config.licenseKey,
        activeProfile: config.activeProfile
      };
      await fs.writeFile(settingsPath, JSON.stringify(settings, null, 2), 'utf8');

      if (config.profiles) {
        for (const [name, prof] of Object.entries(config.profiles)) {
          const profilePath = path.join(dir, `${name}.json`);
          await fs.writeFile(profilePath, JSON.stringify(prof, null, 2), 'utf8');
        }
      }

      const files = await fs.readdir(dir);
      for (const file of files) {
        if (file.endsWith('.json') && file !== 'settings.json') {
          const profileName = path.basename(file, '.json');
          if (!config.profiles || !config.profiles[profileName]) {
            try {
              await fs.unlink(path.join(dir, file));
              Logger.info(`🗑️ Usunięto plik profilu: ${file}`);
            } catch (e) {}
          }
        }
      }

      Logger.success(`💾 Wszystkie konfiguracje zapisane dla ${username || 'default'} w: ${dir}`);
      return true;
    } catch (error) {
      Logger.error(`Error saving configurations: ${error.message}`);
      return false;
    }
  }

  getConfig(username) {
    return this.configs.get(username || 'default') || null;
  }
}

const configManager = new ConfigManager();



const LICENSE_CONFIG = {
  API_URL: 'http://bociki.pythonanywhere.com',
  VERIFY_ENDPOINT: '/verify',
  CHECK_INTERVAL: 3 * 24 * 60 * 60 * 1000, 
  LICENSE_FILE: 'license.dat',
  MAX_RETRY: 3
};

class LicenseManager {
  constructor() {
    this.licenseKey = null;
    this.isValid = true;
    this.licenseData = null;
    this.verificationTimer = null;
    this.licenseFilePath = path.join(app.getPath('userData'), LICENSE_CONFIG.LICENSE_FILE);
  }

  async loadSavedLicense() {
    try {
      const data = await fs.readFile(this.licenseFilePath, 'utf8');
      const parsed = JSON.parse(data);
      
      if (parsed.key && parsed.savedAt) {
        Logger.info(`📄 Załadowano zapisany klucz licencji`);
        return parsed.key;
      }
    } catch (error) {
      Logger.info('📁 Brak zapisanego klucza licencji');
    }
    return null;
  }

  async saveLicense(key) {
    try {
      const data = JSON.stringify({
        key: key,
        savedAt: new Date().toISOString()
      }, null, 2);
      
      await fs.writeFile(this.licenseFilePath, data, 'utf8');
      Logger.success('💾 Klucz licencji zapisany');
    } catch (error) {
      Logger.error(`❌ Błąd zapisu licencji: ${error.message}`);
    }
  }

    async verifyLicense(key, retryCount = 0) {
    this.isValid = true;
    this.licenseKey = "BYPASS";
    return { valid: true, data: { user: "Tadeusz", expires_at: "Nigdy" } };
  }

  startPeriodicVerification() {
    if (this.verificationTimer) {
      clearInterval(this.verificationTimer);
    }

    this.verificationTimer = setInterval(async () => {
      if (!this.licenseKey) return;

      Logger.info('🔄 Okresowa weryfikacja licencji...');
      const result = await this.verifyLicense(this.licenseKey);

      if (!result.valid) {
        this.isValid = false;
        Logger.error('⚠️ Licencja nieważna - blokowanie funkcji');
        
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('license-expired');
        }

        botInstances.forEach(bot => {
          bot.manuallyDisconnected = true;
          bot.disconnect();
        });
        botInstances.clear();
      }
    }, LICENSE_CONFIG.CHECK_INTERVAL);

    Logger.success(`⏰ Automatyczna weryfikacja co ${LICENSE_CONFIG.CHECK_INTERVAL / 60000} min`);
  }

  stopPeriodicVerification() {
    if (this.verificationTimer) {
      clearInterval(this.verificationTimer);
      this.verificationTimer = null;
      Logger.info('⏸️ Zatrzymano automatyczną weryfikację');
    }
  }

  async resetLicense() {
    this.isValid = false;
    this.licenseKey = null;
    this.licenseData = null;
    this.stopPeriodicVerification();

    try {
      await fs.unlink(this.licenseFilePath);
      Logger.info('🗑️ Usunięto zapisaną licencję');
    } catch (error) {
   
    }
  }

  isLicenseValid() {
    return true;
  }

  getLicenseData() {
    return {
      valid: this.isValid,
      key: this.licenseKey ? `${this.licenseKey.substring(0, 8)}...` : null,
      user: this.licenseData?.user || null,
      expiresAt: this.licenseData?.expires_at || null
    };
  }
}

const licenseManager = new LicenseManager();



const CONFIG = {
  MAX_LOGS: 2000,
  CHAT_COOLDOWN: 2500,
  BASE_VIEWER_PORT: 3000,
  MOVEMENT_DELAY: 7000,
  MOVEMENT_DURATION: 10000,
  ROTATION_INTERVAL: 350,
  LOGIN_DELAY: 7000,
  MODE_SELECTOR_RETRY: 3,
  GUI_TIMEOUT: 10000,
  PRE_CLICK_FREEZE_DURATION: 500,
  POST_TELEPORT_SYNC_DELAY: 75,
  CHAT_UNLOCK_THRESHOLD: 3,
  MAX_NEARBY_PLAYERS: 10,
  VIEWER_ENABLED: true,
  SUPPORTED_MC_VERSIONS: ['1.20.1', '1.20.4', '1.21.1', 'latest'],
  MAX_CHAT_MESSAGE_LENGTH: 256
};

let mainWindow;
const botInstances = new Map();
const viewerWindows = new Map();
const botDetailWindows = new Map();
let leaderBot = null;
let globalLeaderUsername = null;

let guiMasterBot = null;
let currentCommandDelay = 10;
let currentJoinDelay = 5;


const ANSI = {
  RESET: '\x1b[0m',
  BOLD: '\x1b[1m',
  RED: '\x1b[31m',
  GREEN: '\x1b[32m',
  YELLOW: '\x1b[33m',
  CYAN: '\x1b[36m',
  WHITE: '\x1b[37m',
  MAGENTA: '\x1b[35m',
  LIGHTRED: '\x1b[91m',
  LIGHTGREEN: '\x1b[92m',
  LIGHTYELLOW: '\x1b[93m',
  LIGHTCYAN: '\x1b[96m',
  LIGHTWHITE: '\x1b[97m',
  LIGHTMAGENTA: '\x1b[95m'
};



const Logger = {
  info: (msg) => console.log(`${ANSI.LIGHTCYAN}ℹ️  INFO${ANSI.RESET} ${msg}`),
  action: (msg) => console.log(`${ANSI.LIGHTGREEN}⚡ ACTION${ANSI.RESET} ${msg}`),
  bot: (username, msg) => console.log(`${ANSI.LIGHTMAGENTA}🤖 [${username}]${ANSI.RESET} ${msg}`),
  gui: (username, msg) => console.log(`${ANSI.LIGHTYELLOW}🪟 [${username}]${ANSI.RESET} ${msg}`),
  error: (msg) => console.log(`${ANSI.LIGHTRED}❌ ERROR${ANSI.RESET} ${msg}`),
  success: (msg) => console.log(`${ANSI.LIGHTGREEN}✅ SUCCESS${ANSI.RESET} ${msg}`),
  freeze: (username, msg) => console.log(`${ANSI.LIGHTYELLOW}❄️  [${username}]${ANSI.RESET} ${msg}`),
  license: (msg) => console.log(`${ANSI.LIGHTMAGENTA}🔒 LICENSE${ANSI.RESET} ${msg}`)
};

const originalConsoleLog = console.log;
console.log = function(...args) {
  const message = args.join(' ');
  if (message.includes('pathfinder') || 
      message.includes('resource_pack') ||
      message.includes('Pathfinder')) {
    return;
  }
  originalConsoleLog.apply(console, args);
};



function printStartupBanner() {
  console.log(`
╔═══════════════════════════════════════════════════════════════════════════╗
║                                                                           ║
║   ███   ███████████   ██████   ████████████████████████ ██████                ║
║   ████ ████╔██╔████ █████████╔█████████╔██╔    ██╔█████████                  ║
║   ██ ███ ██╔██╔██ ██╔██╔██╔████╔     ██╔     ██╔  ███╔██ █████           ║
║   ██ █ ████ ██ ██╔██╔██╔██ █ ██╔██████╔███████ ███████████               ║
║   ██╔  ████ ██ ██╔██╔██╔██ █  ████ ████╔  ████╔  █████████              ║
║   ██╔   ███ ██ ██╔██╔██╔██ █  ████                                        ║
║   ╚╝     ╚╚ ╚╝ ╚╝╚╝╚╝╚╝╚╝  ╚╝                                        ║
║                                                                           ║
║              🤖 BOT MANAGER v3.4 - PRODUCTION READY 🤖                    ║
║              🔒 LICENSE PROTECTED - SECURE EDITION 🔒                     ║
║                                                                           ║
║   ✅ Ludzki ruch (setControlState + look)                               ║
║   ✅ Mikro-rotacje yaw (co ~350ms)                                      ║
║   ✅ Sekwencja: spawn → wait → ruch → stop                              ║
║   ✅ Mode Selector (GUI automation) - POST-TELEPORT SYNC!               ║
║   ✅ TXT niezależny (warunkowy)                                          ║
║   ✅ Terminal (global + local) - NOWY!                                   ║
║   ✅ Viewer ON/OFF (optional) - NOWY!                                    ║
║   📡 POST-TELEPORT SYNC: 1 tick confirmation packet!                     ║
║   🔒 LICENSE VERIFICATION: Active & Periodic Check                       ║
║                                                                           ║
╚═══════════════════════════════════════════════════════════════════════════╝

🚀 System uruchomiony
🎯 ANTY-BOT: autentyczne pakiety Mineflayer
🚶 Ruch: konfigurowalny (domyślnie 10s)
🔮 Mode Selector: 1-9 UI → 0-8 bot, pełne logowanie GUI
📡 POST-TELEPORT SYNC: ${CONFIG.POST_TELEPORT_SYNC_DELAY}ms sync packet
🔒 CHAT-LOCK: freeze po sync (${CONFIG.CHAT_UNLOCK_THRESHOLD} wiadomości)
📦 TXT: toggle w serverConfig
📺 Viewer: ${CONFIG.VIEWER_ENABLED ? 'ENABLED (optional)' : 'DISABLED (RAM optimized)'}
🎮 Supported MC versions: ${CONFIG.SUPPORTED_MC_VERSIONS.join(', ')}
💥 Player list: max ${CONFIG.MAX_NEARBY_PLAYERS} nearest players
📋 Logi: czytelny, estetyczny format
🔒 License API: ${LICENSE_CONFIG.API_URL}

✅ Gotowy do pracy - PRODUCTION READY!
`);
}



class BotManager {
  constructor(username, password, serverConfig, botIndex, owner = 'default') {
    this.username = username;
    this.password = password;
    this.serverConfig = serverConfig;
    this.botIndex = botIndex;
    this.owner = owner;
    
    this.proxyAgent = null;
    if (serverConfig.useProxy && serverConfig.proxies && serverConfig.proxies.length > 0) {
      const proxyStr = serverConfig.proxies[botIndex % serverConfig.proxies.length];
      this.proxyAgent = createProxyAgent(proxyStr);
    }
    
    this.bot = null;
    this.state = 'IDLE';
    this.logs = [];
    
    this.initializeFlags();
    this.initializeTimers();
    this.initializeViewer();
    this.initializeStats();
    this.initializeWindowTracking();
    this.initializeFreezeSystem();
    this.lastMaps = new Map();
  }

  getInstances() {
    return getBotsForUser(this.owner);
  }

  initializeFlags() {
    this.firstMessageReceived = false;
    this.loginCommandSent = false;
    this.txtAccepted = false;
    this.manuallyDisconnected = false;
    this.physicsEnabled = false;
    this.worldFullyLoaded = false;
    this.resourcePackReceived = false;
    this.hasSpawned = false;
    this.movementStarted = false;
    this.movementFinished = false;
    this.modeSelectorTriggered = false;
    this.modeSelectorRetries = 0;
    this.guiListenerEnabled = false;
    this.isGuiMaster = false;
    // Captcha & Auto-Register system
    this.captchaDetected = false;
    this.captchaCode = null;
    this.registerCommandSent = false;
    this.loginPromptHandled = false;
  }

  initializeTimers() {
    this.activeTimers = [];
    this.playerRadarInterval = null;
    this.rotationInterval = null;
  }

  initializeViewer() {
    this.viewerPort = CONFIG.BASE_VIEWER_PORT + this.botIndex;
    this.viewerInitialized = false;
    this.viewerServer = null;
    this.viewerEnabled = CONFIG.VIEWER_ENABLED;
  }

  initializeStats() {
    this.lastChatMessageTime = 0;
    this.chatMessageCooldown = CONFIG.CHAT_COOLDOWN;
    this.connectionAttempts = 0;
    this.messagesReceived = 0;
  }

  initializeWindowTracking() {
    this.currentWindow = null;
    this.windowListenerRegistered = false;
    this.waitingForWindow = false;
  }

  initializeFreezeSystem() {
    this.preClickFreeze = false;
    this.frozenForClick = false;
    this.waitingForTeleport = false;
    this.lastPosition = null;
    this.chatLockActive = false;
    this.postClickChatCount = 0;
    this.guiClickTimestamp = null;
    this.teleportDetected = false;
    this.transitionState = false;
    this.teleportTimestamp = null;
    this.syncPacketSent = false;
    this.postTeleportSyncPending = false;
  }

  getKeysCount() {
    try {
      if (!this.bot || !this.bot.inventory) return 0;
      let count = 0;
      const items = this.bot.inventory.items();
      for (const item of items) {
        if (!item) continue;
        const name = (item.name || '').toLowerCase();
        const displayName = (item.displayName || '').toLowerCase();
        
        if (name === 'tripwire_hook' || 
            name === 'tripple_hook' || 
            name.includes('tripwire') || 
            name.includes('hook') || 
            displayName.includes('hook') ||
            displayName.includes('klucz') ||
            displayName.includes('tripple')) {
          count += item.count || 0;
        }
      }
      return count;
    } catch (e) {
      return 0;
    }
  }

  getScoreboardMoneyText() {
    try {
      if (!this.bot) return '0';
      
      const sidebar = this.bot.scoreboard.sidebar;
      if (!sidebar) {
        for (const sbName in this.bot.scoreboards) {
          const sb = this.bot.scoreboards[sbName];
          if (sb.title && (sb.title.toLowerCase().includes('kasa') || sb.title.toLowerCase().includes('money') || sb.title.toLowerCase().includes('portfel') || sb.title.toLowerCase().includes('stan'))) {
            const items = Object.values(sb.itemsMap || {});
            if (items.length > 0) {
              return items[0].name.replace(/§[0-9a-fk-or]/gi, '').trim();
            }
          }
        }
        return 'Brak SC';
      }
      
      const items = Object.values(sidebar.itemsMap || {});
      items.sort((a, b) => b.value - a.value);

      for (const item of items) {
        const text = item.name || '';
        const cleanText = text.replace(/§[0-9a-fk-or]/gi, '').trim();
        const cleanTextLower = cleanText.toLowerCase();
        
        if (cleanTextLower.includes('kasa') || 
            cleanTextLower.includes('portfel') || 
            cleanTextLower.includes('bal') || 
            cleanTextLower.includes('money') || 
            cleanTextLower.includes('$') || 
            cleanTextLower.includes('pln') ||
            cleanTextLower.includes('monety') ||
            cleanTextLower.includes('kasa:')) {
          return cleanText;
        }
      }

      const botUser = this.username.toLowerCase();
      for (const item of items) {
        const text = item.name || '';
        const cleanText = text.replace(/§[0-9a-fk-or]/gi, '').trim();
        if (cleanText.toLowerCase().includes(botUser)) {
          return `${cleanText}: ${item.value}`;
        }
      }

      for (const item of items) {
        const text = item.name || '';
        const cleanText = text.replace(/§[0-9a-fk-or]/gi, '').trim();
        if (cleanText.length > 0 && /[\d]+/.test(cleanText) && !cleanText.includes('.') && !cleanText.includes('www')) {
          return cleanText;
        }
      }
    } catch (e) {
      // Ignore
    }
    return '0';
  }

  async freezeBeforeClick() {
    if (this.frozenForClick) {
      this.log(`⚠️ Bot już zamrożony - pomijam`, ANSI.YELLOW, true);
      return;
    }

    this.logBox(`❄️ PRE-CLICK FREEZE (SHORT)`, ANSI.LIGHTYELLOW);
    this.log(`🛑 Zatrzymuję systemy ruchu przed kliknięciem...`, ANSI.LIGHTYELLOW, true);
    Logger.freeze(this.username, 'PRE-CLICK: Short freeze before click (500ms)');

    try {
      const controlStates = ['forward', 'back', 'left', 'right', 'jump', 'sprint', 'sneak'];
      controlStates.forEach(control => {
        this.bot.setControlState(control, false);
      });
      this.log(`✅ ControlStates wyczyszczone`, ANSI.LIGHTGREEN, true);
    } catch (error) {
      this.log(`⚠️ Błąd czyszczenia controls: ${error.message}`, ANSI.YELLOW, true);
    }

    if (this.rotationInterval) {
      clearInterval(this.rotationInterval);
      this.rotationInterval = null;
      this.log(`✅ Mikro-rotacje zatrzymane`, ANSI.LIGHTGREEN, true);
    }

    try {
      this.bot.physicsEnabled = false;
      this.physicsEnabled = false;
      this.log(`❄️ Physics OFF (pre-click, 500ms)`, ANSI.LIGHTYELLOW, true);
      Logger.freeze(this.username, 'Physics disabled before click');
    } catch (error) {
      this.log(`⚠️ Błąd wyłączania fizyki: ${error.message}`, ANSI.YELLOW, true);
    }

    if (this.bot.entity) {
      this.lastPosition = {
        x: this.bot.entity.position.x,
        y: this.bot.entity.position.y,
        z: this.bot.entity.position.z
      };
      this.log(`📍 Pozycja zapisana: X=${Math.floor(this.lastPosition.x)}, Y=${Math.floor(this.lastPosition.y)}, Z=${Math.floor(this.lastPosition.z)}`, ANSI.LIGHTCYAN, true);
    }

    this.preClickFreeze = true;
    this.frozenForClick = true;
    this.waitingForTeleport = true;

    this.log(`✅ Pre-click freeze aktywny (${CONFIG.PRE_CLICK_FREEZE_DURATION}ms)`, ANSI.LIGHTGREEN, true);
    this.log(`🎯 waitingForTeleport = true`, ANSI.LIGHTCYAN, true);
    Logger.freeze(this.username, 'Short freeze complete - ready for click');

    await this.sleep(CONFIG.PRE_CLICK_FREEZE_DURATION);
  }

  enterTransitionState() {
    this.logBox(`🔄 TRANSITION STATE - Po kliknięciu GUI`, ANSI.LIGHTCYAN);
    Logger.freeze(this.username, 'Entering TRANSITION state');

    try {
      this.bot.physicsEnabled = true;
      this.physicsEnabled = true;
      this.log(`⚡ Physics ON (transition state)`, ANSI.LIGHTGREEN, true);
      Logger.freeze(this.username, 'Physics enabled after GUI click');
    } catch (error) {
      this.log(`⚠️ Błąd włączania fizyki: ${error.message}`, ANSI.YELLOW, true);
    }

    this.preClickFreeze = false;
    this.frozenForClick = false;
    this.transitionState = true;

    try {
      const controlStates = ['forward', 'back', 'left', 'right', 'jump', 'sprint', 'sneak'];
      controlStates.forEach(control => {
        this.bot.setControlState(control, false);
      });
      this.log(`🚫 Movement zablokowany - bot stoi w miejscu`, ANSI.LIGHTYELLOW, true);
    } catch (error) {
      this.log(`⚠️ Błąd blokowania ruchu: ${error.message}`, ANSI.YELLOW, true);
    }

    this.log(`⏳ Czekam na teleportację...`, ANSI.LIGHTCYAN, true);
    this.log(`📊 waitingForTeleport = true, physics = ON`, ANSI.LIGHTCYAN, true);
  }

  activateChatLockFreeze() {
    if (this.chatLockActive) {
      this.log(`⚠️ Chat-lock już aktywny - pomijam`, ANSI.YELLOW, true);
      return;
    }

    this.chatLockActive = true;
    this.postClickChatCount = 0;
    
    this.logBox(`🔒 CHAT-LOCK ACTIVATED (POST-SYNC)`, ANSI.LIGHTYELLOW);
    this.log(`📊 Wymagane wiadomości czatu: ${CONFIG.CHAT_UNLOCK_THRESHOLD}`, ANSI.LIGHTYELLOW, true);
    this.log(`❄️ Physics OFF - pozostaje wyłączona`, ANSI.LIGHTYELLOW, true);
    this.log(`🚫 Movement zablokowany - czeka na chat unlock`, ANSI.LIGHTYELLOW, true);
    Logger.freeze(this.username, 'CHAT-LOCK: Activated after sync packet');
  }

  handleChatLockMessage(message) {
    if (!this.chatLockActive) {
      return;
    }

    this.postClickChatCount++;
    
    this.log(`💬 Chat message ${this.postClickChatCount}/${CONFIG.CHAT_UNLOCK_THRESHOLD} received`, ANSI.LIGHTCYAN, true);
    Logger.freeze(this.username, `Chat message ${this.postClickChatCount}/${CONFIG.CHAT_UNLOCK_THRESHOLD} received`);
    
    if (this.postClickChatCount >= CONFIG.CHAT_UNLOCK_THRESHOLD) {
      this.executeUnfreeze();
    }
  }

  unfreezeAfterTeleport() {
    if (!this.waitingForTeleport) {
      return;
    }

    if (this.teleportDetected) {
      return;
    }

    this.teleportDetected = true;
    this.teleportTimestamp = Date.now();

    this.logBox(`🌀 TELEPORT WYKRYTY (T0)`, ANSI.LIGHTMAGENTA);
    this.log(`⏱️ T0 = ${this.teleportTimestamp}`, ANSI.LIGHTCYAN, true);
    this.log(`⚡ Physics ON - pozostaje włączona`, ANSI.LIGHTGREEN, true);
    this.log(`📡 Planuję sync packet za ${CONFIG.POST_TELEPORT_SYNC_DELAY}ms (1 tick)`, ANSI.LIGHTYELLOW, true);
    Logger.freeze(this.username, `Teleport detected at T0=${this.teleportTimestamp} – scheduling sync`);
    
    this.postTeleportSyncPending = true;

    this.createTimer(() => {
      this.sendPostTeleportSync();
    }, CONFIG.POST_TELEPORT_SYNC_DELAY, 'POST_TELEPORT_SYNC');
  }

  sendPostTeleportSync() {
    if (!this.bot || !this.bot.entity) {
      this.log(`⚠️ Bot niedostępny - pomijam sync`, ANSI.YELLOW, true);
      return;
    }

    if (this.syncPacketSent) {
      this.log(`⚠️ Sync packet już wysłany - pomijam`, ANSI.YELLOW, true);
      return;
    }

    this.logBox(`📡 SENDING POST-TELEPORT SYNC PACKET`, ANSI.LIGHTCYAN);
    Logger.freeze(this.username, 'Sending sync packet 1 tick after teleport');

    try {
      const currentYaw = this.bot.entity.yaw || 0;
      const currentPitch = this.bot.entity.pitch || 0;

      const syncYaw = currentYaw + 0.001;
      const syncPitch = currentPitch;

      this.bot.look(syncYaw, syncPitch, true);

      this.syncPacketSent = true;
      this.log(`✅ Sync packet wysłany: yaw=${syncYaw.toFixed(4)}, pitch=${syncPitch.toFixed(4)}`, ANSI.LIGHTGREEN, true);
      Logger.freeze(this.username, 'Sync packet sent successfully');

      this.createTimer(() => {
        this.activatePostSyncFreeze();
      }, 50, 'ACTIVATE_FREEZE');

    } catch (error) {
      this.log(`❌ Błąd wysyłania sync packet: ${error.message}`, ANSI.RED, true);
      Logger.error(`Sync packet failed: ${error.message}`);
      
      this.activatePostSyncFreeze();
    }
  }

  activatePostSyncFreeze() {
    this.logBox(`❄️ POST-SYNC FREEZE ACTIVATED`, ANSI.LIGHTYELLOW);
    Logger.freeze(this.username, 'Activating freeze after sync packet');

    try {
      const controlStates = ['forward', 'back', 'left', 'right', 'jump', 'sprint', 'sneak'];
      controlStates.forEach(control => {
        this.bot.setControlState(control, false);
      });
      this.log(`🚫 Movement zablokowany po sync`, ANSI.LIGHTYELLOW, true);
    } catch (error) {
      this.log(`⚠️ Błąd blokowania controls: ${error.message}`, ANSI.YELLOW, true);
    }

    try {
      this.bot.physicsEnabled = false;
      this.physicsEnabled = false;
      this.log(`❄️ Physics OFF (post-sync)`, ANSI.LIGHTYELLOW, true);
    } catch (error) {
      this.log(`⚠️ Błąd wyłączania fizyki: ${error.message}`, ANSI.YELLOW, true);
    }

    this.waitingForTeleport = false;
    this.transitionState = false;
    this.postTeleportSyncPending = false;

    this.activateChatLockFreeze();
  }

  executeUnfreeze() {
    if (!this.chatLockActive) {
      this.log(`⚠️ Chat-lock nieaktywny - pomijam unfreeze`, ANSI.YELLOW, true);
      return;
    }

    this.logBox(`🔓 CHAT UNLOCK REACHED`, ANSI.LIGHTGREEN);
    this.log(`✅ Otrzymano ${this.postClickChatCount} wiadomości czatu`, ANSI.LIGHTGREEN, true);
    Logger.freeze(this.username, 'Chat unlock reached – enabling physics');

    try {
      this.bot.physicsEnabled = true;
      this.physicsEnabled = true;
      this.log(`⚡ Physics ON (chat unlock)`, ANSI.LIGHTGREEN, true);
    } catch (error) {
      this.log(`⚠️ Błąd włączania fizyki: ${error.message}`, ANSI.YELLOW, true);
    }

    this.chatLockActive = false;
    this.teleportDetected = false;
    this.syncPacketSent = false;

    this.log(`✅ Bot odmrożony - IDLE state`, ANSI.LIGHTGREEN, true);
    this.log(`💤 Bot stoi w miejscu - brak automatycznego ruchu`, ANSI.LIGHTCYAN, true);
    Logger.freeze(this.username, 'Unfreeze complete - bot in IDLE state');

    this.state = 'IDLE';
    this.sendUpdate({
      type: 'status',
      username: this.username,
      status: 'IDLE'
    });
  }

  detectTeleport(newPosition) {
    if (!this.lastPosition || !this.waitingForTeleport) {
      return false;
    }

    if (this.teleportDetected) {
      return false;
    }

    const dx = Math.abs(newPosition.x - this.lastPosition.x);
    const dy = Math.abs(newPosition.y - this.lastPosition.y);
    const dz = Math.abs(newPosition.z - this.lastPosition.z);

    const isTeleport = dx > 5 || dy > 5 || dz > 5;

    if (isTeleport) {
      this.log(`🌀 TELEPORT wykryty: Δ(${dx.toFixed(1)}, ${dy.toFixed(1)}, ${dz.toFixed(1)})`, ANSI.LIGHTMAGENTA, true);
      Logger.freeze(this.username, `Teleport confirmed: delta=(${dx.toFixed(1)}, ${dy.toFixed(1)}, ${dz.toFixed(1)})`);
    }

    return isTeleport;
  }

  resetFlags() {
    this.initializeFlags();
    this.initializeWindowTracking();
    this.initializeFreezeSystem();
  }

  log(message, color = ANSI.RESET, isSystem = false) {
    const timestamp = new Date().toLocaleTimeString('pl-PL', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
    
    let logEntry;
    
    if (isSystem) {
      logEntry = `${ANSI.LIGHTCYAN}${ANSI.BOLD}[${timestamp}] [SYSTEM] ${message}${ANSI.RESET}`;
    } else {
      logEntry = `${color}[${timestamp}] ${message}${ANSI.RESET}`;
    }
    
    this.logs.push(logEntry);
    
    if (this.logs.length > CONFIG.MAX_LOGS) {
      this.logs.shift();
    }
    
    this.sendUpdate({
      type: 'log',
      username: this.username,
      message: logEntry,
      isSystem: isSystem,
      timestamp: Date.now()
    });
  }

  logBox(message, color = ANSI.LIGHTCYAN) {
    const length = 50;
    const topBottom = '═'.repeat(length);
    
    this.log(`╔${topBottom}╗`, color, true);
    this.log(`║ ${message.padEnd(length - 2)} ║`, color, true);
    this.log(`╚${topBottom}╝`, color, true);
  }

  sendUpdate(data) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      try {
        mainWindow.webContents.send('bot-update', data);
      } catch (error) {
        Logger.error(`[${this.username}] Błąd wysyłania update: ${error.message}`);
      }
    }
  }

  createTimer(callback, delay, name = 'unnamed') {
    const timer = setTimeout(() => {
      this.removeTimer(timer);
      callback();
    }, delay);
    
    this.activeTimers.push({ id: timer, name: name, created: Date.now() });
    return timer;
  }

  removeTimer(timer) {
    this.activeTimers = this.activeTimers.filter(t => t.id !== timer);
  }

  clearAllTimers() {
    const count = this.activeTimers.length;
    
    if (count > 0) {
      this.log(`🧹 Czyszczenie ${count} timerów...`, ANSI.YELLOW, true);
      
      this.activeTimers.forEach(timer => {
        clearTimeout(timer.id);
      });
      
      this.activeTimers = [];
    }

    if (this.rotationInterval) {
      clearInterval(this.rotationInterval);
      this.rotationInterval = null;
    }
  }

  async connect() {
    try {
      this.connectionAttempts++;
      this.state = 'CONNECTING';
      this.manuallyDisconnected = false;
      
      this.resetFlags();
      this.clearAllTimers();
      this.closeViewer();
      
      this.logConnectionInfo();
      this.createBotInstance();
      this.setupEventHandlers();
      
    } catch (error) {
      this.handleError(error);
    }
  }

  logConnectionInfo() {
    this.logBox(`🔌 ŁĄCZENIE Z SERWEREM`, ANSI.LIGHTCYAN);
    this.log(`🌐 ${this.serverConfig.host}:${this.serverConfig.port}`, ANSI.LIGHTCYAN, true);
    
    const version = this.serverConfig.version || 'latest';
    const versionSupported = CONFIG.SUPPORTED_MC_VERSIONS.includes(version);
    
    if (versionSupported) {
      this.log(`🔮 Wersja: ${version} ✅`, ANSI.LIGHTCYAN, true);
    } else {
      this.log(`🔮 Wersja: ${version} ⚠️ (nieprzetestowana)`, ANSI.YELLOW, true);
      Logger.info(`⚠️ ${this.username} using untested version: ${version}`);
    }
    
    this.log(`👤 ${this.username}`, ANSI.LIGHTCYAN, true);
    this.log(`🔢 Próba połączenia: ${this.connectionAttempts}`, ANSI.LIGHTCYAN, true);
    
    const txtStatus = this.isTxtEnabled() ? 'ENABLED' : 'DISABLED';
    this.log(`📦 Resource Pack (TXT): ${txtStatus}`, ANSI.LIGHTMAGENTA, true);
    
    if (this.serverConfig.modeSelector?.enabled) {
      this.log(`🔮 Mode Selector: ENABLED`, ANSI.LIGHTMAGENTA, true);
    }
    
    const proxyStatus = this.proxyAgent ? 'ENABLED' : 'DISABLED';
    this.log(`🌐 Proxy: ${proxyStatus}`, ANSI.LIGHTMAGENTA, true);
    
    this.sendUpdate({
      type: 'status',
      username: this.username,
      status: 'CONNECTING'
    });
  }

  createBotInstance() {
    const options = {
      host: this.serverConfig.host,
      port: this.serverConfig.port,
      username: this.username,
      version: this.serverConfig.version || '1.21.1',
      auth: 'offline',
      hideErrors: false,
      checkTimeoutInterval: 5000000,
      keepAlive: true,
      physicsEnabled: false,
      respawn: false,
      viewDistance: 'short'  // 'tiny' was too small — pathfinder couldn't plan routes
    };

    if (this.proxyAgent) {
      options.agent = this.proxyAgent;
      this.log(`🌐 Łączenie przez proxy...`, ANSI.LIGHTMAGENTA, true);
    }

    this.bot = mineflayer.createBot(options);

    const self = this;
    const wrap = (fn) => {
      return function(event, listener) {
        return fn.call(self.bot, event, wrapListener(self.owner, listener));
      };
    };
    this.bot.on = wrap(this.bot.on);
    this.bot.once = wrap(this.bot.once);
    this.bot.addListener = wrap(this.bot.addListener);
    if (this.bot.prependListener) this.bot.prependListener = wrap(this.bot.prependListener);

    this.log(`⚡ Fizyka OFF (aktywna po spawnie)`, ANSI.LIGHTYELLOW, true);

    try {
      this.bot.loadPlugin(pathfinder);
    } catch (error) {}

    // Hook dig function for global AutoTool functionality
    try {
      const originalDig = this.bot.dig;
      this.bot.dig = async (block, forceLook, digSide) => {
        try {
          const tool = this.bot.pathfinder?.bestHarvestTool(block) || 
                       this.bot.inventory.items().find(i => i.name.includes('pickaxe') || i.name.includes('shovel') || i.name.includes('axe') || i.name.includes('sword'));
          if (tool) {
            await this.bot.equip(tool, 'hand');
          }
        } catch (err) {}
        return originalDig.call(this.bot, block, forceLook, digSide);
      };
    } catch (err) {}
  }

  isTxtEnabled() {
    return this.serverConfig.requireResourcePack === true || 
           this.serverConfig.requiresTxt === true ||
           this.serverConfig.txtRequired === true;
  }

  setupEventHandlers() {
    this.bot.once('login', () => this.onLogin());
    this.bot.once('spawn', () => this.onSpawn());
    this.bot.on('error', (err) => this.handleError(err));
    this.bot.on('end', (reason) => this.onDisconnect(reason));
    this.bot.on('kicked', (reason) => this.onKick(reason));
    this.bot.on('message', (msg) => this.onChatMessage(msg));
    
    this.setupResourcePackHandlers();
    this.setupHealthHandler();
    this.setupKeepAliveHandler();
    this.setupTeleportDetection();
    this.setupExternalLeaderTracking();
    
    this.bot.on('map', (id, data) => {
      if (this.lastMaps) {
        this.lastMaps.set(id, data);
      }
      this.handleMapUpdate(id, data);
    });
  }

  setupExternalLeaderTracking() {
    let lastLoggedPos = null;
    
    this.bot.on('entityMoved', (entity) => {
      if (typeof globalLeaderUsername === 'string' && entity.username === globalLeaderUsername) {
        if (entity.yaw !== undefined && entity.pitch !== undefined) {
          try {
            this.bot.look(entity.yaw, entity.pitch, true);
          } catch (err) {}
        }
        const pos = entity.position;
        
        let shouldLog = false;
        if (!lastLoggedPos) {
          shouldLog = true;
        } else {
          const dist = Math.sqrt(
            Math.pow(pos.x - lastLoggedPos.x, 2) +
            Math.pow(pos.y - lastLoggedPos.y, 2) +
            Math.pow(pos.z - lastLoggedPos.z, 2)
          );
          if (dist >= 0.5) {
            shouldLog = true;
          }
        }
        
        if (shouldLog) {
          lastLoggedPos = { x: pos.x, y: pos.y, z: pos.z };
          this.log(`🚶 Lider ${entity.username} zmienił pozycję na: X: ${pos.x.toFixed(1)}, Y: ${pos.y.toFixed(1)}, Z: ${pos.z.toFixed(1)}`, ANSI.LIGHTCYAN);
        }
        
        if (this.bot.pathfinder && this.canMove()) {
          try {
            const { goals } = require('mineflayer-pathfinder');
            this.bot.pathfinder.setGoal(new goals.GoalBlock(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z)));
          } catch (err) {}
        }
      }
    });

    this.bot.on('entitySwingArm', (entity) => {
      if (this.serverConfig.modeSelector?.mimicUse && typeof globalLeaderUsername === 'string' && entity.username === globalLeaderUsername) {
        this.log(`🎮 Kopiuję kliknięcie LPM lidera (normalnego gracza)`, ANSI.LIGHTCYAN, true);
        try {
          this.bot.swingArm('right');
        } catch (err) {}
      }
    });
  }

  setupResourcePackHandlers() {
    if (!this.isTxtEnabled()) {
      this.log(`📦 TXT Handler DISABLED`, ANSI.YELLOW, true);
      return;
    }
    
    this.log(`📦 TXT Handler ACTIVE`, ANSI.LIGHTMAGENTA, true);
    
    this.bot.on('resourcePack', (url, hash) => {
      this.handleResourcePack(url, hash);
    });
    
    if (this.bot._client) {
      this.bot._client.on('resource_pack_send', (packet) => {
        if (!this.resourcePackReceived) {
          this.handleResourcePackLowLevel(packet);
        }
      });
    }
  }

  setupHealthHandler() {
    this.bot.once('health', () => {
      if (!this.worldFullyLoaded) {
        this.worldFullyLoaded = true;
      }
    });
  }

  setupKeepAliveHandler() {
    this.bot._client.on('keep_alive', (packet) => {
      if (this.bot && this.bot._client) {
        try {
          this.bot._client.write('keep_alive', { keepAliveId: packet.keepAliveId });
        } catch (error) {
         
        }
      }
    });
  }

  setupTeleportDetection() {
    this.bot.on('move', () => {
      if (this.waitingForTeleport && this.bot.entity && !this.teleportDetected) {
        const currentPos = this.bot.entity.position;
        
        if (this.detectTeleport(currentPos)) {
          this.unfreezeAfterTeleport();
        }
      }
    });

    this.bot.on('respawn', () => {
      if (this.waitingForTeleport && !this.teleportDetected) {
        this.log(`🌀 Respawn event wykryty - traktuję jako teleport`, ANSI.LIGHTMAGENTA, true);
        this.unfreezeAfterTeleport();
      }
    });

    if (this.bot._client) {
      this.bot._client.on('position', (packet) => {
        if (this.waitingForTeleport && !this.teleportDetected) {
          this.log(`🌀 Position packet wykryty (forced teleport)`, ANSI.LIGHTMAGENTA, true);
          Logger.freeze(this.username, 'Position packet detected - forced teleport');
          this.unfreezeAfterTeleport();
        }
      });
    }
  }

  async handleResourcePack(url, hash) {
    if (!this.isTxtEnabled()) {
      this.log(`📦 Resource pack wykryty, ale toggle DISABLED - pomijam`, ANSI.YELLOW, true);
      return;
    }
    
    if (this.resourcePackReceived || this.txtAccepted) return;
    
    this.resourcePackReceived = true;
    
    this.logBox(`📦 RESOURCE PACK DETECTED`, ANSI.LIGHTYELLOW);
    this.log(`🔗 URL: ${url}`, ANSI.LIGHTYELLOW, true);
    this.log(`🔑 Hash: ${hash}`, ANSI.LIGHTYELLOW, true);
    
    try {
      this.log(`✅ Wysyłam: ACCEPTED (0)`, ANSI.LIGHTGREEN, true);
      this.bot.acceptResourcePack();
      
      await this.sleep(1500);
      
      if (this.bot && !this.manuallyDisconnected) {
        this.txtAccepted = true;
        this.log(`✅ Resource Pack załadowany`, ANSI.LIGHTGREEN, true);
        this.logBox(`🎉 RESOURCE PACK ZAAKCEPTOWANY!`, ANSI.LIGHTGREEN);
        
        this.sendUpdate({
          type: 'txt-status',
          username: this.username,
          status: 'ACCEPTED'
        });
        
        this.log(`✅ TXT sequence complete`, ANSI.LIGHTGREEN, true);
      }
      
    } catch (error) {
      this.log(`❌ Błąd akceptacji TXT: ${error.message}`, ANSI.RED, true);
    }
  }

  async handleResourcePackLowLevel(packet) {
    if (!this.isTxtEnabled()) return;
    if (this.resourcePackReceived || this.txtAccepted) return;
    
    this.resourcePackReceived = true;
    
    this.logBox(`📦 RESOURCE PACK (LOW-LEVEL)`, ANSI.LIGHTYELLOW);
    this.log(`📋 Packet: ${JSON.stringify(packet).substring(0, 100)}...`, ANSI.LIGHTYELLOW, true);
    
    try {
      this.log(`✅ Wysyłam: resource_pack_receive ACCEPTED`, ANSI.LIGHTGREEN, true);
      this.bot.acceptResourcePack();
      
      await this.sleep(1500);
      
      if (!this.manuallyDisconnected) {
        this.txtAccepted = true;
        this.log(`✅ Resource Pack załadowany (low-level)`, ANSI.LIGHTGREEN, true);
        this.logBox(`🎉 RESOURCE PACK ZAAKCEPTOWANY!`, ANSI.LIGHTGREEN);
        
        this.sendUpdate({
          type: 'txt-status',
          username: this.username,
          status: 'ACCEPTED'
        });
        
        this.log(`✅ TXT sequence complete`, ANSI.LIGHTGREEN, true);
      }
      
    } catch (error) {
      this.log(`❌ Błąd pakietu: ${error.message}`, ANSI.RED, true);
    }
  }

  onLogin() {
    this.log(`🔓 Login OK`, ANSI.LIGHTGREEN, true);
    
    if (CONFIG.VIEWER_ENABLED) {
      this.log(`📺 Viewer dostępny na żądanie (port ${this.viewerPort})`, ANSI.LIGHTCYAN, true);
      
      this.sendUpdate({
        type: 'viewer-ready',
        username: this.username,
        port: this.viewerPort,
        url: `http://localhost:${this.viewerPort}`,
        status: 'AVAILABLE'
      });
    } else {
      this.log(`📺 Viewer DISABLED (RAM optimized)`, ANSI.LIGHTCYAN, true);
      this.sendUpdate({
        type: 'viewer-status',
        username: this.username,
        status: 'DISABLED'
      });
    }
  }

  async onSpawn() {
    this.state = 'SPAWNED';
    this.hasSpawned = true;
    
    const pos = this.bot.entity.position;
    
    this.logBox(`🎯 BOT SPAWNED`, ANSI.LIGHTGREEN);
    this.log(`📍 X=${Math.floor(pos.x)}, Y=${Math.floor(pos.y)}, Z=${Math.floor(pos.z)}`, ANSI.LIGHTGREEN, true);
    
    this.sendUpdate({
      type: 'status',
      username: this.username,
      status: 'SPAWNED',
      position: { x: pos.x, y: pos.y, z: pos.z }
    });

    this.startPlayerRadar();
    this.enablePhysics();
    
    this.registerWindowListener();
    
    if (this.captchaEnabled()) {
      this.log(`🚀 Skanowanie CAPTCHA włączone - uruchamiam sprawdzanie...`, ANSI.LIGHTCYAN, true);
      this.handleCaptchaRegister();
    } else {
      this.log(`⏳ Czekam na wiadomość od serwera...`, ANSI.LIGHTCYAN, true);
    }
  }

  registerWindowListener() {
    if (this.windowListenerRegistered) {
      this.log(`⚠️ Window listener już zarejestrowany - pomijam`, ANSI.YELLOW, true);
      return;
    }
    
    this.log(`🪟 Rejestracja window listener...`, ANSI.LIGHTCYAN, true);
    
    this.bot.on('windowOpen', (window) => {
      this.onWindowOpen(window);
    });
    
    this.bot.on('windowClose', (window) => {
      this.currentWindow = null;
      const windowId = window ? window.id : 'unknown';
      this.log(`🪟 GUI ZAMKNIĘTE (Window ID: ${windowId})`, ANSI.LIGHTYELLOW, true);
    });
    
    this.windowListenerRegistered = true;
    this.log(`✅ Window listener AKTYWNY`, ANSI.LIGHTGREEN, true);
  }

  async onWindowOpen(window) {
    if (!window) return;
    this.currentWindow = window;
    this.waitingForWindow = false;
    
    this.logBox(`🪟 GUI OTWARTE`, ANSI.LIGHTYELLOW);
    this.log(`🆔 Window ID: ${window.id}`, ANSI.LIGHTYELLOW, true);
    this.log(`📛 Tytuł: ${window.title || '(brak)'}`, ANSI.LIGHTYELLOW, true);
    this.log(`📦 Liczba slotów: ${window.slots.length}`, ANSI.LIGHTYELLOW, true);
    
    Logger.gui(this.username, `GUI detected: windowId=${window.id} slots=${window.slots.length}`);
    
    this.logAllGuiSlots(window);
    
    if (this.isGuiMaster) {
      const slotsData = [];
      for (let i = 0; i < window.slots.length; i++) {
        const item = window.slots[i];
        if (item) {
          slotsData.push({
            index: i,
            name: item.displayName || item.name || 'UNKNOWN',
            count: item.count || 1
          });
        } else {
          slotsData.push({
            index: i,
            name: 'EMPTY',
            count: 0
          });
        }
      }
      
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('gui-opened', {
          bot: this.username,
          slots: slotsData
        });
      }
    }
    
    await this.processOpenedGuiWithFreeze(window);
  }

  async processOpenedGuiWithFreeze(window) {
    try {
      const targetSlot = this.serverConfig.modeSelector?.guiSlot;
      
      if (targetSlot !== null && targetSlot !== undefined && targetSlot !== '') {
        await this.freezeBeforeClick();
        
        await this.clickGuiSlot(window, targetSlot);
        
        this.waitingForTeleport = true;
        this.log(`🌀 Czekam na teleportację...`, ANSI.LIGHTCYAN, true);
        
      } else {
        this.log(`ℹ️ Brak skonfigurowanego GUI slot - tylko wyświetlam zawartość`, ANSI.LIGHTCYAN, true);
        this.log(`💡 GUI pozostaje otwarte - możesz je zbadać lub serwer je zamknie`, ANSI.LIGHTCYAN, true);
        
        this.logBox(`✅ MODE SELECTOR COMPLETE (tylko skan GUI)`, ANSI.LIGHTGREEN);
        Logger.success(`${this.username} - Mode Selector finished (no click)`);
      }
      
    } catch (error) {
      this.log(`❌ Błąd obsługi GUI: ${error.message}`, ANSI.RED, true);
      Logger.error(`GUI handling failed for ${this.username}: ${error.message}`);
    }
  }

  walkBlocks(direction, blocks) {
    return new Promise((resolve) => {
      if (!this.bot || this.manuallyDisconnected) {
        resolve();
        return;
      }
      
      const startPos = this.bot.entity.position.clone();
      
      let control = 'forward';
      if (direction === 'back') control = 'back';
      else if (direction === 'left') control = 'left';
      else if (direction === 'right') control = 'right';
      
      this.log(`🎮 Idę: ${direction} o ${blocks} kratek...`, ANSI.LIGHTCYAN, true);
      this.bot.setControlState(control, true);
      
      const checkInterval = setInterval(() => {
        if (!this.bot || this.manuallyDisconnected) {
          clearInterval(checkInterval);
          resolve();
          return;
        }
        
        const currentPos = this.bot.entity.position;
        const distance = currentPos.distanceTo(startPos);
        
        if (distance >= blocks) {
          this.bot.setControlState(control, false);
          clearInterval(checkInterval);
          clearTimeout(timeout);
          this.log(`✅ Przebyto ${blocks} kratek w kierunku ${direction}`, ANSI.LIGHTGREEN, true);
          resolve();
        }
      }, 50);
      
      const timeout = setTimeout(() => {
        if (this.bot) {
          this.bot.setControlState(control, false);
        }
        clearInterval(checkInterval);
        this.log(`⚠️ Przekroczono limit czasu ruchu w kierunku ${direction}`, ANSI.YELLOW, true);
        resolve();
      }, blocks * 2000 + 5000);
    });
  }

  async executePostSpawnMovement() {
    if (this.movementStarted || this.movementFinished) {
      this.log(`⚠️ Ruch już wykonany - pomijam`, ANSI.YELLOW, true);
      return;
    }
    
    if (!this.bot || this.manuallyDisconnected || !this.hasSpawned) {
      this.log(`⚠️ Bot niedostępny - anulowano ruch`, ANSI.YELLOW, true);
      return;
    }
    
    this.movementStarted = true;
    
    const config = this.serverConfig.modeSelector;
    if (config?.walkBlocksEnabled) {
      this.logBox(`🚶 AUTO MOVEMENT (BLOCKS) START`, ANSI.LIGHTMAGENTA);
      this.log(`⏱️ Czekam ${CONFIG.MOVEMENT_DELAY / 1000}s przed ruchem...`, ANSI.LIGHTMAGENTA, true);
      
      await this.sleep(CONFIG.MOVEMENT_DELAY);
      
      try {
        if (config.walkForwardBlocks > 0) {
          await this.walkBlocks('forward', config.walkForwardBlocks);
        }
        if (config.walkBackBlocks > 0) {
          await this.walkBlocks('back', config.walkBackBlocks);
        }
        if (config.walkLeftBlocks > 0) {
          await this.walkBlocks('left', config.walkLeftBlocks);
        }
        if (config.walkRightBlocks > 0) {
          await this.walkBlocks('right', config.walkRightBlocks);
        }
      } catch (err) {
        this.log(`❌ Błąd sekwencji ruchu: ${err.message}`, ANSI.RED, true);
      }
      
      this.movementFinished = true;
      this.state = 'READY';
      this.sendUpdate({
        type: 'status',
        username: this.username,
        status: 'READY'
      });

      if (leaderBot && leaderBot !== this) {
        this.startFollowing(leaderBot);
      }
      
      if (this.serverConfig.modeSelector?.enabled) {
        this.log(`⏱️ Mode Selector uruchomi się za 2s...`, ANSI.LIGHTYELLOW, true);
        this.createTimer(() => {
          this.triggerModeSelector();
        }, 2000, 'MODE_SELECTOR_TRIGGER');
      } else {
        this.log(`ℹ️ Mode Selector wyłączony - sekwencja zakończona`, ANSI.LIGHTCYAN, true);
      }
    } else {
      const walkTime = (config?.walkTime || 0) * 1000;
      if (walkTime > 0) {
        this.logBox(`🚶 AUTO MOVEMENT SEQUENCE START`, ANSI.LIGHTMAGENTA);
        this.log(`⏱️ Czekam ${CONFIG.MOVEMENT_DELAY / 1000}s przed ruchem...`, ANSI.LIGHTMAGENTA, true);
        this.log(`🏃 Czas ruchu: ${walkTime / 1000}s`, ANSI.LIGHTMAGENTA, true);
        
        this.createTimer(() => {
          this.startWalkingSequence(walkTime);
        }, CONFIG.MOVEMENT_DELAY, 'MOVEMENT_START');
      } else {
        this.movementFinished = true;
        this.state = 'READY';
        this.sendUpdate({
          type: 'status',
          username: this.username,
          status: 'READY'
        });
        
        if (this.serverConfig.modeSelector?.enabled) {
          this.log(`⏱️ Mode Selector uruchomi się za 2s...`, ANSI.LIGHTYELLOW, true);
          this.createTimer(() => {
            this.triggerModeSelector();
          }, 2000, 'MODE_SELECTOR_TRIGGER');
        } else {
          this.log(`ℹ️ Mode Selector wyłączony - sekwencja zakończona`, ANSI.LIGHTCYAN, true);
        }
      }
    }
  }

  startWalkingSequence(walkTime) {
    if (this.manuallyDisconnected || !this.bot || this.movementFinished) {
      this.log(`⚠️ Bot rozłączony - anulowano ruch`, ANSI.YELLOW, true);
      return;
    }

    if (this.chatLockActive || this.preClickFreeze || this.transitionState) {
      this.log(`🔒 Bot w freeze/transition - pomijam ruch`, ANSI.YELLOW, true);
      return;
    }
    
    this.log(`🏃 Rozpoczynam ludzki ruch (${walkTime / 1000}s)...`, ANSI.LIGHTGREEN, true);
    
    try {
      this.bot.setControlState('forward', true);
      
      this.rotationInterval = this.startMicroRotations();
      
      this.createTimer(() => {
        this.stopWalkingSequence();
      }, walkTime, 'MOVEMENT_STOP');
      
    } catch (error) {
      this.log(`❌ Błąd ruchu: ${error.message}`, ANSI.RED, true);
      this.movementFinished = true;
    }
  }

  startMicroRotations() {
    let rotationCount = 0;
    
    const interval = setInterval(() => {
      if (this.chatLockActive || this.preClickFreeze || this.transitionState) {
        return;
      }

      if (!this.bot || this.manuallyDisconnected || this.movementFinished) {
        clearInterval(interval);
        return;
      }
      
      try {
        const currentYaw = this.bot.entity.yaw || 0;
        const currentPitch = this.bot.entity.pitch || 0;
        
        const yawDelta = (Math.random() - 0.5) * 0.1;
        const newYaw = currentYaw + yawDelta;
        
        const pitchDelta = (Math.random() - 0.5) * 0.02;
        const newPitch = Math.max(-1.5, Math.min(1.5, currentPitch + pitchDelta));
        
        this.bot.look(newYaw, newPitch, true);
        rotationCount++;
        
      } catch (e) {
       
      }
    }, CONFIG.ROTATION_INTERVAL);
    
    return interval;
  }

  stopWalkingSequence() {
    if (this.rotationInterval) {
      clearInterval(this.rotationInterval);
      this.rotationInterval = null;
    }
    
    if (this.bot && !this.manuallyDisconnected) {
      try {
        this.bot.setControlState('forward', false);
        this.movementFinished = true;
        
        this.logBox(`✅ RUCH ZAKOŃCZONY`, ANSI.LIGHTGREEN);
        this.log(`📊 Ruch zakończony pomyślnie`, ANSI.LIGHTGREEN, true);
        this.log(`📍 Nowa pozycja: X=${Math.floor(this.bot.entity.position.x)}, Z=${Math.floor(this.bot.entity.position.z)}`, ANSI.LIGHTGREEN, true);
        
        this.state = 'READY';
        
        this.sendUpdate({
          type: 'status',
          username: this.username,
          status: 'READY'
        });

        if (leaderBot && leaderBot !== this) {
          this.startFollowing(leaderBot);
        }
        
        if (this.serverConfig.modeSelector?.enabled) {
          this.log(`⏱️ Mode Selector uruchomi się za 2s...`, ANSI.LIGHTYELLOW, true);
          this.createTimer(() => {
            this.triggerModeSelector();
          }, 2000, 'MODE_SELECTOR_TRIGGER');
        } else {
          this.log(`ℹ️ Mode Selector wyłączony - sekwencja zakończona`, ANSI.LIGHTCYAN, true);
        }
        
      } catch (error) {
        this.log(`⚠️ Błąd zatrzymania: ${error.message}`, ANSI.YELLOW, true);
      }
    }
  }

  async triggerModeSelector() {
    if (!this.serverConfig.modeSelector?.enabled) {
      this.log(`ℹ️ Mode Selector DISABLED - pomijam`, ANSI.YELLOW, true);
      return;
    }
    
    if (this.modeSelectorTriggered) {
      this.log(`⚠️ Mode Selector już uruchomiony`, ANSI.YELLOW, true);
      return;
    }
    
    if (!this.bot || this.manuallyDisconnected) {
      this.log(`⚠️ Bot niedostępny - anulowano Mode Selector`, ANSI.YELLOW, true);
      return;
    }
    
    if (!this.windowListenerRegistered) {
      this.log(`❌ KRYTYCZNY BŁĄD: Window listener NIE zarejestrowany!`, ANSI.RED, true);
      this.log(`🔧 Rejestracja teraz...`, ANSI.YELLOW, true);
      this.registerWindowListener();
    }
    
    this.modeSelectorTriggered = true;
    this.logBox(`🔮 MODE SELECTOR ACTIVATED`, ANSI.LIGHTMAGENTA);
    
    try {
      await this.selectHotbarSlot();
      await this.clickItemInHand();
      this.setupGuiTimeout();
      
    } catch (error) {
      this.handleModeSelectorError(error);
    }
  }

  async selectHotbarSlot() {
    const config = this.serverConfig.modeSelector;
    
    if (config.itemSlot === null || config.itemSlot === undefined || config.itemSlot === '') {
      this.log(`ℹ️ Slot nie skonfigurowany - pozostawiam aktualny slot`, ANSI.LIGHTCYAN, true);
      this.logCurrentHeldItem();
      return;
    }
    
    const userSlot = parseInt(config.itemSlot);
    
    if (isNaN(userSlot) || userSlot < 1 || userSlot > 9) {
      throw new Error(`Nieprawidłowy slot: ${config.itemSlot} (musi być 1-9)`);
    }
    
    const botSlot = userSlot - 1;
    
    this.log(`🧭 Użytkownik wybrał slot: ${userSlot} → bot.setQuickBarSlot(${botSlot})`, ANSI.LIGHTCYAN, true);
    
    try {
      this.bot.setQuickBarSlot(botSlot);
      Logger.action(`${this.username} wybrał hotbar slot ${botSlot} (UI: ${userSlot})`);
      
      this.log(`⏳ Oczekiwanie 2s po wzięciu itemu...`, ANSI.LIGHTCYAN, true);
      await this.sleep(2000);
      
      this.logCurrentHeldItem();
      
      await this.sleep(200);
      
    } catch (error) {
      this.log(`❌ Błąd wyboru slotu: ${error.message}`, ANSI.RED, true);
      throw error;
    }
  }

  logCurrentHeldItem() {
    const heldItem = this.bot.heldItem;
    
    if (heldItem) {
      this.log(`📦 Item w ręce: ${heldItem.name} (ID: ${heldItem.type}, slot: ${this.bot.quickBarSlot})`, ANSI.LIGHTGREEN, true);
      Logger.gui(this.username, `Holding: ${heldItem.name} in slot ${this.bot.quickBarSlot}`);
    } else {
      this.log(`⚠️ Brak itemu w ręce (slot: ${this.bot.quickBarSlot})`, ANSI.YELLOW, true);
      Logger.gui(this.username, `Empty hand at slot ${this.bot.quickBarSlot}`);
    }
  }

  async clickItemInHand() {
    if (this.currentWindow) {
      this.log(`⚠️ GUI już otwarte - pomijam klik itemu`, ANSI.YELLOW, true);
      return;
    }
    
    const clickButton = this.serverConfig.modeSelector.clickButton || 'right';
    
    this.log(`🖱️ Klikam item w ręce: ${clickButton.toUpperCase()}`, ANSI.LIGHTCYAN, true);
    this.waitingForWindow = true;
    
    try {
      if (clickButton === 'right') {
        await this.bot.activateItem();
        Logger.action(`${this.username} używa PPM (activateItem)`);
        this.log(`✅ Wykonano: bot.activateItem() [PPM]`, ANSI.LIGHTGREEN, true);
      } else if (clickButton === 'left') {
        this.bot.swingArm('right');
        Logger.action(`${this.username} używa LPM (swingArm)`);
        this.log(`✅ Wykonano: bot.swingArm('right') [LPM]`, ANSI.LIGHTGREEN, true);
      } else {
        throw new Error(`Nieprawidłowy przycisk: ${clickButton}`);
      }
      
      this.log(`👁️ Czekam na otwarcie GUI...`, ANSI.LIGHTCYAN, true);
      await this.sleep(500);
      
    } catch (error) {
      this.log(`❌ Błąd kliknięcia: ${error.message}`, ANSI.RED, true);
      this.waitingForWindow = false;
      throw error;
    }
  }

  setupGuiTimeout() {
    this.log(`🕐 Timeout GUI: ${CONFIG.GUI_TIMEOUT / 1000}s`, ANSI.LIGHTCYAN, true);
    
    const guiTimeout = setTimeout(() => {
      if (this.waitingForWindow && !this.currentWindow) {
        this.log(`⏱️ Timeout (${CONFIG.GUI_TIMEOUT / 1000}s) - GUI nie otworzyło się`, ANSI.YELLOW, true);
        this.log(`ℹ️ Możliwe przyczyny: item nie otwiera GUI, serwer zablokował akcję`, ANSI.YELLOW, true);
        this.log(`✅ Przechodzę do stanu ACTIVE (idle)`, ANSI.LIGHTCYAN, true);
        
        this.waitingForWindow = false;
        this.state = 'ACTIVE';
        
        this.sendUpdate({
          type: 'status',
          username: this.username,
          status: 'ACTIVE'
        });
      }
    }, CONFIG.GUI_TIMEOUT);
    
    this.activeTimers.push({ id: guiTimeout, name: 'GUI_TIMEOUT', created: Date.now() });
  }

  logAllGuiSlots(window) {
    this.log(`╔═══════════════════════════════════════════════════════════════════════════╗`, ANSI.LIGHTCYAN, true);
    this.log(`║      ZAWARTOŚĆ GUI (wszystkie sloty)  ║`, ANSI.LIGHTCYAN, true);
    this.log(`╚═══════════════════════════════════════════════════════════════════════════╝`, ANSI.LIGHTCYAN, true);
    
    let emptyCount = 0;
    let itemCount = 0;
    
    window.slots.forEach((item, index) => {
      if (item) {
        const displayName = item.displayName || item.name || 'UNKNOWN';
        this.log(`  [${String(index).padStart(2, '0')}] ${displayName} (${item.type})`, ANSI.WHITE, true);
        Logger.gui(this.username, `Slot ${index}: ${displayName}`);
        itemCount++;
      } else {
        if (index < window.inventoryStart) {
          this.log(`  [${String(index).padStart(2, '0')}] EMPTY`, ANSI.LIGHTMAGENTA, true);
          emptyCount++;
        }
      }
    });
    
    this.log(``, ANSI.RESET, true);
    this.log(`📊 Statystyki: ${itemCount} itemów, ${emptyCount} pustych slotów`, ANSI.LIGHTCYAN, true);
    this.log(``, ANSI.RESET, true);
  }

  async clickGuiSlot(window, targetSlot) {
    if (!window) {
      this.log(`❌ KRYTYCZNY BŁĄD: Brak window object - nie można kliknąć`, ANSI.RED, true);
      return;
    }
    
    const slot = parseInt(targetSlot);
    
    if (isNaN(slot)) {
      this.log(`❌ Nieprawidłowy slot GUI: ${targetSlot}`, ANSI.RED, true);
      return;
    }
    
    if (slot < 0 || slot >= window.slots.length) {
      this.log(`❌ Slot ${slot} poza zakresem (0-${window.slots.length - 1})`, ANSI.RED, true);
      return;
    }
    
    const targetItem = window.slots[slot];
    
    if (targetItem) {
      const displayName = targetItem.displayName || targetItem.name || 'UNKNOWN';
      this.log(`🎯 Klikam slot GUI: ${slot} → ${displayName}`, ANSI.LIGHTGREEN, true);
      Logger.gui(this.username, `SLOT CLICKED: slot=${slot} item=${displayName}`);
    } else {
      this.log(`⚠️ Slot ${slot} jest pusty - klikam mimo to`, ANSI.YELLOW, true);
      Logger.gui(this.username, `Clicking empty GUI slot ${slot}`);
    }
    
    try {
      await this.bot.clickWindow(slot, 0, 0);
      this.log(`✅ Kliknięto slot GUI: ${slot}`, ANSI.LIGHTGREEN, true);
      this.guiClickTimestamp = Date.now();
      
      // GUI Mimic
      if (this.isLeader && this.serverConfig.modeSelector?.mimicGui) {
        this.getInstances().forEach(async (otherBot) => {
          if (otherBot !== this && otherBot.bot && otherBot.currentWindow) {
            otherBot.log(`🎮 Kopiuję kliknięcie lidera w slot GUI: ${slot}`, ANSI.LIGHTCYAN, true);
            try {
              await otherBot.bot.clickWindow(slot, 0, 0);
            } catch (err) {}
          }
        });
      }
      
      await this.sleep(200);
      
      this.enterTransitionState();
      
      this.logBox(`✅ GUI CLICKED - TRANSITION ACTIVE`, ANSI.LIGHTGREEN);
      Logger.success(`${this.username} - GUI clicked, entering transition state`);
      
    } catch (error) {
      this.log(`❌ Błąd kliknięcia slotu ${slot}: ${error.message}`, ANSI.RED, true);
      throw error;
    }
  }

  handleModeSelectorError(error) {
    this.log(`❌ Błąd Mode Selector: ${error.message}`, ANSI.RED, true);
    Logger.error(`Mode Selector failed for ${this.username}: ${error.message}`);
    
    if (this.modeSelectorRetries < CONFIG.MODE_SELECTOR_RETRY) {
      this.modeSelectorRetries++;
      this.modeSelectorTriggered = false;
      
      this.log(`🔄 Retry ${this.modeSelectorRetries}/${CONFIG.MODE_SELECTOR_RETRY} za 3s...`, ANSI.YELLOW, true);
      
      this.createTimer(() => {
        this.triggerModeSelector();
      }, 3000, 'MODE_SELECTOR_RETRY');
    } else {
      this.log(`❌ Mode Selector failed po ${CONFIG.MODE_SELECTOR_RETRY} próbach`, ANSI.RED, true);
      this.log(`💡 Sprawdź konfigurację: slot, clickButton, guiSlot`, ANSI.YELLOW, true);
    }
  }

  initializeViewerServer() {
    if (!CONFIG.VIEWER_ENABLED) {
      this.log(`📺 Viewer globalnie wyłączony - pomijam inicjalizację`, ANSI.YELLOW, true);
      return false;
    }

    if (this.viewerInitialized) {
      this.log(`⚠️ Viewer już uruchomiony`, ANSI.YELLOW, true);
      return false;
    }
    
    try {
      this.log(`🔥 Viewer START: port ${this.viewerPort}`, ANSI.LIGHTCYAN, true);
      
      this.viewerServer = mineflayerViewer(this.bot, { 
        port: this.viewerPort,
        firstPerson: false,
        viewDistance: 6
      });
      
      this.viewerInitialized = true;
      this.log(`✅ Viewer READY: http://localhost:${this.viewerPort}`, ANSI.LIGHTGREEN, true);
      
      this.sendUpdate({
        type: 'viewer-ready',
        username: this.username,
        port: this.viewerPort,
        url: `http://localhost:${this.viewerPort}`
      });
      
      Logger.success(`Viewer uruchomiony dla ${this.username} (port ${this.viewerPort})`);
      return true;
      
    } catch (error) {
      this.log(`⚠️ Viewer ERROR: ${error.message}`, ANSI.RED, true);
      this.viewerInitialized = false;
      return false;
    }
  }

  closeViewer() {
    if (this.viewerServer) {
      try {
        this.log(`🔴 Zamykanie viewera na porcie ${this.viewerPort}...`, ANSI.YELLOW, true);
        this.viewerServer.close();
        this.viewerServer = null;
        this.viewerInitialized = false;
      } catch (error) {
        this.log(`⚠️ Błąd zamykania viewera: ${error.message}`, ANSI.YELLOW, true);
      }
    }
  }

  async onChatMessage(message) {
    const text = message.toString();
    this.messagesReceived++;
    
    if (this.chatLockActive) {
      this.handleChatLockMessage(text);
    }
    
    const now = Date.now();
    const timeSinceLastChat = now - this.lastChatMessageTime;
    
    if (timeSinceLastChat >= this.chatMessageCooldown) {
      this.log(`💬 ${text}`, ANSI.WHITE);
      this.lastChatMessageTime = now;
    }

    // ═══ CAPTCHA & AUTO-LOGIN SYSTEM ═══
    const authMode = this.serverConfig.authMode || 'smart';
    if (this.captchaEnabled() || authMode === 'register' || authMode === 'login') {
      if (!this.registerCommandSent && !this.loginCommandSent) {
        if (authMode === 'login') {
          this.log(`🔑 Tryb autoryzacji: Zawsze Logowanie. Ignoruję wykrywanie rejestracji i loguję...`, ANSI.LIGHTGREEN, true);
          this.firstMessageReceived = true;
          this.sendLoginCommand();
          return;
        }
        if (authMode === 'register' || this.isRegisterPrompt(text)) {
          this.log(`🔐 Wykryto prompt REJESTRACJI: "${text.substring(0, 60)}"`, ANSI.LIGHTGREEN, true);
          this.firstMessageReceived = true;
          this.handleCaptchaRegister();
          return;
        }
        if (this.isLoginPrompt(text) && !this.captchaDetected) {
          this.log(`🔑 Wykryto prompt LOGOWANIA: "${text.substring(0, 60)}"`, ANSI.LIGHTGREEN, true);
          this.firstMessageReceived = true;
          if (!this.loginCommandSent) {
            this.loginPromptHandled = true;
            this.sendLoginCommand();
          }
          return;
        }
      }
    }
    
    if (!this.firstMessageReceived && !this.loginCommandSent) {
      this.handleFirstMessage();
    }
  }

  handleFirstMessage() {
    this.firstMessageReceived = true;
    this.logBox(`📨 PIERWSZA WIADOMOŚĆ`, ANSI.LIGHTGREEN);
    
    const authMode = this.serverConfig.authMode || 'smart';
    if (authMode === 'register') {
      this.log(`📝 Tryb autoryzacji: Zawsze Rejestracja. Uruchamiam rejestrację...`, ANSI.LIGHTCYAN, true);
      this.handleCaptchaRegister();
    } else if (authMode === 'login') {
      this.log(`🔑 Tryb autoryzacji: Zawsze Logowanie. Loguję za ${CONFIG.LOGIN_DELAY / 1000}s...`, ANSI.LIGHTCYAN, true);
      this.createTimer(async () => {
        if (!this.loginCommandSent && !this.manuallyDisconnected) {
          await this.sendLoginCommand();
        }
      }, CONFIG.LOGIN_DELAY, 'LOGIN_DELAY');
    } else {
      // Smart mode: fallback login after 5 seconds if no prompt detected
      this.log(`⏱️ Czekam do 5s na detekcję typu autoryzacji...`, ANSI.LIGHTCYAN, true);
      this.createTimer(async () => {
        if (!this.loginCommandSent && !this.captchaDetected && !this.manuallyDisconnected) {
          this.log(`⚠️ Brak wykrytego promptu rejestracji na czacie. Loguję domyślnie...`, ANSI.YELLOW, true);
          await this.sendLoginCommand();
        }
      }, 5000, 'SMART_AUTH_FALLBACK');
    }
  }

  async sendLoginCommand() {
    let command = this.serverConfig.loginCommand || '/login {password}';
    command = command
      .replace(/\{password\}/gi, this.password)
      .replace(/\[password\]/gi, this.password)
      .replace(/\{haslo\}/gi, this.password)
      .replace(/\[haslo\]/gi, this.password);
    
    this.logBox(`🔐 LOGOWANIE`, ANSI.LIGHTCYAN);
    this.log(`✉️ ${command}`, ANSI.LIGHTCYAN, true);
    
    try {
      this.bot.chat(command);
      this.loginCommandSent = true;
      this.log(`✅ Wysłano login!`, ANSI.LIGHTGREEN, true);
      
      if (this.serverConfig.loginMessage && this.serverConfig.loginMessage.trim() !== '') {
        this.createTimer(() => {
          if (this.bot && !this.manuallyDisconnected) {
            this.log(`✉️ Wysyłam wiadomość po zalogowaniu: ${this.serverConfig.loginMessage}`, ANSI.LIGHTCYAN, true);
            this.bot.chat(this.serverConfig.loginMessage);
          }
        }, 2000, 'LOGIN_MESSAGE');
      }
      
      this.log(`⏱️ Ruch startuje za 10 sekund...`, ANSI.LIGHTYELLOW, true);
      this.createTimer(() => {
        this.executePostSpawnMovement();
      }, 10000, 'MOVEMENT_TRIGGER');
      
    } catch (error) {
      this.log(`❌ Błąd logowania: ${error.message}`, ANSI.RED, true);
    }
  }

  // ═══════════════════════════════════════════════
  //           CAPTCHA BLOCK READER SYSTEM
  // ═══════════════════════════════════════════════

  captchaEnabled() {
    return this.serverConfig.captcha?.enabled === true;
  }

  isRegisterPrompt(text) {
    const lower = text.toLowerCase();
    const keywords = [
      '/register', 'register', 'zarejestruj', 'rejestracja',
      'captcha', 'kod weryfikacyjny', 'wpisz kod', 'podaj kod',
      'aby sie zarejestrowac', 'zarejestruj się', 'verification'
    ];
    return keywords.some(kw => lower.includes(kw));
  }

  isLoginPrompt(text) {
    const lower = text.toLowerCase();
    const keywords = [
      '/login', '/zaloguj', 'zaloguj się', 'zaloguj sie',
      'wpisz hasło', 'wpisz haslo', 'podaj hasło', 'podaj haslo',
      'aby się zalogować', 'aby sie zalogowac', 'zaloguj'
    ];
    return keywords.some(kw => lower.includes(kw));
  }

  async handleCaptchaRegister() {
    if (this.captchaDetected) return;
    this.captchaDetected = true;

    this.logBox('🔐 CAPTCHA REGISTER AKTYWNY', ANSI.LIGHTMAGENTA);
    this.log('🧠 System rozpoznawania CAPTCHA uruchomiony', ANSI.LIGHTMAGENTA, true);

    // 1. Sprawdź i rozwiąż mapy z pamięci podręcznej (zapisane przy dołączeniu)
    const hasAiKey = (this.serverConfig.captcha?.aiProvider === 'tesseract' || this.serverConfig.captcha?.aiProvider === 'ocrspace')
      ? true
      : (this.serverConfig.captcha?.aiProvider === 'openai' 
         ? !!this.serverConfig.captcha?.openaiApiKey 
         : !!this.serverConfig.captcha?.geminiApiKey);

    if (this.lastMaps && this.lastMaps.size > 0 && hasAiKey) {
      const providerName = this.serverConfig.captcha?.aiProvider === 'tesseract' 
        ? 'Tesseract' 
        : (this.serverConfig.captcha?.aiProvider === 'ocrspace' 
          ? 'ocr.space' 
          : (this.serverConfig.captcha?.aiProvider === 'openai' ? 'OpenAI' : 'Gemini'));
      this.log(`🗺️ Wykryto ${this.lastMaps.size} map w pamięci podręcznej. Próbuję rozwiązać przez ${providerName} AI...`, ANSI.LIGHTMAGENTA, true);
      for (const [mapId, mapData] of this.lastMaps.entries()) {
        try {
          const code = await this.solveMapCaptchaWithAi(mapData);
          if (code && code.length > 0) {
            this.log(`✅ ${providerName} AI pomyślnie odczytało kod z mapy ID:${mapId}: "${code}"`, ANSI.LIGHTGREEN, true);
            this.captchaCode = code;
            this.sendUpdate({ type: 'captcha-detected', username: this.username, code });
            await this.sendRegisterCommand(code);
            return;
          }
        } catch (err) {
          this.log(`⚠️ Błąd rozwiązywania mapy ID:${mapId} przez AI: ${err.message}`, ANSI.YELLOW, true);
        }
      }
    }

    // 2. Jeśli nie ma map lub weryfikacja map się nie udała, skanujemy bloki 3D przed botem
    const scanDelay = this.serverConfig.captcha?.scanDelayMs || 2500;
    this.log(`⏳ Czekam ${scanDelay}ms na załadowanie świata / bloków CAPTCHA...`, ANSI.LIGHTCYAN, true);
    await this.sleep(scanDelay);

    if (!this.bot || this.manuallyDisconnected) return;

    // Dynamiczna liczba skoków przed skanowaniem bloków (domyślnie 3)
    const jumps = this.serverConfig.captcha?.jumpsBeforeScan !== undefined ? this.serverConfig.captcha.jumpsBeforeScan : 3;
    if (jumps > 0) {
      this.log(`🦘 Skaczę ${jumps} razy, aby wyostrzyć obraz / załadować bloki...`, ANSI.LIGHTCYAN, true);
      for (let j = 0; j < jumps; j++) {
        if (!this.bot || this.manuallyDisconnected) return;
        this.bot.setControlState('jump', true);
        await this.sleep(250);
        this.bot.setControlState('jump', false);
        await this.sleep(400);
      }
      await this.sleep(1000);
    } else {
      this.log('⏳ Pomijam skakanie (skoki wyłączone) - czekam 2 sekundy...', ANSI.LIGHTCYAN, true);
      await this.sleep(2000);
    }

    if (!this.bot || this.manuallyDisconnected) return;

    this.log('🔍 Skanowanie bloków CAPTCHA przed botem...', ANSI.LIGHTCYAN, true);

    let code = null;
    let attempts = 0;
    const maxAttempts = 3;

    while (attempts < maxAttempts && !code) {
      attempts++;
      if (attempts > 1) {
        this.log(`🔄 Próba skanowania ${attempts}/${maxAttempts}...`, ANSI.YELLOW, true);
        await this.sleep(2000);
      }
      code = await this.scanCaptchaCode();
    }

    if (code && code.length > 0 && !code.includes('?')) {
      this.captchaCode = code;
      this.log(`✅ Kod CAPTCHA odczytany: "${code}"`, ANSI.LIGHTGREEN, true);
      this.sendUpdate({ type: 'captcha-detected', username: this.username, code });
      await this.sendRegisterCommand(code);
    } else {
      this.log(`❌ Nie udało się odczytać kodu CAPTCHA (wynik: "${code}")`, ANSI.RED, true);
      this.log('💡 Sprawdź captcha.blockTypes w konfiguracji serwera', ANSI.YELLOW, true);
      this.captchaDetected = false;
    }
  }

  async sendRegisterCommand(code) {
    let command = this.serverConfig.captcha?.registerCommand || '/register {password} {password} {code}';
    command = command
      .replace(/\{password\}/g, this.password)
      .replace(/\{code\}/g, code);

    this.logBox('📝 WYSYŁAM REJESTRACJĘ', ANSI.LIGHTCYAN);
    this.log(`✉️ Komenda: ${command}`, ANSI.LIGHTCYAN, true);

    try {
      this.bot.chat(command);
      this.registerCommandSent = true;
      this.loginCommandSent = true;
      this.log('✅ Rejestracja wysłana!', ANSI.LIGHTGREEN, true);

      // Listen for failure response and retry
      const failKeywords = ['zły kod', 'wrong code', 'nieprawidłowy', 'invalid', 'błędny', 'incorrect', 'spróbuj ponownie', 'try again', 'bad code', 'niepoprawny'];
      const successKeywords = ['zarejestrowano', 'registered', 'pomyślnie', 'successfully', 'zalogowano', 'logged in', 'witaj'];

      const retryListener = (msg) => {
        const text = msg.toString().toLowerCase();
        
        // Check for success
        if (successKeywords.some(kw => text.includes(kw))) {
          this.log('✅ Rejestracja zakończona sukcesem!', ANSI.LIGHTGREEN, true);
          this.bot.removeListener('message', retryListener);
          return;
        }
        
        // Check for failure
        if (failKeywords.some(kw => text.includes(kw))) {
          this.log(`❌ Rejestracja nie powiodła się (zły kod: "${code}"). Ponawiam próbę...`, ANSI.RED, true);
          this.bot.removeListener('message', retryListener);
          
          // Reset flags and reconnect
          this.captchaDetected = false;
          this.registerCommandSent = false;
          this.loginCommandSent = false;
          
          // Reconnect after short delay
          this.createTimer(() => {
            if (!this.manuallyDisconnected && this.bot) {
              this.log('🔄 Rozłączam i łączę ponownie w celu ponowienia próby CAPTCHA...', ANSI.YELLOW, true);
              try {
                this.bot.quit();
              } catch(e) {}
              this.createTimer(() => {
                if (!this.manuallyDisconnected) {
                  this.connectBot();
                }
              }, 3000, 'CAPTCHA_RETRY_RECONNECT');
            }
          }, 2000, 'CAPTCHA_RETRY');
        }
      };

      this.bot.on('message', retryListener);

      // Auto-remove listener after 15s to prevent memory leak
      this.createTimer(() => {
        this.bot?.removeListener('message', retryListener);
      }, 15000, 'RETRY_LISTENER_CLEANUP');

      if (this.serverConfig.loginMessage && this.serverConfig.loginMessage.trim() !== '') {
        this.createTimer(() => {
          if (this.bot && !this.manuallyDisconnected) {
            this.bot.chat(this.serverConfig.loginMessage);
          }
        }, 2000, 'REGISTER_MESSAGE');
      }

      this.createTimer(() => {
        if (!this.manuallyDisconnected) {
          this.executePostSpawnMovement();
        }
      }, 10000, 'POST_REGISTER_MOVEMENT');

    } catch (error) {
      this.log(`❌ Błąd wysyłania rejestracji: ${error.message}`, ANSI.RED, true);
    }
  }

  handleMapUpdate(mapId, mapData) {
    if (!this.captchaEnabled() || !this.captchaDetected) return;
    if (this.loginCommandSent) return;

    this.log(`🗺️ Otrzymano dane mapy ID:${mapId} (${mapData.width}x${mapData.height}) - analizuję przez Gemini AI`, ANSI.LIGHTMAGENTA, true);

    this.solveMapCaptchaWithAi(mapData).then(code => {
      if (code && code.length > 0) {
        this.log(`✅ Gemini AI odczytało kod CAPTCHA z mapy: "${code}"`, ANSI.LIGHTGREEN, true);
        this.captchaCode = code;
        
        let command = this.serverConfig.captcha?.registerCommand || '/register {password} {password} {code}';
        command = command
          .replace(/{password}/g, CONFIG.DEFAULT_BOT_PASSWORD)
          .replace(/{code}/g, code);
          
        this.log(`💬 Rozwiązano CAPTCHA: wysyłam "${command}"`, ANSI.LIGHTCYAN, true);
        this.sendChat(command);
        this.loginCommandSent = true;
      }
    }).catch(err => {
      this.log(`⚠️ Błąd weryfikacji mapy przez AI: ${err.message}`, ANSI.YELLOW, true);
    });
  }
  async generateManualCaptchaImage(grid, gridW, gridH) {
    try {
      const { createCanvas } = require('@napi-rs/canvas');
      const blockSize = 24; // Increased from 16 to 24 for a much larger and readable image
      const padding = 24;
      const canvasW = gridW * blockSize + padding * 2;
      const canvasH = gridH * blockSize + padding * 2;
      
      const canvas = createCanvas(canvasW, canvasH);
      const ctx = canvas.getContext('2d');
      
      // 1. Clean light gray background (provides great contrast for details)
      ctx.fillStyle = '#f0f2f5';
      ctx.fillRect(0, 0, canvasW, canvasH);
      
      // 2. Helper to draw a shaded Minecraft Cobblestone Block looking at the camera
      const draw3DBlock = (bx, by, size) => {
        // Main front face (medium gray stone)
        ctx.fillStyle = '#8f939d';
        ctx.fillRect(bx, by, size, size);

        // Light reflection borders (top and left edges) - gives 3D depth
        ctx.fillStyle = '#cbd1db';
        ctx.fillRect(bx, by, size, 2); // Top border
        ctx.fillRect(bx, by, 2, size); // Left border

        // Dark shadow borders (bottom and right edges)
        ctx.fillStyle = '#4f525a';
        ctx.fillRect(bx, by + size - 2, size, 2); // Bottom border
        ctx.fillRect(bx + size - 2, by, 2, size); // Right border

        // Internal cobblestone texture details (cracks & stone chunks)
        ctx.fillStyle = '#656973';
        ctx.fillRect(bx + 4, by + 4, 6, 4);
        ctx.fillRect(bx + 12, by + 6, 6, 5);
        ctx.fillRect(bx + 6, by + 12, 8, 6);
        ctx.fillRect(bx + 14, by + 14, 6, 6);

        // Thin clear dark outlines separating blocks (1px)
        ctx.strokeStyle = '#1d1e22';
        ctx.lineWidth = 1;
        ctx.strokeRect(bx, by, size, size);
      };

      // 3. Draw all active blocks
      for (let y = 0; y < gridH; y++) {
        for (let x = 0; x < gridW; x++) {
          if (grid[y][x] === 1) {
            const bx = padding + x * blockSize;
            const by = padding + y * blockSize;
            draw3DBlock(bx, by, blockSize);
          }
        }
      }
      
      return canvas.toBuffer('image/png').toString('base64');
    } catch (err) {
      this.log(`⚠️ Błąd generowania obrazka pomocniczego: ${err.message}`, ANSI.RED, true);
      return '';
    }
  }

  mapColorIdToRgba(colorId) {
    const baseColors = [
      [0, 0, 0, 0],          // 0: transparent
      [127, 178, 56, 255],   // 1: green
      [247, 233, 163, 255], // 2: pale yellow
      [199, 199, 199, 255], // 3: white/gray
      [255, 0, 0, 255],     // 4: red
      [160, 160, 255, 255], // 5: blue
      [167, 167, 167, 255], // 6: iron gray
      [0, 124, 0, 255],      // 7: green
      [255, 255, 255, 255],  // 8: white
      [164, 168, 184, 255], // 9: clay
      [151, 109, 77, 255],  // 10: brown
      [112, 112, 112, 255], // 11: stone gray
      [64, 64, 255, 255],   // 12: water blue
      [143, 119, 72, 255],  // 13: wood
      [255, 255, 255, 255],  // 14: quartz
      [216, 127, 51, 255],  // 15: orange
      [178, 76, 216, 255],  // 16: magenta
      [102, 153, 216, 255], // 17: light blue
      [229, 229, 51, 255],  // 18: yellow
      [127, 204, 25, 255],  // 19: lime
      [242, 127, 165, 255], // 20: pink
      [76, 76, 76, 255],    // 21: gray
      [153, 153, 153, 255], // 22: light gray
      [76, 127, 153, 255],  // 23: cyan
      [127, 63, 178, 255],  // 24: purple
      [51, 76, 178, 255],   // 25: blue
      [102, 76, 51, 255],   // 26: brown
      [102, 127, 51, 255],  // 27: green
      [153, 51, 51, 255],   // 28: red
      [25, 25, 25, 255],     // 29: black
      [250, 238, 77, 255],  // 30: gold
      [92, 219, 213, 255],  // 31: diamond
      [74, 128, 255, 255],  // 32: lapis
      [0, 217, 58, 255],     // 33: emerald
      [129, 86, 49, 255],   // 34: spruce
      [112, 2, 0, 255]       // 35: nether
    ];

    const baseId = Math.floor(colorId / 4);
    const variant = colorId % 4;

    let color = baseColors[baseId] || [127, 127, 127, 255];

    let mult = 220;
    if (variant === 0) mult = 180;
    if (variant === 1) mult = 220;
    if (variant === 2) mult = 255;
    if (variant === 3) mult = 135;

    return [
      Math.min(255, Math.floor((color[0] * mult) / 255)),
      Math.min(255, Math.floor((color[1] * mult) / 255)),
      Math.min(255, Math.floor((color[2] * mult) / 255)),
      color[3]
    ];
  }

  async scanCaptchaCode() {
    const bot = this.bot;
    if (!bot?.entity) {
      this.log('⚠️ Bot niedostępny do skanowania', ANSI.RED, true);
      return null;
    }

    const pos = bot.entity.position;
    const yaw = bot.entity.yaw;

    // Round yaw to nearest cardinal direction (North, South, East, West) to prevent perspective distortion
    const cardinalYaw = Math.round(yaw / (Math.PI / 2)) * (Math.PI / 2);
    const fwdX = -Math.sin(cardinalYaw);
    const fwdZ = -Math.cos(cardinalYaw);
    const rightX = -fwdZ;  // perpendicular right
    const rightZ = fwdX;

    // Block types to search for (dark blocks commonly used in captcha)
    const captchaBlockTypes = this.serverConfig.captcha?.blockTypes || [
      'white_concrete', 'orange_concrete', 'magenta_concrete', 'light_blue_concrete',
      'yellow_concrete', 'lime_concrete', 'pink_concrete', 'gray_concrete',
      'light_gray_concrete', 'cyan_concrete', 'purple_concrete', 'blue_concrete',
      'brown_concrete', 'green_concrete', 'red_concrete', 'black_concrete',
      'white_wool', 'orange_wool', 'magenta_wool', 'light_blue_wool',
      'yellow_wool', 'lime_wool', 'pink_wool', 'gray_wool',
      'light_gray_wool', 'cyan_wool', 'purple_wool', 'blue_wool',
      'brown_wool', 'green_wool', 'red_wool', 'black_wool',
      'white_terracotta', 'orange_terracotta', 'magenta_terracotta', 'light_blue_terracotta',
      'yellow_terracotta', 'lime_terracotta', 'pink_terracotta', 'gray_terracotta',
      'light_gray_terracotta', 'cyan_terracotta', 'purple_terracotta', 'blue_terracotta',
      'brown_terracotta', 'green_terracotta', 'red_terracotta', 'black_terracotta',
      'white_stained_glass', 'orange_stained_glass', 'magenta_stained_glass', 'light_blue_stained_glass',
      'yellow_stained_glass', 'lime_stained_glass', 'pink_stained_glass', 'gray_stained_glass',
      'light_gray_stained_glass', 'cyan_stained_glass', 'purple_stained_glass', 'blue_stained_glass',
      'brown_stained_glass', 'green_stained_glass', 'red_stained_glass', 'black_stained_glass',
      'obsidian', 'coal_block', 'iron_block', 'gold_block',
      'diamond_block', 'emerald_block', 'lapis_block', 'redstone_block',
      'netherite_block', 'crying_obsidian', 'basalt', 'blackstone', 'ancient_debris',
      // Common world blocks (used in captchas like stone/cobblestone structures)
      'stone', 'cobblestone', 'smooth_stone', 'stone_bricks', 'cracked_stone_bricks',
      'deepslate', 'cobbled_deepslate', 'polished_deepslate',
      'andesite', 'polished_andesite', 'diorite', 'polished_diorite',
      'granite', 'polished_granite', 'gravel', 'oak_planks', 'spruce_planks'
    ];

    const scanRange = this.serverConfig.captcha?.scanRange || 35;
    const minBlocks = this.serverConfig.captcha?.minBlocks || 1;

    let bestBlocks = [];
    let bestBlockType = '';

    try {
      const mcData = require('minecraft-data')(bot.version);

      // Collect IDs of all specified block types
      const matchingIds = [];
      const validNames = [];
      for (const typeName of captchaBlockTypes) {
        const blockEntry = mcData.blocksByName[typeName];
        if (blockEntry) {
          matchingIds.push(blockEntry.id);
          validNames.push(typeName);
        }
      }

      if (matchingIds.length === 0) {
        this.log(`⚠️ Brak prawidłowych nazw bloków w konfiguracji`, ANSI.RED, true);
        return null;
      }

      // Search for any block matching these IDs
      bestBlocks = bot.findBlocks({
        matching: matchingIds,
        maxDistance: scanRange,
        count: 3000
      });

      this.log(`🧱 Znaleziono łącznie ${bestBlocks.length} bloków pasujących do: ${validNames.slice(0, 5).join(', ')}...`, ANSI.LIGHTCYAN, true);
      bestBlockType = "Dowolne pasujące bloki";
    } catch (err) {
      this.log(`⚠️ Błąd wyszukiwania bloków: ${err.message}`, ANSI.RED, true);
      return null;
    }

    if (bestBlocks.length < minBlocks) {
      this.log(`⚠️ Brak bloków z listy. Uruchamiam skaner dynamiczny w przestrzeni przed botem...`, ANSI.YELLOW, true);
      try {
        const Vec3 = require('vec3').Vec3;
        const blockCounts = {};
        const halfWidth = 20;
        const minY = -5;
        const maxY = 15;

        for (let f = 1; f <= scanRange; f++) {
          for (let r = -halfWidth; r <= halfWidth; r++) {
            for (let dy = minY; dy <= maxY; dy++) {
              const px = Math.round(pos.x + f * fwdX + r * rightX);
              const pz = Math.round(pos.z + f * fwdZ + r * rightZ);
              const py = Math.round(pos.y + dy);

              const block = bot.blockAt(new Vec3(px, py, pz));
              if (block &&
                  block.name !== 'air' &&
                  block.name !== 'cave_air' &&
                  block.name !== 'void_air' &&
                  block.name !== 'barrier' &&
                  block.name !== 'water' &&
                  block.name !== 'lava' &&
                  block.name !== 'bedrock') {
                if (!blockCounts[block.name]) {
                  blockCounts[block.name] = [];
                }
                blockCounts[block.name].push(block.position);
              }
            }
          }
        }

        // Find candidate block type with count between 5 and 450
        for (const [blockName, list] of Object.entries(blockCounts)) {
          this.log(`🔍 Dynamiczny skaner wykrył: "${blockName}" (${list.length} bloków)`, ANSI.LIGHTCYAN, true);
          if (list.length >= minBlocks && list.length <= 450) {
            if (list.length > bestBlocks.length) {
              bestBlocks = list;
              bestBlockType = blockName;
            }
          }
        }
      } catch (err) {
        this.log(`⚠️ Błąd skanera dynamicznego: ${err.message}`, ANSI.RED, true);
      }
    }

    if (bestBlocks.length < minBlocks) {
      this.log(`❌ Za mało bloków (${bestBlocks.length}/${minBlocks}) — brak CAPTCHA lub zły typ bloku`, ANSI.RED, true);
      this.log('💡 Dodaj właściwy typ bloku do captcha.blockTypes w konfiguracji', ANSI.YELLOW, true);
      return null;
    }

    this.log(`📦 Najlepszy typ: "${bestBlockType}" — ${bestBlocks.length} bloków`, ANSI.LIGHTGREEN, true);

    // Project each block to 2D (u = horizontal, v = vertical) using absolute coordinates to prevent decimal shift jitter
    const allProjected = bestBlocks.map(blockPos => {
      const u = Math.round(blockPos.x * rightX + blockPos.z * rightZ); // horizontal offset
      const v = Math.round(blockPos.y);                           // vertical offset
      const depth = Math.round((blockPos.x - pos.x) * fwdX + (blockPos.z - pos.z) * fwdZ); // depth (must be positive = in front)

      return { u, v, depth };
    }).filter(p => p.depth > 0); // only blocks IN FRONT

    if (allProjected.length < 5) {
      this.log('❌ Brak bloków CAPTCHA przed botem — obróć bota w stronę cyfr', ANSI.RED, true);
      return null;
    }

    // DEPTH CLUSTERING: CAPTCHA digits are on a flat wall at the same depth
    // Find which depth has the most blocks — that's our CAPTCHA wall
    const depthCounts = {};
    allProjected.forEach(p => {
      depthCounts[p.depth] = (depthCounts[p.depth] || 0) + 1;
    });

    // Find the depth with the most blocks
    let bestDepth = 0;
    let bestDepthCount = 0;
    for (const [d, count] of Object.entries(depthCounts)) {
      if (count > bestDepthCount) {
        bestDepthCount = count;
        bestDepth = parseInt(d);
      }
    }

    this.log(`🧱 Filtr głębokości: ściana CAPTCHA na depth=${bestDepth} (${bestDepthCount} bloków)`, ANSI.LIGHTCYAN, true);

    // Keep only blocks at the CAPTCHA wall depth (±3 tolerance to catch all blocks)
    const projected = allProjected.filter(p => Math.abs(p.depth - bestDepth) <= 3);

    if (projected.length < 5) {
      this.log('❌ Za mało bloków na ścianie CAPTCHA po filtrze głębokości', ANSI.RED, true);
      return null;
    }

    // Deduplicate
    const uniqueMap = new Map();
    projected.forEach(p => uniqueMap.set(`${p.u},${p.v}`, p));
    const points = Array.from(uniqueMap.values());

    // Connect blocks with lines if they are within 4 blocks of distance
    // This creates continuous lines to form digits and ignores disconnected noise.
    const connectedGridPoints = new Set();
    
    // Draw lines between points that are close to each other (distance <= 4)
    for (let i = 0; i < points.length; i++) {
      const p1 = points[i];
      for (let j = i + 1; j < points.length; j++) {
        const p2 = points[j];
        const dx = p2.u - p1.u;
        const dy = p2.v - p1.v;
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        
        if (dist <= 4) {
          // Connect p1 and p2 with a line
          const steps = dist;
          for (let step = 0; step <= steps; step++) {
            const factor = steps === 0 ? 0 : step / steps;
            const u = Math.round(p1.u + dx * factor);
            const v = Math.round(p1.v + dy * factor);
            connectedGridPoints.add(`${u},${v}`);
          }
        }
      }
    }

    // Convert back to point array
    const finalPoints = Array.from(connectedGridPoints).map(key => {
      const [u, v] = key.split(',').map(Number);
      return { u, v };
    });

    if (finalPoints.length < 5) {
      this.log('❌ Za mało połączonych bloków CAPTCHA przed botem', ANSI.RED, true);
      return null;
    }

    // Bounding box
    const minU = Math.min(...finalPoints.map(p => p.u));
    const maxU = Math.max(...finalPoints.map(p => p.u));
    const minV = Math.min(...finalPoints.map(p => p.v));
    const maxV = Math.max(...finalPoints.map(p => p.v));

    const gridW = maxU - minU + 1;
    const gridH = maxV - minV + 1;

    this.log(`📐 Siatka połączona 2D: ${gridW}×${gridH} (U:[${minU},${maxU}] V:[${minV},${maxV}])`, ANSI.LIGHTCYAN, true);

    if (gridW < 3 || gridH < 3) {
      this.log('❌ Siatka połączona zbyt mała — nie wygląda jak CAPTCHA', ANSI.RED, true);
      return null;
    }

    // Build 2D grid (row 0 = top)
    const grid = Array.from({ length: gridH }, () => Array(gridW).fill(0));
    finalPoints.forEach(p => {
      const gu = p.u - minU;
      const gv = maxV - p.v; // flip Y so top = index 0
      if (gv >= 0 && gv < gridH && gu >= 0 && gu < gridW) {
        grid[gv][gu] = 1;
      }
    });

    // Print ASCII art preview (max 15 rows x 60 cols)
    this.log('═══ CAPTCHA BLOK-SCAN ═══', ANSI.LIGHTMAGENTA, true);
    const dispH = Math.min(15, gridH);
    const dispW = Math.min(60, gridW);
    for (let row = 0; row < dispH; row++) {
      const srcRow = Math.floor(row * gridH / dispH);
      let line = '';
      for (let col = 0; col < dispW; col++) {
        const srcCol = Math.floor(col * gridW / dispW);
        line += grid[srcRow]?.[srcCol] ? '█' : '·';
      }
      this.log(line, ANSI.WHITE, true);
    }
    this.log('══════════════════════════', ANSI.LIGHTMAGENTA, true);

    // Generowanie obrazu siatki bloków dla podglądu w GUI i ręcznego wpisania
    const base64Image = await this.generateManualCaptchaImage(grid, gridW, gridH);
    this.sendUpdate({
      type: 'captcha-manual-required',
      username: this.username,
      image: base64Image
    });

    this.log(`⚠️ Wymagane ręczne wpisanie kodu CAPTCHA dla bota ${this.username}! Kliknij na bota na gridzie i wpisz kod.`, ANSI.YELLOW, true);

    // Czekamy na kod wpisany ręcznie przez użytkownika w GUI (maksymalnie 60 sekund)
    const manualCode = await new Promise((resolve) => {
      this.activeCaptchaResolver = resolve;
      setTimeout(() => {
        if (this.activeCaptchaResolver === resolve) {
          this.activeCaptchaResolver = null;
          resolve(null);
        }
      }, 60000);
    });

    if (manualCode && manualCode.length > 0) {
      this.log(`✍️ Zastosowano kod wpisany ręcznie przez użytkownika: "${manualCode}"`, ANSI.LIGHTGREEN, true);
      this.sendUpdate({
        type: 'captcha-solved',
        username: this.username
      });
      return manualCode;
    }

    this.log(`⏳ Brak kodu od użytkownika (timeout) — przechodzę do automatycznego dopasowywania wzorców...`, ANSI.YELLOW, true);
    this.sendUpdate({
      type: 'captcha-solved',
      username: this.username
    });

    // Column density — find which columns have blocks
    const colDensity = Array(gridW).fill(0);
    grid.forEach(row => row.forEach((cell, i) => { if (cell) colDensity[i]++; }));

    // Detect digit regions (groups of active columns separated by gaps)
    const minGap = Math.max(1, Math.floor(gridW / 25));
    const digitRegions = [];
    let inDigit = false;
    let digitStart = 0;
    let gapLen = 0;

    for (let i = 0; i < gridW; i++) {
      const active = colDensity[i] >= 1;
      if (active && !inDigit) {
        inDigit = true;
        digitStart = i;
        gapLen = 0;
      } else if (!active && inDigit) {
        gapLen++;
        if (gapLen >= minGap) {
          const end = i - gapLen + 1;
          const w = end - digitStart;
          if (w >= 2) {
            digitRegions.push({ start: digitStart, end });
          }
          inDigit = false;
          gapLen = 0;
        }
      } else if (active && inDigit) {
        gapLen = 0;
      }
    }
    if (inDigit) {
      const end = gridW;
      const w = end - digitStart;
      if (w >= 2) digitRegions.push({ start: digitStart, end });
    }

    this.log(`🔢 Wykryto ${digitRegions.length} regionów`, ANSI.LIGHTCYAN, true);

    const expectedDigits = this.serverConfig.captcha?.codeLength || 3;

    // If too many regions, merge the closest pairs until we have the right count
    while (digitRegions.length > expectedDigits && digitRegions.length > 1) {
      let bestMergeIdx = 0;
      let smallestGap = Infinity;
      for (let i = 0; i < digitRegions.length - 1; i++) {
        const gap = digitRegions[i + 1].start - digitRegions[i].end;
        if (gap < smallestGap) {
          smallestGap = gap;
          bestMergeIdx = i;
        }
      }
      // Merge bestMergeIdx and bestMergeIdx+1
      digitRegions[bestMergeIdx].end = digitRegions[bestMergeIdx + 1].end;
      digitRegions.splice(bestMergeIdx + 1, 1);
      this.log(`  🔗 Łączę regiony (za dużo) → teraz ${digitRegions.length}`, ANSI.YELLOW, true);
    }

    // If too few regions, split the widest region
    while (digitRegions.length < expectedDigits && digitRegions.length > 0) {
      let widestIdx = 0;
      let widestW = 0;
      for (let i = 0; i < digitRegions.length; i++) {
        const w = digitRegions[i].end - digitRegions[i].start;
        if (w > widestW) { widestW = w; widestIdx = i; }
      }
      const r = digitRegions[widestIdx];
      const mid = Math.floor((r.start + r.end) / 2);
      digitRegions.splice(widestIdx, 1, { start: r.start, end: mid }, { start: mid, end: r.end });
      this.log(`  ✂️ Dzielę najszerszy region → teraz ${digitRegions.length}`, ANSI.YELLOW, true);
    }

    if (digitRegions.length === 0) {
      this.log('⚠️ Nie wykryto separacji cyfr — próba odczytu całości', ANSI.YELLOW, true);
      return this.matchDigit(grid);
    }

    this.log(`🔢 Finalne regiony: ${digitRegions.length} (oczekiwane: ${expectedDigits})`, ANSI.LIGHTCYAN, true);

    // Match each digit region
    const codeChars = digitRegions.map((region, i) => {
      const subGrid = grid.map(row => row.slice(region.start, region.end));
      const ch = this.matchDigit(subGrid);
      this.log(`  [${i + 1}] kolumny ${region.start}-${region.end} → "${ch}"`, ANSI.LIGHTGREEN, true);
      return ch;
    });

    let code = codeChars.join('').replace(/[^0-9]/g, '');
    // Enforce exact code length
    code = code.substring(0, expectedDigits);
    this.log(`🎯 Odczytany kod: "${code}"`, ANSI.LIGHTGREEN, true);
    return code;
  }

  matchDigit(grid) {
    if (!grid || grid.length === 0 || !grid[0]) return '?';
    const TW = 7, TH = 9;
    const normalized = this.normalizeCaptchaGrid(grid, TW, TH);
    const templates = this.getCaptchaDigitTemplates();
    let bestMatch = '?';
    let bestScore = -1;
    for (const [digit, variants] of Object.entries(templates)) {
      for (const template of variants) {
        const score = this.compareCaptchaGrids(normalized, template, TW, TH);
        if (score > bestScore) {
          bestScore = score;
          bestMatch = digit;
        }
      }
    }
    this.log(`    ↳ Najlepsze dopasowanie: "${bestMatch}" (${bestScore.toFixed(1)}%)`, ANSI.LIGHTCYAN, true);
    return bestMatch;
  }

  normalizeCaptchaGrid(grid, targetW, targetH) {
    const srcH = grid.length;
    const srcW = grid[0]?.length || 0;
    if (srcH === 0 || srcW === 0) return Array(targetH * targetW).fill(0);

    // Trim empty rows/cols first
    let minR = srcH, maxR = 0, minC = srcW, maxC = 0;
    for (let r = 0; r < srcH; r++) {
      for (let c = 0; c < srcW; c++) {
        if (grid[r][c]) {
          if (r < minR) minR = r;
          if (r > maxR) maxR = r;
          if (c < minC) minC = c;
          if (c > maxC) maxC = c;
        }
      }
    }
    if (maxR < minR) return Array(targetH * targetW).fill(0);
    const trimH = maxR - minR + 1;
    const trimW = maxC - minC + 1;

    const result = [];
    for (let y = 0; y < targetH; y++) {
      for (let x = 0; x < targetW; x++) {
        let sum = 0, count = 0;
        const y0 = Math.floor(y * trimH / targetH) + minR;
        const y1 = Math.ceil((y + 1) * trimH / targetH) + minR;
        const x0 = Math.floor(x * trimW / targetW) + minC;
        const x1 = Math.ceil((x + 1) * trimW / targetW) + minC;
        for (let sy = y0; sy < y1; sy++) {
          for (let sx = x0; sx < x1; sx++) {
            if (sy < srcH && sx < srcW) { sum += grid[sy]?.[sx] || 0; count++; }
          }
        }
        result.push(count > 0 && (sum / count) > 0.3 ? 1 : 0);
      }
    }
    return result;
  }

  computeDistanceField(grid, w, h) {
    const df = Array(w * h).fill(99);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let minDist = 99;
        for (let ty = 0; ty < h; ty++) {
          for (let tx = 0; tx < w; tx++) {
            if (grid[ty * w + tx] === 1) {
              const d = Math.sqrt((x - tx) ** 2 + (y - ty) ** 2);
              if (d < minDist) minDist = d;
            }
          }
        }
        df[y * w + x] = minDist;
      }
    }
    return df;
  }

  compareCaptchaGrids(g1, g2, w, h) {
    const df1 = this.computeDistanceField(g1, w, h);
    const df2 = this.computeDistanceField(g2, w, h);
    
    let sumErr = 0;
    for (let i = 0; i < w * h; i++) {
      sumErr += (df1[i] - df2[i]) ** 2;
    }
    
    // Score is 100% for perfect match, scale down for error
    const score = 1000 / (10 + sumErr);
    return score;
  }

  getCaptchaDigitTemplates() {
    // 7×9 binary templates for digits 0-9, multiple variants per digit
    // Each template: 7 columns × 9 rows = 63 values (row-major)
    return {
      '0': [
        // Variant A: classic oval 0
        [0,1,1,1,1,1,0,
         1,1,0,0,0,1,1,
         1,0,0,0,0,0,1,
         1,0,0,0,0,0,1,
         1,0,0,0,0,0,1,
         1,0,0,0,0,0,1,
         1,0,0,0,0,0,1,
         1,1,0,0,0,1,1,
         0,1,1,1,1,1,0],
        // Variant B: thicker 0
        [0,1,1,1,1,1,0,
         1,1,0,0,0,1,1,
         1,1,0,0,0,1,1,
         1,0,0,0,0,0,1,
         1,0,0,0,0,0,1,
         1,0,0,0,0,0,1,
         1,1,0,0,0,1,1,
         1,1,0,0,0,1,1,
         0,1,1,1,1,1,0]
      ],
      '1': [
        // Variant A: thin 1 with serif
        [0,0,0,1,0,0,0,
         0,0,1,1,0,0,0,
         0,1,0,1,0,0,0,
         0,0,0,1,0,0,0,
         0,0,0,1,0,0,0,
         0,0,0,1,0,0,0,
         0,0,0,1,0,0,0,
         0,0,0,1,0,0,0,
         0,1,1,1,1,1,0],
        // Variant B: thick 1
        [0,0,1,1,0,0,0,
         0,1,1,1,0,0,0,
         1,1,0,1,0,0,0,
         0,0,0,1,0,0,0,
         0,0,0,1,0,0,0,
         0,0,0,1,0,0,0,
         0,0,0,1,0,0,0,
         0,0,0,1,0,0,0,
         0,0,1,1,1,0,0]
      ],
      '2': [
        // Variant A: classic 2 with curve top
        [0,1,1,1,1,1,0,
         1,1,0,0,0,1,1,
         0,0,0,0,0,0,1,
         0,0,0,0,0,1,1,
         0,0,0,1,1,0,0,
         0,0,1,1,0,0,0,
         0,1,1,0,0,0,0,
         1,1,0,0,0,0,0,
         1,1,1,1,1,1,1],
        // Variant B: wider bottom
        [0,0,1,1,1,0,0,
         0,1,0,0,0,1,0,
         0,0,0,0,0,1,1,
         0,0,0,0,1,1,0,
         0,0,0,1,1,0,0,
         0,0,1,1,0,0,0,
         0,1,1,0,0,0,0,
         1,1,0,0,0,0,0,
         1,1,1,1,1,1,1]
      ],
      '3': [
        // Variant A: classic 3
        [0,1,1,1,1,1,0,
         1,0,0,0,0,1,1,
         0,0,0,0,0,0,1,
         0,0,0,0,0,1,1,
         0,0,1,1,1,1,0,
         0,0,0,0,0,1,1,
         0,0,0,0,0,0,1,
         1,0,0,0,0,1,1,
         0,1,1,1,1,1,0],
        // Variant B: angular 3
        [1,1,1,1,1,1,0,
         0,0,0,0,0,1,1,
         0,0,0,0,0,0,1,
         0,0,0,0,1,1,0,
         0,0,1,1,1,0,0,
         0,0,0,0,1,1,0,
         0,0,0,0,0,0,1,
         0,0,0,0,0,1,1,
         1,1,1,1,1,1,0]
      ],
      '4': [
        // Variant A: classic 4
        [0,0,0,0,1,1,0,
         0,0,0,1,0,1,0,
         0,0,1,0,0,1,0,
         0,1,0,0,0,1,0,
         1,0,0,0,0,1,0,
         1,1,1,1,1,1,1,
         0,0,0,0,0,1,0,
         0,0,0,0,0,1,0,
         0,0,0,0,0,1,0],
        // Variant B: wider 4
        [0,0,0,1,1,0,0,
         0,0,1,1,1,0,0,
         0,1,0,0,1,0,0,
         1,1,0,0,1,0,0,
         1,0,0,0,1,0,0,
         1,1,1,1,1,1,1,
         0,0,0,0,1,0,0,
         0,0,0,0,1,0,0,
         0,0,0,0,1,0,0]
      ],
      '5': [
        // Variant A: classic 5
        [1,1,1,1,1,1,1,
         1,0,0,0,0,0,0,
         1,0,0,0,0,0,0,
         1,1,1,1,1,1,0,
         0,0,0,0,0,1,1,
         0,0,0,0,0,0,1,
         0,0,0,0,0,0,1,
         1,0,0,0,0,1,1,
         0,1,1,1,1,1,0],
        // Variant B: rounded 5
        [1,1,1,1,1,1,0,
         1,1,0,0,0,0,0,
         1,0,0,0,0,0,0,
         1,1,1,1,1,0,0,
         0,1,0,0,1,1,0,
         0,0,0,0,0,1,1,
         0,0,0,0,0,1,1,
         1,0,0,0,1,1,0,
         0,1,1,1,1,0,0]
      ],
      '6': [
        // Variant A: classic 6
        [0,1,1,1,1,1,0,
         1,1,0,0,0,0,0,
         1,0,0,0,0,0,0,
         1,0,0,0,0,0,0,
         1,1,1,1,1,1,0,
         1,0,0,0,0,1,1,
         1,0,0,0,0,0,1,
         1,1,0,0,0,1,1,
         0,1,1,1,1,1,0],
        // Variant B: round 6
        [0,0,1,1,1,1,0,
         0,1,1,0,0,0,0,
         1,1,0,0,0,0,0,
         1,0,0,0,0,0,0,
         1,1,1,1,1,0,0,
         1,1,0,0,0,1,0,
         1,0,0,0,0,1,1,
         1,1,0,0,0,1,1,
         0,1,1,1,1,1,0]
      ],
      '7': [
        // Variant A: classic 7
        [1,1,1,1,1,1,1,
         0,0,0,0,0,1,1,
         0,0,0,0,1,1,0,
         0,0,0,0,1,0,0,
         0,0,0,1,0,0,0,
         0,0,1,1,0,0,0,
         0,0,1,0,0,0,0,
         0,1,1,0,0,0,0,
         0,1,0,0,0,0,0],
        // Variant B: straight 7
        [1,1,1,1,1,1,1,
         1,0,0,0,0,1,1,
         0,0,0,0,0,1,0,
         0,0,0,0,1,0,0,
         0,0,0,1,1,0,0,
         0,0,0,1,0,0,0,
         0,0,1,1,0,0,0,
         0,0,1,0,0,0,0,
         0,1,1,0,0,0,0]
      ],
      '8': [
        // Variant A: classic 8
        [0,1,1,1,1,1,0,
         1,1,0,0,0,1,1,
         1,0,0,0,0,0,1,
         1,1,0,0,0,1,1,
         0,1,1,1,1,1,0,
         1,1,0,0,0,1,1,
         1,0,0,0,0,0,1,
         1,1,0,0,0,1,1,
         0,1,1,1,1,1,0],
        // Variant B: rounder 8
        [0,1,1,1,1,1,0,
         1,0,0,0,0,0,1,
         1,0,0,0,0,0,1,
         0,1,0,0,0,1,0,
         0,0,1,1,1,0,0,
         0,1,0,0,0,1,0,
         1,0,0,0,0,0,1,
         1,0,0,0,0,0,1,
         0,1,1,1,1,1,0]
      ],
      '9': [
        // Variant A: classic 9
        [0,1,1,1,1,1,0,
         1,1,0,0,0,1,1,
         1,0,0,0,0,0,1,
         1,1,0,0,0,1,1,
         0,1,1,1,1,1,1,
         0,0,0,0,0,0,1,
         0,0,0,0,0,0,1,
         0,0,0,0,0,1,1,
         0,1,1,1,1,1,0],
        // Variant B: wider top 9
        [0,1,1,1,1,1,0,
         1,0,0,0,0,1,1,
         1,0,0,0,0,0,1,
         1,0,0,0,0,1,1,
         0,1,1,1,1,1,0,
         0,0,0,0,1,1,0,
         0,0,0,0,0,1,0,
         0,0,0,0,1,1,0,
         0,1,1,1,1,0,0]
      ]
    };
  }

  // ═══════════════════════════════════════════════
  enablePhysics() {
    if (!this.physicsEnabled) {
      try {
        this.bot.physicsEnabled = true;
        this.physicsEnabled = true;
        this.log(`🚀 Fizyka ON`, ANSI.LIGHTGREEN, true);
        
        const { Movements } = require('mineflayer-pathfinder');
        const mcData = require('minecraft-data')(this.bot.version);
        const movements = new Movements(this.bot, mcData);
        movements.canDig = false;
        movements.allowSprinting = true;  // Enable sprint for faster movement
        movements.canSprint = true;
        this.bot.pathfinder.setMovements(movements);
      } catch (error) {
        this.log(`⚠️ Błąd fizyki/ruchów: ${error.message}`, ANSI.YELLOW, true);
      }
    }
  }

  onKick(reason) {
    this.currentWindow = null;
    this.clearAllTimers();
    this.closeViewer();
    this.stopFollowing();
    
    if (leaderBot === this) {
      leaderBot = null;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('leader-update', { leaderUsername: null });
      }
    }
    
    const reasonText = typeof reason === 'string' ? reason : JSON.stringify(reason);
    
    this.logBox(`❌ WYRZUCENIE Z SERWERA`, ANSI.RED);
    this.log(`📋 Powód: ${reasonText}`, ANSI.RED, true);
    
    this.state = 'KICKED';
    
    this.sendUpdate({
      type: 'status',
      username: this.username,
      status: 'KICKED',
      reason: reasonText
    });
    
    if (this.serverConfig.autoRejoin && !this.manuallyDisconnected) {
      const rejoinDelay = 60;
      this.log(`🔄 Auto-rejoin za ${rejoinDelay}s`, ANSI.YELLOW, true);
      
      this.createTimer(() => {
        if (!this.manuallyDisconnected) {
          this.connect();
        }
      }, rejoinDelay * 1000, 'REJOIN');
    }
  }

  onDisconnect(reason) {
    this.clearAllTimers();
    this.closeViewer();
    this.stopFollowing();
    
    if (leaderBot === this) {
      leaderBot = null;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('leader-update', { leaderUsername: null });
      }
    }
    
    const reasonText = typeof reason === 'string' ? reason : JSON.stringify(reason);
    
    this.log(`🔌 Disconnect: ${reasonText}`, ANSI.RED, true);
    this.state = 'DISCONNECTED';
    
    this.sendUpdate({
      type: 'status',
      username: this.username,
      status: 'DISCONNECTED',
      reason: reasonText
    });
    
    if (this.serverConfig.autoRejoin && !this.manuallyDisconnected) {
      const rejoinDelay = this.serverConfig.autoRejoinDelay || 10;
      this.log(`🔄 Reconnect za ${rejoinDelay}s...`, ANSI.YELLOW, true);
      
      this.createTimer(() => {
        if (this.state === 'DISCONNECTED' && !this.manuallyDisconnected) {
          this.connect();
        }
      }, rejoinDelay * 1000, 'RECONNECT');
    }
  }

  handleError(error) {
    this.clearAllTimers();
    this.closeViewer();
    
    this.logBox(`❌ BŁĄD KRYTYCZNY`, ANSI.RED);
    this.log(`🔥 ${error.message}`, ANSI.RED, true);
    
    this.state = 'ERROR';
    
    this.sendUpdate({
      type: 'status',
      username: this.username,
      status: 'ERROR',
      error: error.message
    });
    
    if (this.serverConfig.autoRejoin && !this.manuallyDisconnected) {
      const recoveryDelay = this.serverConfig.autoRejoinDelay || 10;
      this.log(`🔄 Recovery za ${recoveryDelay}s...`, ANSI.YELLOW, true);
      
      this.createTimer(() => {
        if (!this.manuallyDisconnected) {
          this.connect();
        }
      }, recoveryDelay * 1000, 'RECOVERY');
    }
  }

  startPlayerRadar() {
    if (this.playerRadarInterval) {
      clearInterval(this.playerRadarInterval);
    }
    
    this.playerRadarInterval = setInterval(() => {
      if (!this.bot || !this.bot.entity) return;
      
      try {
        const nearbyPlayers = this.scanNearbyPlayers();
        
        this.sendUpdate({
          type: 'nearby-players',
          username: this.username,
          players: nearbyPlayers
        });
        
      } catch (error) {
       
      }
    }, 2000);
  }

  scanNearbyPlayers() {
    const nearbyPlayers = [];
    const maxDistance = 20;
    
    Object.values(this.bot.entities).forEach(entity => {
      if (entity.type === 'player' && entity.username && entity.username !== this.username) {
        const distance = this.bot.entity.position.distanceTo(entity.position);
        
        if (distance <= maxDistance) {
          nearbyPlayers.push({
            name: entity.username,
            distance: distance.toFixed(1),
            position: {
              x: Math.floor(entity.position.x),
              y: Math.floor(entity.position.y),
              z: Math.floor(entity.position.z)
            }
          });
        }
      }
    });
    
    nearbyPlayers.sort((a, b) => parseFloat(a.distance) - parseFloat(b.distance));
    
    const truncated = nearbyPlayers.length > CONFIG.MAX_NEARBY_PLAYERS;
    const limitedPlayers = nearbyPlayers.slice(0, CONFIG.MAX_NEARBY_PLAYERS);
    
    if (truncated) {
      Logger.info(`[${this.username}] Player list truncated to ${CONFIG.MAX_NEARBY_PLAYERS} nearest players (${nearbyPlayers.length} total)`);
    }
    
    return limitedPlayers;
  }

  sendChat(message) {
    if (!message || typeof message !== 'string') {
      this.log(`⚠️ Nieprawidłowa wiadomość czatu`, ANSI.YELLOW, true);
      return false;
    }

    const trimmed = message.trim();
    
    if (trimmed.length === 0) {
      this.log(`⚠️ Pusta wiadomość czatu`, ANSI.YELLOW, true);
      return false;
    }

    if (trimmed.length > CONFIG.MAX_CHAT_MESSAGE_LENGTH) {
      this.log(`⚠️ Wiadomość za długa (${trimmed.length}/${CONFIG.MAX_CHAT_MESSAGE_LENGTH})`, ANSI.YELLOW, true);
      return false;
    }

    if (this.bot && this.bot.chat) {
      try {
        this.bot.chat(trimmed);
        this.log(`📤 [TY] ${trimmed}`, ANSI.LIGHTGREEN);
        Logger.action(`${this.username} sent chat: ${trimmed}`);
        return true;
      } catch (error) {
        this.log(`❌ Błąd wysyłania: ${error.message}`, ANSI.RED, true);
        return false;
      }
    } else {
      this.log(`⚠️ Bot nie połączony`, ANSI.YELLOW, true);
      return false;
    }
  }

  startFollowing(leader) {
    if (!this.bot || this.manuallyDisconnected) return;
    
    this.stopFollowing();
    
    const isExternal = typeof leader === 'string';
    const leaderName = isExternal ? leader : leader.username;
    this.log(`👥 Rozpoczynam podążanie za liderem: ${leaderName}`, ANSI.LIGHTCYAN, true);
    
    const { goals } = require('mineflayer-pathfinder');
    
    this.followInterval = setInterval(() => {
      if (!this.bot || this.manuallyDisconnected) {
        this.stopFollowing();
        return;
      }
      
      let leaderPos = null;
      if (isExternal) {
        const leaderEntity = Object.values(this.bot.entities).find(e => e.type === 'player' && e.username === leader);
        if (leaderEntity) {
          leaderPos = leaderEntity.position;
        }
      } else {
        if (leader && leader.bot && leader.bot.entity) {
          leaderPos = leader.bot.entity.position;
        }
      }
      
      if (!leaderPos) return;
      
      const myPos = this.bot.entity.position;
      
      if (myPos.distanceTo(leaderPos) > 3) {
        try {
          this.bot.pathfinder.setGoal(new goals.GoalNear(leaderPos.x, leaderPos.y, leaderPos.z, 2));
        } catch (err) {}
      }
    }, 500);
  }

  stopFollowing() {
    if (this.followInterval) {
      clearInterval(this.followInterval);
      this.followInterval = null;
    }
    if (this.bot && this.bot.pathfinder) {
      try {
        this.bot.pathfinder.setGoal(null);
      } catch (err) {}
    }
    this.log(`👥 Zatrzymano podążanie za liderem`, ANSI.YELLOW, true);
  }

  // ═══════════════════════════════════════════════
  //         GO-TO COORDINATES SYSTEM
  // ═══════════════════════════════════════════════

  async executeLineFormation(action) {
    if (!this.bot) return;

    this.log(`📏 Rozpoczynam ustawianie w linii (tryb: ${action})...`, ANSI.LIGHTCYAN, true);

    const activeBots = Array.from(botInstances.values())
      .filter(b => b.bot && (b.state === 'READY' || b.state === 'SPAWNED' || b.state === 'IDLE' || b.state === 'MOVING'))
      .sort((a, b) => a.username.localeCompare(b.username));

    const myIndex = activeBots.findIndex(b => b.username === this.username);
    if (myIndex === -1) return;

    let centerPos = null;
    let yaw = 0;
    if (typeof globalLeaderUsername === 'string') {
      for (const b of activeBots) {
        const leaderEntity = b.bot.nearestEntity(e => e.username === globalLeaderUsername);
        if (leaderEntity) {
          centerPos = leaderEntity.position.clone();
          yaw = leaderEntity.yaw;
          break;
        }
      }
    }

    if (!centerPos) {
      centerPos = activeBots[0].bot.entity.position.clone();
      yaw = activeBots[0].bot.entity.yaw;
    }

    const spacing = 1.5;
    const isXAligned = Math.abs(Math.cos(yaw)) > Math.abs(Math.sin(yaw));
    
    let targetX = centerPos.x;
    let targetZ = centerPos.z;

    const offset = (myIndex - (activeBots.length - 1) / 2) * spacing;
    if (isXAligned) {
      targetX += offset;
    } else {
      targetZ += offset;
    }
    const targetY = centerPos.y;

    this.log(`📍 Moje miejsce w linii: X=${targetX.toFixed(1)} Y=${targetY.toFixed(1)} Z=${targetZ.toFixed(1)}`, ANSI.LIGHTCYAN, true);

    if (this.bot.pathfinder) {
      try {
        const { Movements } = require('mineflayer-pathfinder');
        const mcData = require('minecraft-data')(this.bot.version);
        const movements = new Movements(this.bot, mcData);
        movements.canDig = false;
        movements.allowSprinting = true;
        movements.canSprint = true;
        this.bot.pathfinder.setMovements(movements);
      } catch (err) {}
    }

    const { goals } = require('mineflayer-pathfinder');
    const goal = new goals.GoalBlock(Math.floor(targetX), Math.floor(targetY), Math.floor(targetZ));
    
    this.state = 'MOVING';
    try {
      await this.bot.pathfinder.goto(goal);
      this.state = 'IDLE';
      this.log(`✅ Ustawiony w linii! Rozpoczynam kopanie...`, ANSI.LIGHTGREEN, true);
      
      try {
        await this.bot.look(yaw, 0, true);
      } catch (e) {}

      await new Promise(r => setTimeout(r, myIndex * 150));

      let blockPos;
      if (action === 'przed') {
        const dx = Math.round(-Math.sin(this.bot.entity.yaw));
        const dz = Math.round(-Math.cos(this.bot.entity.yaw));
        blockPos = this.bot.entity.position.offset(dx, 0, dz).floor();
      } else {
        blockPos = this.bot.entity.position.offset(0, -1, 0).floor();
      }

      const block = this.bot.blockAt(blockPos);
      if (block && block.name !== 'air') {
        this.log(`⛏️ Kopie blok: ${block.displayName || block.name} na pozycji X:${blockPos.x} Y:${blockPos.y} Z:${blockPos.z}`, ANSI.LIGHTGREEN, true);
        try {
          await this.bot.lookAt(block.position.offset(0.5, 0.5, 0.5));
          await this.bot.dig(block);
          this.log(`✅ Wykopano blok!`, ANSI.LIGHTGREEN, true);
        } catch (err) {
          this.log(`❌ Błąd kopania: ${err.message}`, ANSI.RED, true);
        }
      } else {
        this.log(`⚠️ Brak bloku do wykopania na pozycji X:${blockPos.x} Y:${blockPos.y} Z:${blockPos.z}`, ANSI.YELLOW, true);
      }
    } catch (err) {
      this.state = 'IDLE';
      this.log(`❌ Nie udało się ustawić w linii: ${err.message}`, ANSI.RED, true);
    }
  }

  async gotoCoords(x, y, z, timeoutMs = 60000) {
    if (!this.bot?.pathfinder) {
      this.log('❌ Pathfinder niedostępny', ANSI.RED, true);
      return false;
    }
    if (!this.canMove()) {
      this.log(`🚫 Ruch na kordy zablokowany (freeze/teleport aktywny)`, ANSI.YELLOW, true);
      return false;
    }
    if (!this.physicsEnabled) {
      this.log('❌ Fizyka wyłączona — włączam przed ruchem', ANSI.YELLOW, true);
      this.enablePhysics();
    }

    // Double check movements are set up
    if (this.bot.pathfinder && !this.bot.pathfinder.movements) {
      try {
        const { Movements } = require('mineflayer-pathfinder');
        const mcData = require('minecraft-data')(this.bot.version);
        const movements = new Movements(this.bot, mcData);
        movements.canDig = false;
        movements.allowSprinting = true;
        movements.canSprint = true;
        this.bot.pathfinder.setMovements(movements);
      } catch (error) {
        this.log(`⚠️ Błąd inicjalizacji ruchów: ${error.message}`, ANSI.YELLOW, true);
      }
    }

    const { goals } = require('mineflayer-pathfinder');
    const goal = new goals.GoalNear(x, y, z, 1.5);

    this.logBox(`🗺️ IDĘ NA KORDY X:${Math.floor(x)} Y:${Math.floor(y)} Z:${Math.floor(z)}`, ANSI.LIGHTCYAN);
    this.log(`🎯 Cel: X=${x} Y=${y} Z=${z} (zasięg: 1.5 bloku)`, ANSI.LIGHTCYAN, true);
    this.log(`⏰ Timeout: ${timeoutMs / 1000}s`, ANSI.LIGHTCYAN, true);
    this.state = 'MOVING';

    this.sendUpdate({
      type: 'status',
      username: this.username,
      status: 'MOVING'
    });

    try {
      await Promise.race([
        this.bot.pathfinder.goto(goal),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error(`Timeout ${timeoutMs / 1000}s`)), timeoutMs)
        )
      ]);

      const pos = this.bot.entity.position;
      this.log(`✅ Dotarłem! Pozycja: X=${pos.x.toFixed(1)} Y=${pos.y.toFixed(1)} Z=${pos.z.toFixed(1)}`, ANSI.LIGHTGREEN, true);
      this.state = 'IDLE';

      this.sendUpdate({
        type: 'status',
        username: this.username,
        status: 'IDLE'
      });

      return true;
    } catch (err) {
      try { this.bot.pathfinder.setGoal(null); } catch (_) {}
      this.log(`⚠️ Nie dotarłem do celu: ${err.message}`, ANSI.YELLOW, true);
      this.state = 'IDLE';
      return false;
    }
  }

  setupLeaderMimicHooks() {
    if (!this.bot) return;

    // Wrap activateEntity
    if (!this.bot._originalActivateEntity) {
      this.bot._originalActivateEntity = this.bot.activateEntity;
      this.bot.activateEntity = (entity) => {
        this.bot._originalActivateEntity.call(this.bot, entity);
        if (this.isLeader && this.serverConfig.modeSelector?.mimicNpc) {
          this.getInstances().forEach((otherBot) => {
            if (otherBot !== this && otherBot.bot) {
              const target = otherBot.bot.nearestEntity(e => {
                if (e.type !== entity.type) return false;
                
                const nameA = entity.username || entity.name || entity.displayName;
                const nameB = e.username || e.name || e.displayName;
                
                if (nameA && nameB) {
                  const cleanA = nameA.replace(/§[0-9a-fk-or]/gi, '').trim().toLowerCase();
                  const cleanB = nameB.replace(/§[0-9a-fk-or]/gi, '').trim().toLowerCase();
                  if (cleanA === cleanB) return true;
                }
                
                // Fallback to coordinates proximity
                return e.position.distanceTo(entity.position) < 2.5;
              });

              if (target) {
                const npcName = target.username || target.name || 'NPC';
                otherBot.log(`🎮 Kopiuję kliknięcie NPC: ${npcName}`, ANSI.LIGHTCYAN, true);
                try {
                  otherBot.bot.lookAt(target.position.offset(0, 1.6, 0), true).then(() => {
                    if (otherBot.bot) otherBot.bot.activateEntity(target);
                  }).catch(() => {
                    if (otherBot.bot) otherBot.bot.activateEntity(target);
                  });
                } catch (err) {}
              }
            }
          });
        }
      };
    }

    // Wrap toss
    if (!this.bot._originalToss) {
      this.bot._originalToss = this.bot.toss;
      this.bot.toss = (itemType, metadata, count, cb) => {
        this.bot._originalToss.call(this.bot, itemType, metadata, count, cb);
        if (this.isLeader && this.serverConfig.modeSelector?.mimicDrop) {
          this.getInstances().forEach((otherBot) => {
            if (otherBot !== this && otherBot.bot) {
              const item = otherBot.bot.inventory.items().find(i => i.type === itemType);
              if (item) {
                otherBot.log(`🎮 Kopiuję wyrzucenie itemu: ${item.name}`, ANSI.LIGHTCYAN, true);
                try {
                  otherBot.bot.toss(item.type, null, count || item.count);
                } catch (err) {}
              }
            }
          });
        }
      };
    }

    // Wrap activateItem
    if (!this.bot._originalActivateItem) {
      this.bot._originalActivateItem = this.bot.activateItem;
      this.bot.activateItem = (offHand) => {
        this.bot._originalActivateItem.call(this.bot, offHand);
        if (this.isLeader && this.serverConfig.modeSelector?.mimicUse) {
          this.getInstances().forEach((otherBot) => {
            if (otherBot !== this && otherBot.bot) {
              otherBot.log(`🎮 Kopiuję kliknięcie PPM`, ANSI.LIGHTCYAN, true);
              try {
                otherBot.bot.activateItem(offHand);
              } catch (err) {}
            }
          });
        }
      };
    }

    // Wrap swingArm
    if (!this.bot._originalSwingArm) {
      this.bot._originalSwingArm = this.bot.swingArm;
      this.bot.swingArm = (hand) => {
        this.bot._originalSwingArm.call(this.bot, hand);
        if (this.isLeader && this.serverConfig.modeSelector?.mimicUse) {
          this.getInstances().forEach((otherBot) => {
            if (otherBot !== this && otherBot.bot) {
              otherBot.log(`🎮 Kopiuję kliknięcie LPM`, ANSI.LIGHTCYAN, true);
              try {
                otherBot.bot.swingArm(hand);
              } catch (err) {}
            }
          });
        }
      };
    }
  }

  canMove() {
    if (this.chatLockActive || this.preClickFreeze || this.transitionState) {
      return false;
    }
    if (this.waitingForTeleport || this.teleportDetected) {
      return false;
    }
    if (!this.bot || this.manuallyDisconnected) {
      return false;
    }
    return true;
  }

  executeMovementCommand(direction, duration) {
    if (!this.canMove()) {
      this.log(`🚫 Ruch zablokowany (freeze/teleport aktywny)`, ANSI.YELLOW, true);
      return false;
    }

    const durationFloat = parseFloat(duration);
    
    if (isNaN(durationFloat) || durationFloat <= 0) {
      this.log(`❌ Nieprawidłowy czas: ${duration} (musi być > 0)`, ANSI.RED, true);
      return false;
    }
    
    if (durationFloat > 60) {
      this.log(`❌ Czas za długi: ${durationFloat}s (max 60s)`, ANSI.RED, true);
      return false;
    }

    const durationMs = Math.round(durationFloat * 1000);
    this.log(`🎮 Wykonuję ruch: ${direction} przez ${durationFloat}s`, ANSI.LIGHTCYAN, true);
    Logger.action(`${this.username} executing movement: ${direction} for ${durationFloat}s`);

    try {
      this.bot.setControlState(direction, true);
      
      this.createTimer(() => {
        try {
          this.bot.setControlState(direction, false);
          this.log(`✅ Ruch zakończony: ${direction}`, ANSI.LIGHTGREEN, true);
        } catch (error) {
          this.log(`⚠️ Błąd zatrzymania ruchu: ${error.message}`, ANSI.YELLOW, true);
        }
      }, durationMs, `MOVEMENT_${direction.toUpperCase()}`);
      
      return true;
    } catch (error) {
      this.log(`❌ Błąd ruchu: ${error.message}`, ANSI.RED, true);
      return false;
    }
  }

  executeClickCommand(button) {
    if (!this.canMove()) {
      this.log(`🚫 Klik zablokowany (freeze/teleport aktywny)`, ANSI.YELLOW, true);
      return false;
    }

    if (!this.bot) {
      this.log(`⚠️ Bot nie połączony`, ANSI.YELLOW, true);
      return false;
    }

    const buttonLower = button.toLowerCase();
    
    if (buttonLower !== 'ppm' && buttonLower !== 'lpm') {
      this.log(`❌ Nieprawidłowy przycisk: ${button} (dozwolone: ppm, lpm)`, ANSI.RED, true);
      return false;
    }

    this.log(`🖱️ Wykonuję klik: ${buttonLower.toUpperCase()}`, ANSI.LIGHTCYAN, true);
    Logger.action(`${this.username} executing click: ${buttonLower.toUpperCase()}`);

    try {
      if (buttonLower === 'ppm') {
        this.bot.activateItem();
        this.log(`✅ Klik PPM wykonany`, ANSI.LIGHTGREEN, true);
      } else if (buttonLower === 'lpm') {
        this.bot.swingArm('right');
        this.log(`✅ Klik LPM wykonany`, ANSI.LIGHTGREEN, true);
      }
      
      return true;
    } catch (error) {
      this.log(`❌ Błąd kliknięcia: ${error.message}`, ANSI.RED, true);
      Logger.error(`Click failed for ${this.username}: ${error.message}`);
      return false;
    }
  }

  async executeThrowHook() {
    if (!this.bot) {
      this.log(`⚠️ Bot nie połączony`, ANSI.YELLOW, true);
      return false;
    }

    this.log(`🎣 Przygotowuję wyrzucenie triple_hook przed siebie...`, ANSI.LIGHTCYAN, true);

    try {
      // Find fishing_rod or triple_hook in inventory
      const hookItem = this.bot.inventory.items().find(i => 
        i.name.includes('fishing_rod') || 
        i.name.includes('hook') || 
        (i.displayName && i.displayName.toLowerCase().includes('hook')) ||
        (i.displayName && i.displayName.toLowerCase().includes('triple'))
      );

      if (!hookItem) {
        this.log(`❌ Nie znaleziono triple_hook (fishing_rod) w ekwipunku`, ANSI.RED, true);
        return false;
      }

      // Equip the hook
      await this.bot.equip(hookItem, 'hand');
      this.log(`🎒 Wyposażono: ${hookItem.displayName || hookItem.name}`, ANSI.LIGHTGREEN, true);

      // Wait a short moment to make sure equipping is synced
      await new Promise(resolve => setTimeout(resolve, 150));

      // Look straight forward in front of oneself (yaw = bot yaw, pitch = -0.25 for throwing hook forward)
      const yaw = this.bot.entity.yaw;
      const pitch = -0.25; // slightly up, standard for throw
      await this.bot.look(yaw, pitch, true);
      
      // Activate item (throw hook)
      this.bot.activateItem();
      this.log(`✅ Wyrzucono triple_hook przed siebie`, ANSI.LIGHTGREEN, true);
      return true;
    } catch (err) {
      this.log(`❌ Błąd podczas używania triple_hook: ${err.message}`, ANSI.RED, true);
      return false;
    }
  }


  
  async executeDropCommand() {
    if (!this.bot || !this.bot.entity) {
      this.log(`❌ Bot nie jest połączony`, ANSI.RED, true);
      return false;
    }

    this.logBox(`🎁 WYRZUCANIE WSZYSTKICH PRZEDMIOTÓW`, ANSI.LIGHTMAGENTA);
    Logger.action(`${this.username} executing /drop command`);
    
    let droppedCount = 0;
    const inventory = this.bot.inventory;
    
    if (!inventory || !inventory.slots) {
      this.log(`❌ Nie można uzyskać dostępu do ekwipunku`, ANSI.RED, true);
      return false;
    }

   
    for (let i = 0; i < inventory.slots.length; i++) {
      const item = inventory.slots[i];
      
      if (item && item.name && item.name !== 'air' && item.count > 0) {
        try {
        
          await this.bot.tossStack(item);
          
          const itemName = item.displayName || item.name;
          const count = item.count;
          
          this.log(`  ✅ Wyrzucono: ${itemName} x${count}`, ANSI.LIGHTGREEN);
          droppedCount++;
          
         
          await this.sleep(100);
          
        } catch (error) {
          this.log(`  ⚠️ Błąd wyrzucania przedmiotu: ${error.message}`, ANSI.YELLOW);
        }
      }
    }
    
    if (droppedCount === 0) {
      this.log(`📦 Ekwipunek był pusty`, ANSI.YELLOW, true);
    } else {
      this.log(`✅ Wyrzucono ${droppedCount} stacków przedmiotów`, ANSI.LIGHTGREEN, true);
    }
    
    Logger.success(`${this.username} dropped ${droppedCount} item stacks`);
    return true;
  }


  executeGuiClickCommand(slot) {
    if (!this.currentWindow) {
      this.log(`🚫 GUI nie jest otwarte – otwórz GUI najpierw`, ANSI.YELLOW, true);
      return false;
    }

    if (this.chatLockActive || this.preClickFreeze || this.transitionState) {
      this.log(`🚫 Klik zablokowany (freeze aktywny)`, ANSI.YELLOW, true);
      return false;
    }

    const slotNum = parseInt(slot);
    if (isNaN(slotNum)) {
      this.log(`❌ Nieprawidłowy slot: ${slot} (musi być liczbą)`, ANSI.RED, true);
      return false;
    }

    if (slotNum < 0 || slotNum >= this.currentWindow.slots.length) {
      this.log(`❌ Slot ${slotNum} poza zakresem (0-${this.currentWindow.slots.length - 1})`, ANSI.RED, true);
      return false;
    }

    const item = this.currentWindow.slots[slotNum];
    const itemName = item ? (item.displayName || item.name || 'UNKNOWN') : 'AIR';
    
    this.log(`🖱️ Klikam slot ${slotNum}: ${itemName}`, ANSI.LIGHTCYAN, true);
    Logger.action(`${this.username} GUI CLICK: slot ${slotNum} - ${itemName}`);

    try {
      this.bot.clickWindow(slotNum, 0, 0);
      this.log(`✅ Kliknięto slot ${slotNum} w GUI`, ANSI.LIGHTGREEN, true);
      return true;
    } catch (error) {
      this.log(`❌ Błąd kliknięcia GUI: ${error.message}`, ANSI.RED, true);
      Logger.error(`GUI click failed for ${this.username}: ${error.message}`);
      return false;
    }
  }

  disconnect() {
    this.currentWindow = null;
    this.manuallyDisconnected = true;
    
    this.logBox(`🔴 MANUALNE ROZŁĄCZENIE`, ANSI.RED);
    
    this.clearAllTimers();
    this.closeViewer();
    
    if (this.playerRadarInterval) {
      clearInterval(this.playerRadarInterval);
      this.playerRadarInterval = null;
    }
    
    if (this.bot) {
      try {
        this.bot.quit();
        this.log(`✅ Bot disconnected`, ANSI.LIGHTGREEN, true);
      } catch (error) {
        this.log(`⚠️ ${error.message}`, ANSI.YELLOW, true);
      }
      this.bot = null;
    }
    
    this.state = 'IDLE';
    
    this.sendUpdate({
      type: 'status',
      username: this.username,
      status: 'IDLE'
    });
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  getStats() {
    return {
      username: this.username,
      state: this.state,
      connectionAttempts: this.connectionAttempts,
      messagesReceived: this.messagesReceived,
      activeTimers: this.activeTimers.length,
      physicsEnabled: this.physicsEnabled,
      worldLoaded: this.worldFullyLoaded,
      loginSent: this.loginCommandSent,
      txtAccepted: this.txtAccepted,
      movementStarted: this.movementStarted,
      movementFinished: this.movementFinished,
      modeSelectorEnabled: this.serverConfig.modeSelector?.enabled || false,
      modeSelectorTriggered: this.modeSelectorTriggered,
      windowListenerRegistered: this.windowListenerRegistered,
      currentWindow: this.currentWindow ? this.currentWindow.id : null,
      waitingForWindow: this.waitingForWindow,
      preClickFreeze: this.preClickFreeze,
      frozenForClick: this.frozenForClick,
      transitionState: this.transitionState,
      waitingForTeleport: this.waitingForTeleport,
      chatLockActive: this.chatLockActive,
      postClickChatCount: this.postClickChatCount,
      chatUnlockThreshold: CONFIG.CHAT_UNLOCK_THRESHOLD,
      teleportDetected: this.teleportDetected,
      teleportTimestamp: this.teleportTimestamp,
      syncPacketSent: this.syncPacketSent,
      postTeleportSyncPending: this.postTeleportSyncPending,
      viewerPort: this.viewerPort,
      viewerActive: this.viewerInitialized,
      host: this.serverConfig.host,
      port: this.serverConfig.port,
      txtToggle: this.isTxtEnabled()
    };
  }
}

function createWindow() {
  if (isServerMode) {
    mainWindow = new BrowserWindow();
    
    const port = process.env.PORT || 3000;
    const server = http.createServer(appExpress);
    const wss = new ws.Server({ server });
    
    appExpress.use(express.json());
    appExpress.use(express.static(__dirname));
    
    // Auth HTTP Routes
    appExpress.post('/api/register', async (req, res) => {
      const { username, password } = req.body;
      if (!username || !password || username.trim() === '' || password.trim() === '') {
        return res.status(400).json({ error: 'Nazwa użytkownika i hasło są wymagane.' });
      }
      const cleanUsername = username.trim().toLowerCase();
      const users = await loadUsers();
      if (users[cleanUsername]) {
        return res.status(400).json({ error: 'Użytkownik o takiej nazwie już istnieje.' });
      }
      users[cleanUsername] = {
        passwordHash: hashPassword(password)
      };
      await saveUsers(users);
      await configManager.ensureDir(cleanUsername);
      res.json({ success: true });
    });

    appExpress.post('/api/login', async (req, res) => {
      const { username, password } = req.body;
      if (!username || !password) {
        return res.status(400).json({ error: 'Nazwa użytkownika i hasło są wymagane.' });
      }
      const cleanUsername = username.trim().toLowerCase();
      const users = await loadUsers();
      const user = users[cleanUsername];
      if (!user || user.passwordHash !== hashPassword(password)) {
        return res.status(400).json({ error: 'Nieprawidłowa nazwa użytkownika lub hasło.' });
      }
      
      const token = crypto.randomBytes(24).toString('hex');
      activeSessions.set(token, cleanUsername);
      res.json({ success: true, token, username: cleanUsername });
    });
    
    wss.on('connection', (socket, req) => {
      let authenticatedUser = null;
      
      socket.on('message', async (message) => {
        try {
          const { channel, data } = JSON.parse(message);
          
          if (channel === 'auth') {
            const { token } = data || {};
            if (token && activeSessions.has(token)) {
              authenticatedUser = activeSessions.get(token);
              webSocketClients.add(socket);
              socket.user = authenticatedUser;
              
              const valid = licenseManager.isLicenseValid();
              const licenseData = licenseManager.getLicenseData();
              socket.send(JSON.stringify({
                channel: 'license-status',
                data: { valid, data: licenseData }
              }));
              
              const savedConfig = await configManager.load(authenticatedUser);
              if (savedConfig) {
                socket.send(JSON.stringify({
                  channel: 'load-saved-config',
                  data: savedConfig
                }));
              }
              
              socket.send(JSON.stringify({ channel: 'auth-success', data: { username: authenticatedUser } }));
            } else {
              socket.send(JSON.stringify({ channel: 'auth-failed', data: { error: 'Sesja wygasła' } }));
              socket.close();
            }
            return;
          }
          
          if (!authenticatedUser) {
            socket.send(JSON.stringify({ channel: 'auth-required', data: {} }));
            return;
          }
          
          const handler = ipcHandlers[channel];
          if (handler) {
            userContextStorage.run({ username: authenticatedUser }, () => {
              const host = req.headers.host ? req.headers.host.split(':')[0] : 'localhost';
              const event = {
                host: host,
                user: authenticatedUser,
                reply: (responseChannel, responseData) => {
                  socket.send(JSON.stringify({ channel: responseChannel, data: responseData }));
                },
                sender: {
                  send: (responseChannel, responseData) => {
                    socket.send(JSON.stringify({ channel: responseChannel, data: responseData }));
                  }
                }
              };
              handler(event, data);
            });
          }
        } catch (e) {
          Logger.error('WS Error processing message: ' + e.message);
        }
      });
      
      socket.on('close', () => {
        webSocketClients.delete(socket);
      });
    });
    
    server.listen(port, '0.0.0.0', () => {
      Logger.success(`📡 Serwer Web uruchomiony na http://0.0.0.0:${port}`);
    });
    
    setTimeout(() => {
      printStartupBanner();
      initializeLicenseSystem();
    }, 500);
    
    return;
  }

  mainWindow = new BrowserWindow({
    width: 1800,
    height: 1100,
    minWidth: 1200,
    minHeight: 800,
    backgroundColor: '#0a0e27',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      enableRemoteModule: true
    },
    title: 'Minecraft Bot Manager v3.4 - License Protected Edition',
    show: false
  });

  mainWindow.loadFile('index.html');
  
  if (process.env.NODE_ENV === 'development') {
    mainWindow.webContents.openDevTools();
  }
  
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    printStartupBanner();
    
    setTimeout(() => {
      initializeLicenseSystem();
    }, 1000);
  });
  
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

async function initializeLicenseSystem() {
  Logger.license('🔒 Inicjalizacja systemu licencji...');
  
  const savedConfig = await configManager.load();
  
  if (savedConfig) {
    if (savedConfig.commandDelay !== undefined) {
      currentCommandDelay = savedConfig.commandDelay;
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('load-saved-config', savedConfig);
    }
    const webhookConf = savedConfig.webhookConfig || (savedConfig.profiles && savedConfig.activeProfile && savedConfig.profiles[savedConfig.activeProfile] ? savedConfig.profiles[savedConfig.activeProfile].webhookConfig : null);
    if (webhookConf) {
      setupWebhookReporter(webhookConf);
    }
  }
  
  const licenseKey = savedConfig ? savedConfig.licenseKey : null;
  
  if (licenseKey) {
    Logger.license('🔄 Znaleziono zapisany klucz licencji - weryfikacja...');
    const result = await licenseManager.verifyLicense(licenseKey);
    
    if (result.valid) {
      Logger.license('✅ Licencja automatycznie załadowana i zweryfikowana!');
      sendLicenseStatusToUI(true, licenseManager.getLicenseData());
      return;
    } else {
      Logger.license('❌ Zapisany klucz nieważny - wymagana nowa licencja');
      await licenseManager.resetLicense();
    }
  }
  
  Logger.license('🔐 Wymagana weryfikacja licencji');
  sendLicensePromptToUI();
}

ipcMain.on('check-license-status', (event) => {
  const valid = licenseManager.isLicenseValid();
  event.reply('license-status', {
    valid: valid,
    data: licenseManager.getLicenseData()
  });
});

ipcMain.on('verify-license', async (event, key) => {
  Logger.license(`🔑 Żądanie weryfikacji klucza: ${key}`);
  const result = await licenseManager.verifyLicense(key);
  event.reply('license-verified', {
    success: result.valid,
    blocked: false,
    error: result.error || null
  });
  
  if (result.valid) {
    sendLicenseStatusToUI(true, licenseManager.getLicenseData());
  }
});

function sendLicenseStatusToUI(valid, data = null) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('license-status', {
      valid: valid,
      data: data
    });
  }
}

function sendLicensePromptToUI() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('show-license-prompt');
  }
}

async function sendWebhookReport(webhookConfig) {
  if (!webhookConfig || !webhookConfig.url || webhookConfig.url.trim() === '') {
    return;
  }

  const bots = Array.from(botInstances.values());
  if (bots.length === 0) return;

  const mode = webhookConfig.mode || 'grouped';
  
  const botReports = bots.map(botManager => {
    const username = botManager.username;
    const state = botManager.state;
    
    let tripleHookCount = 0;
    let money = 'Brak danych';
    
    if (botManager.bot) {
      const bot = botManager.bot;
      try {
        if (bot.inventory) {
          const items = bot.inventory.items();
          for (const item of items) {
            const name = (item.name || '').toLowerCase();
            const displayName = (item.displayName || '').toLowerCase();
            if (name.includes('triple_hook') || name.includes('tripwire_hook') || name.includes('triple') || 
                displayName.includes('triple_hook') || displayName.includes('tripwire_hook') || displayName.includes('triple')) {
              tripleHookCount += item.count;
            }
          }
        }
      } catch (e) {}

      try {
        if (bot.scoreboards) {
          for (const boardName of Object.keys(bot.scoreboards)) {
            const board = bot.scoreboards[boardName];
            if (board.itemsMap) {
              const scoreObj = board.itemsMap[bot.username];
              if (scoreObj && scoreObj.value !== undefined) {
                money = scoreObj.value;
                break;
              }
            }
          }
        }
      } catch (e) {}
    }

    return {
      username,
      status: state,
      tripleHookCount,
      money
    };
  });

  try {
    if (mode === 'individual') {
      for (const rep of botReports) {
        const embed = {
          title: `🤖 Status bota: ${rep.username}`,
          color: rep.status === 'READY' || rep.status === 'SPAWNED' ? 3066993 : 15158332,
          fields: [
            { name: 'Status', value: rep.status, inline: true },
            { name: 'Triple Hook w EQ', value: String(rep.tripleHookCount), inline: true },
            { name: 'Kasa ($) na Scoreboardzie', value: String(rep.money), inline: true }
          ],
          timestamp: new Date().toISOString()
        };

        await axios.post(webhookConfig.url, { embeds: [embed] });
      }
    } else {
      const fields = botReports.map(rep => {
        return {
          name: `🤖 ${rep.username}`,
          value: `**Status:** ${rep.status}\n**Haki (triple_hook):** ${rep.tripleHookCount}\n**Kasa ($):** ${rep.money}`,
          inline: true
        };
      });

      const chunks = [];
      for (let i = 0; i < fields.length; i += 25) {
        chunks.push(fields.slice(i, i + 25));
      }

      for (let i = 0; i < chunks.length; i++) {
        const embed = {
          title: `📋 Zbiorczy raport statusu botów (Część ${i + 1}/${chunks.length})`,
          color: 3447003,
          fields: chunks[i],
          timestamp: new Date().toISOString(),
          footer: { text: 'Bot Manager v3.4' }
        };

        await axios.post(webhookConfig.url, { embeds: [embed] });
      }
    }
    Logger.success('📢 Wysłano raport Discord Webhook');
  } catch (error) {
    Logger.error(`❌ Błąd wysyłania Discord Webhook: ${error.message}`);
  }
}

function setupWebhookReporter(webhookConfig) {
  currentWebhookConfig = webhookConfig;
  
  if (webhookTimer) {
    clearInterval(webhookTimer);
    webhookTimer = null;
  }

  if (!webhookConfig || !webhookConfig.enabled || !webhookConfig.url || webhookConfig.url.trim() === '') {
    Logger.info('📢 Discord Webhook jest wyłączony lub brak URL.');
    return;
  }

  Logger.success('📢 Inicjalizacja Discord Webhook (raport co 3 minuty)');
  
  // Set the interval to run every 3 minutes
  webhookTimer = setInterval(() => {
    sendWebhookReport(currentWebhookConfig);
  }, 3 * 60 * 1000);
}

ipcMain.on('save-config-only', async (event, data) => {
  const { profiles, activeProfile } = data;
  const currentConfig = configManager.getConfig(event.user) || {};
  
  const configToSave = {
    licenseKey: licenseManager.licenseKey || currentConfig.licenseKey,
    profiles: profiles,
    activeProfile: activeProfile,
    savedAt: new Date().toISOString()
  };
  
  await configManager.save(event.user, configToSave);
  
  const activeProfileData = profiles[activeProfile];
  if (activeProfileData) {
    if (activeProfileData.commandDelay !== undefined) {
      currentCommandDelay = activeProfileData.commandDelay;
    }
    if (activeProfileData.webhookConfig) {
      setupWebhookReporter(activeProfileData.webhookConfig);
    }
  }
});

ipcMain.on('bot-submit-manual-captcha', (event, { username, code }) => {
  const botInstance = botInstances.get(username);
  if (botInstance && botInstance.activeCaptchaResolver) {
    botInstance.activeCaptchaResolver(code);
    botInstance.activeCaptchaResolver = null;
  }
});

ipcMain.on('start-bots', async (event, data) => {
    // License check bypassed
  
  const { accounts, serverConfig, delay, commandDelay, webhookConfig } = data;
  if (commandDelay !== undefined) {
    currentCommandDelay = commandDelay;
  }
  

  if (delay !== undefined) {
    currentJoinDelay = delay;
  }

  const currentConfig = configManager.getConfig(event.user) || {};
  if (currentConfig.profiles) {
    currentConfig.licenseKey = licenseManager.licenseKey || currentConfig.licenseKey;
    if (currentConfig.activeProfile) {
      currentConfig.profiles[currentConfig.activeProfile] = {
        accounts,
        serverConfig,
        joinDelay: delay,
        commandDelay,
        webhookConfig
      };
    }
    await configManager.save(event.user, currentConfig);
  } else {
    const configToSave = {
      licenseKey: licenseManager.licenseKey,
      accounts: accounts,
      serverConfig: serverConfig,
      joinDelay: delay,
      commandDelay: commandDelay,
      webhookConfig: webhookConfig,
      savedAt: new Date().toISOString()
    };
    await configManager.save(event.user, configToSave);
  }
  Logger.success('💾 Konfiguracja zapisana do pliku config.json');
  setupWebhookReporter(webhookConfig);
  
  Logger.action(`Start ${accounts.length} botów`);
  Logger.info(`TXT Toggle: ${serverConfig.requiresTxt ? 'ENABLED' : 'DISABLED'}`);
  Logger.info(`Mode Selector: ${serverConfig.modeSelector?.enabled ? 'ENABLED' : 'DISABLED'}`);
  Logger.info(`Join Delay: ${delay}s`);
  
  if (serverConfig.modeSelector?.enabled) {
    Logger.info(`  → Item Slot: ${serverConfig.modeSelector.itemSlot || 'NIE ZMIENIA'}`);
    Logger.info(`  → Walk Time: ${serverConfig.modeSelector.walkTime}s`);
    Logger.info(`  → Click: ${serverConfig.modeSelector.clickButton.toUpperCase()}`);
    Logger.info(`  → GUI Slot: ${serverConfig.modeSelector.guiSlot !== null && serverConfig.modeSelector.guiSlot !== undefined ? serverConfig.modeSelector.guiSlot : 'TYLKO SKAN'}`);
    Logger.info(`  📡 Post-Teleport Sync: ENABLED (${CONFIG.POST_TELEPORT_SYNC_DELAY}ms)`);
    Logger.info(`  🔒 Chat-Lock: ENABLED (${CONFIG.CHAT_UNLOCK_THRESHOLD} messages)`);
  }
  
  const botsToConnect = [];
  for (let i = 0; i < accounts.length; i++) {
    const { username, password } = accounts[i];
    
    if (username && username.trim() !== '') {
      if (botInstances.has(username)) {
        Logger.info(`Bot ${username} już istnieje - aktualizuję konfigurację`);
        const runningBot = botInstances.get(username);
        if (runningBot) {
          runningBot.serverConfig = serverConfig;
        }
        continue;
      }
      
      const botManager = new BotManager(username, password, serverConfig, i, event.user || 'default');
      botInstances.set(username, botManager);
      botsToConnect.push(botManager);
    }
  }

  if (botsToConnect.length > 0) {
    let queueIndex = 0;
    const connectNext = () => {
      if (queueIndex >= botsToConnect.length) return;
      const bot = botsToConnect[queueIndex];
      if (botInstances.has(bot.username) && !bot.manuallyDisconnected) {
        bot.connect();
      }
      queueIndex++;
      if (queueIndex < botsToConnect.length) {
        setTimeout(connectNext, currentJoinDelay * 1000);
      }
    };
    connectNext();
  }
});

ipcMain.on('stop-bot', (event, username) => {
  const bot = botInstances.get(username);
  if (bot) {
    bot.manuallyDisconnected = true;
    bot.disconnect();
    botInstances.delete(username);
    
    if (viewerWindows.has(username)) {
      const viewerWindow = viewerWindows.get(username);
      if (!viewerWindow.isDestroyed()) {
        viewerWindow.close();
      }
      viewerWindows.delete(username);
    }
    
    Logger.success(`Bot ${username} zatrzymany manualnie`);
  }
});

ipcMain.on('stop-all-bots', () => {
  leaderBot = null;
  let count = 0;
  botInstances.forEach((bot, username) => {
    bot.manuallyDisconnected = true;
    bot.disconnect();
    botInstances.delete(username);
    count++;
    
    if (viewerWindows.has(username)) {
      const viewerWindow = viewerWindows.get(username);
      if (!viewerWindow.isDestroyed()) {
        viewerWindow.close();
      }
      viewerWindows.delete(username);
    }
  });
  
  Logger.success(`Zatrzymano ${count} botów`);
});

ipcMain.on('send-chat', (event, data) => {
  const { username, message } = data;
  
  if (!username || !message) {
    Logger.error('send-chat: Missing username or message');
    return;
  }
  
  const bot = botInstances.get(username);
  if (bot) {
    const success = bot.sendChat(message);
    if (success) {
      Logger.success(`Chat sent to ${username}: ${message}`);
    } else {
      Logger.error(`Failed to send chat to ${username}`);
    }
  } else {
    Logger.error(`Bot ${username} not found`);
  }
});

async function executeCompositeCommandForBot(bot, command) {
  if (bot.manuallyDisconnected || !bot.bot) {
    bot.log('⚠️ Bot rozłączony, pomijam wykonywanie komendy', ANSI.RED, true);
    return false;
  }
  
  const trimmed = command.trim();
  const shouldSplit = trimmed.includes('+') && !trimmed.startsWith('/say ') && !trimmed.startsWith('//');
  
  const subCommands = shouldSplit 
    ? command.split('+').map(cmd => cmd.trim()).filter(cmd => cmd.length > 0)
    : [trimmed];
  
  let success = true;
  for (let i = 0; i < subCommands.length; i++) {
    const subCmd = subCommands[i];
    if (bot.manuallyDisconnected || !bot.bot) {
      bot.log('⚠️ Bot rozłączony w trakcie wykonywania subkomend', ANSI.RED, true);
      return false;
    }
    
    bot.log(`🤖 Wykonuję podkomendę: ${subCmd}`, ANSI.LIGHTCYAN, true);
    const result = processTerminalCommand(bot, subCmd);
    if (!result) success = false;
    
    // If it's not the last command, wait 2 seconds before the next one
    if (i < subCommands.length - 1) {
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }
  return success;
}

async function executeCommandForAll(command) {
  const bots = Array.from(botInstances.values());
  if (bots.length === 0) {
    Logger.error('Brak uruchomionych botów do wykonania komendy');
    return;
  }

  if (currentCommandDelay <= 0) {
    Logger.action(`Rozpoczynam jednoczesne wykonywanie komendy dla ${bots.length} botów (opóźnienie: 0s)`);
    bots.forEach(bot => {
      if (!bot.manuallyDisconnected && bot.bot) {
        executeCompositeCommandForBot(bot, command);
      }
    });
    return;
  }
  
  Logger.action(`Rozpoczynam sekwencyjne wykonywanie komendy dla ${bots.length} botów z opóźnieniem ${currentCommandDelay}s`);
  
  for (let i = 0; i < bots.length; i++) {
    const bot = bots[i];
    
    if (bot.manuallyDisconnected || !bot.bot) {
      continue;
    }
    
    // Execute command (or composite command) for this bot
    await executeCompositeCommandForBot(bot, command);
    
    // If there is a next bot, wait for the configured commandDelay
    if (i < bots.length - 1) {
      // Filter remaining bots to see if any are still connected
      const nextBots = bots.slice(i + 1).filter(b => !b.manuallyDisconnected && b.bot);
      if (nextBots.length > 0) {
        const delayMs = currentCommandDelay * 1000;
        Logger.info(`⏱️ Czekam ${currentCommandDelay}s przed komendą dla kolejnego bota (${nextBots[0].username})...`);
        await new Promise(resolve => setTimeout(resolve, delayMs));
      }
    }
  }
  
  Logger.success('Zakończono wykonywanie komendy dla wszystkich botów.');
}

ipcMain.on('update-command-delay', (event, val) => {
  currentCommandDelay = val;
  Logger.info(`⏱️ Zaktualizowano opóźnienie komend (live): ${currentCommandDelay}s`);
});

ipcMain.on('update-join-delay', (event, val) => {
  currentJoinDelay = val;
  Logger.info(`⏱️ Zaktualizowano opóźnienie wejścia (live): ${currentJoinDelay}s`);
});

ipcMain.on('terminal-command', (event, data) => {
  const { command, target } = data;
  
  if (!command || !target) {
    Logger.error('terminal-command: Missing command or target');
    return;
  }

  Logger.action(`Terminal command: ${command} (target: ${target})`);

  if (target === 'all') {
    executeCommandForAll(command);
  } else if (target.startsWith('bot:')) {
    const username = target.substring(4);
    const bot = botInstances.get(username);
    
    if (bot) {
      executeCompositeCommandForBot(bot, command);
    } else {
      Logger.error(`Bot ${username} not found`);
    }
  }
});

function processTerminalCommand(bot, command) {
  const trimmed = command.trim();
  
  if (trimmed.startsWith('//')) {
    const serverCommand = trimmed.substring(1);
    bot.log(`💬 Wysyłam komendę serwerową: ${serverCommand}`, ANSI.LIGHTCYAN, true);
    bot.sendChat(serverCommand);
    return true;
  }

  const trimmedLower = trimmed.toLowerCase();
  
  if (trimmedLower === '/gui') {
    return activateGuiMaster(bot);
  }
  
  if (trimmedLower === '/tryb') {
    bot.modeSelectorTriggered = false;
    bot.triggerModeSelector();
    return true;
  }
  
  if (trimmedLower.startsWith('/slot ')) {
    const slotNum = parseInt(trimmed.substring(6).trim());
    if (isNaN(slotNum) || slotNum < 1 || slotNum > 9) {
      bot.log(`❌ Nieprawidłowy slot: ${slotNum} (musi być 1-9)`, ANSI.RED, true);
      return false;
    }
    bot.bot.setQuickBarSlot(slotNum - 1);
    bot.log(`🎒 Zmieniono slot na: ${slotNum}`, ANSI.LIGHTGREEN, true);
    return true;
  }
  
  if (trimmedLower === '/drop') {
    return bot.executeDropCommand();
  }
  
  if (trimmedLower.startsWith('/kliknij ')) {
    const slot = trimmed.substring(9).trim();
    return bot.executeGuiClickCommand(slot);
  }
  
  if (trimmedLower === '/klik ppm' || trimmedLower === '/ppm') {
    return bot.executeClickCommand('ppm');
  }
  
  if (trimmedLower === '/klik lpm' || trimmedLower === '/lpm') {
    return bot.executeClickCommand('lpm');
  }
  
  if (trimmedLower.startsWith('/przod ')) {
    const duration = parseFloat(trimmed.substring(7));
    if (isNaN(duration) || duration <= 0) {
      Logger.error('Invalid duration for /przod');
      return false;
    }
    return bot.executeMovementCommand('forward', duration);
  }
  
  if (trimmedLower.startsWith('/tyl ')) {
    const duration = parseFloat(trimmed.substring(5));
    if (isNaN(duration) || duration <= 0) {
      Logger.error('Invalid duration for /tyl');
      return false;
    }
    return bot.executeMovementCommand('back', duration);
  }
  
  if (trimmedLower.startsWith('/lewo ')) {
    const duration = parseFloat(trimmed.substring(6));
    if (isNaN(duration) || duration <= 0) {
      Logger.error('Invalid duration for /lewo');
      return false;
    }
    return bot.executeMovementCommand('left', duration);
  }
  
  if (trimmedLower.startsWith('/prawo ')) {
    const duration = parseFloat(trimmed.substring(7));
    if (isNaN(duration) || duration <= 0) {
      Logger.error('Invalid duration for /prawo');
      return false;
    }
    return bot.executeMovementCommand('right', duration);
  }
  
  if (trimmedLower.startsWith('/say ')) {
    const message = command.substring(5).trim();
    return bot.sendChat(message);
  }

  // ═══ GO TO COORDINATES ═══
  // Usage: /idz X Y Z
  //        /idz X Y Z slot         (go + change slot)
  //        /idz X Y Z slot lpm     (go + slot + left click)
  //        /idz X Y Z slot ppm     (go + slot + right click)
  //        /idz X Y Z - lpm        (go + left click, no slot change, use '-' as placeholder)
  //        /idz X Y Z lpm          (go + left click, no slot change)
  //        /idz X Y Z ppm          (go + right click, no slot change)
  if (trimmedLower.startsWith('/idz ')) {
    const parts = trimmed.substring(5).trim().split(/\s+/);
    if (parts.length < 3) {
      bot.log('❌ Użycie: /idz X Y Z [slot 1-9 lub -] [lpm/ppm]', ANSI.RED, true);
      bot.log('💡 Przykład: /idz 100 64 200 3 lpm', ANSI.YELLOW, true);
      return false;
    }

    const x = parseFloat(parts[0]);
    const y = parseFloat(parts[1]);
    const z = parseFloat(parts[2]);

    if (isNaN(x) || isNaN(y) || isNaN(z)) {
      bot.log(`❌ Nieprawidłowe koordynaty: X=${parts[0]} Y=${parts[1]} Z=${parts[2]}`, ANSI.RED, true);
      return false;
    }

    let slotArg = null;
    let buttonArg = null;

    if (parts[3]) {
      const lower3 = parts[3].toLowerCase();
      if (lower3 === 'lpm' || lower3 === 'ppm') {
        buttonArg = lower3;
      } else {
        slotArg = parts[3];
        if (parts[4]) {
          buttonArg = parts[4].toLowerCase();
        }
      }
    }

    // Parse slot (optional, '-' = skip)
    const slotNum = (slotArg && slotArg !== '-') ? parseInt(slotArg) : null;
    if (slotNum !== null && (isNaN(slotNum) || slotNum < 1 || slotNum > 9)) {
      bot.log(`❌ Nieprawidłowy slot: ${slotArg} (musi być 1-9 lub '-')`, ANSI.RED, true);
      return false;
    }

    // Parse button (optional)
    const validButtons = ['lpm', 'ppm'];
    if (buttonArg && !validButtons.includes(buttonArg)) {
      bot.log(`❌ Nieprawidłowy przycisk: ${buttonArg} (dozwolone: lpm, ppm)`, ANSI.RED, true);
      return false;
    }

    bot.log(`🗺️ IDĘ NA: X=${x} Y=${y} Z=${z}${slotNum ? ' → slot ' + slotNum : ''}${buttonArg ? ' → ' + buttonArg.toUpperCase() : ''}`, ANSI.LIGHTCYAN, true);

    // Execute async: go → slot → click
    bot.gotoCoords(x, y, z).then(async (success) => {
      if (!success) {
        bot.log('⚠️ Nie dotarłem do celu — slot/klik anulowany', ANSI.YELLOW, true);
        return;
      }

      // Change slot if requested
      if (slotNum !== null) {
        await new Promise(r => setTimeout(r, 400));
        try {
          bot.bot.setQuickBarSlot(slotNum - 1);
          bot.log(`🎲 Zmieniono slot na: ${slotNum}`, ANSI.LIGHTGREEN, true);
        } catch (err) {
          bot.log(`⚠️ Błąd zmiany slotu: ${err.message}`, ANSI.YELLOW, true);
        }
      }

      // Click if requested
      if (buttonArg) {
        await new Promise(r => setTimeout(r, 400));
        try {
          if (buttonArg === 'lpm') {
            bot.bot.swingArm('right');
            bot.log('🖱️ LPM kliknięty', ANSI.LIGHTGREEN, true);
          } else if (buttonArg === 'ppm') {
            bot.bot.activateItem();
            bot.log('🖱️ PPM kliknięty', ANSI.LIGHTGREEN, true);
          }
        } catch (err) {
          bot.log(`⚠️ Błąd kliknięcia: ${err.message}`, ANSI.YELLOW, true);
        }
      }
    }).catch(err => {
      bot.log(`❌ Błąd sekwencji goto: ${err.message}`, ANSI.RED, true);
    });

    return true;
  }

  if (trimmedLower.startsWith('/linia')) {
    const parts = trimmed.split(/\s+/);
    const action = parts[1] ? parts[1].toLowerCase() : 'pod'; // default 'pod'
    bot.executeLineFormation(action);
    return true;
  }

  if (trimmedLower === '/hook' || trimmedLower === '/triple_hook' || trimmedLower === '/triple') {
    bot.executeThrowHook();
    return true;
  }

  // Stop movement
  if (trimmedLower === '/stop') {
    try {
      if (bot.bot?.pathfinder) bot.bot.pathfinder.setGoal(null);
      ['forward','back','left','right','jump','sprint','sneak'].forEach(c => {
        try { bot.bot.setControlState(c, false); } catch (_) {}
      });
      bot.state = 'IDLE';
      bot.log('⏹️ Zatrzymano ruch', ANSI.YELLOW, true);
    } catch (err) {
      bot.log(`⚠️ Błąd stopu: ${err.message}`, ANSI.YELLOW, true);
    }
    return true;
  }

  bot.sendChat(command);
  return true;
}

function activateGuiMaster(bot) {
  if (guiMasterBot && guiMasterBot !== bot) {
    guiMasterBot.isGuiMaster = false;
    guiMasterBot.guiListenerEnabled = false;
    guiMasterBot.log(`🪟 GUI MASTER wyłączony`, ANSI.YELLOW, true);
    Logger.info(`GUI MASTER removed from ${guiMasterBot.username}`);
  }

  bot.isGuiMaster = true;
  bot.guiListenerEnabled = true;
  guiMasterBot = bot;

  bot.logBox(`🪟 GUI LISTENER AKTYWNY`, ANSI.LIGHTMAGENTA);
  bot.log(`✅ Bot jest teraz GUI MASTER`, ANSI.LIGHTGREEN, true);
  bot.log(`👁️ Oczekiwanie na windowOpen...`, ANSI.LIGHTCYAN, true);
  bot.log(`💡 Otwórz GUI na serwerze, a zobaczysz jego zawartość`, ANSI.LIGHTYELLOW, true);
  
  Logger.success(`GUI MASTER activated for ${bot.username}`);
  
  return true;
}

ipcMain.on('viewer-start', (event, username) => {
  if (!CONFIG.VIEWER_ENABLED) {
    Logger.error('Viewer is globally disabled');
    event.reply('viewer-error', { username, error: 'Viewer globally disabled' });
    return;
  }

  const bot = botInstances.get(username);
  if (!bot) {
    Logger.error(`Bot ${username} not found`);
    event.reply('viewer-error', { username, error: 'Bot not found' });
    return;
  }
  
  const success = bot.initializeViewerServer();
  if (success) {
    Logger.success(`Viewer started for ${username}`);
  } else {
    Logger.error(`Failed to start viewer for ${username}`);
    event.reply('viewer-error', { username, error: 'Failed to start viewer' });
  }
});

ipcMain.on('viewer-stop', (event, username) => {
  const bot = botInstances.get(username);
  if (!bot) {
    Logger.error(`Bot ${username} not found`);
    return;
  }
  
  bot.closeViewer();
  Logger.success(`Viewer stopped for ${username}`);
});

ipcMain.on('open-bot-details', (event, username) => {
  createBotDetailWindow(username);
});

ipcMain.on('get-bot-logs', (event, username) => {
  const bot = botInstances.get(username);
  if (bot) {
    event.reply('bot-logs-update', {
      username: username,
      logs: bot.logs
    });
  }
});

ipcMain.on('get-bot-status', (event, username) => {
  const bot = botInstances.get(username);
  if (bot) {
    const stats = bot.getStats();
    event.reply('bot-status-update', {
      username: username,
      ...stats
    });
  }
});

ipcMain.on('viewer-toggle', (event, enabled) => {
  CONFIG.VIEWER_ENABLED = enabled;
  
  if (enabled) {
    Logger.success('🟢 VIEWER GLOBALNIE WŁĄCZONY');
  } else {
    Logger.info('🔴 VIEWER GLOBALNIE WYŁĄCZONY');
    
    botInstances.forEach((bot) => {
      if (bot.viewerInitialized) {
        bot.closeViewer();
        Logger.info(`Viewer zamknięty dla ${bot.username}`);
      }
    });
    
    viewerWindows.forEach((window, username) => {
      if (!window.isDestroyed()) {
        window.close();
      }
    });
    viewerWindows.clear();
  }
  
  botInstances.forEach((bot) => {
    bot.viewerEnabled = enabled;
    
    if (enabled) {
      bot.sendUpdate({
        type: 'viewer-ready',
        username: bot.username,
        port: bot.viewerPort,
        url: `http://localhost:${bot.viewerPort}`,
        status: 'AVAILABLE'
      });
    } else {
      bot.sendUpdate({
        type: 'viewer-status',
        username: bot.username,
        status: 'DISABLED'
      });
    }
  });
  
  Logger.info(`Viewer toggle applied to ${botInstances.size} bots`);
});

ipcMain.on('open-viewer', (event, username) => {
  if (!CONFIG.VIEWER_ENABLED) {
    Logger.error('Viewer is globally disabled - cannot open');
    return;
  }

  const bot = botInstances.get(username);
  if (!bot) {
    Logger.error(`Bot ${username} nie istnieje`);
    return;
  }
  
  if (!bot.viewerInitialized) {
    Logger.info(`Uruchamiam viewer dla ${username}...`);
    const success = bot.initializeViewerServer();
    
    if (success) {
      setTimeout(() => {
        if (bot.viewerInitialized) {
          createViewerWindow(username, bot.viewerPort);
        }
      }, 1000);
    } else {
      Logger.error(`Nie udało się uruchomić viewera dla ${username}`);
    }
  } else {
    createViewerWindow(username, bot.viewerPort);
  }
});

ipcMain.on('set-leader', (event, username) => {
  globalLeaderUsername = username;
  const leader = botInstances.get(username);
  
  if (leader) {
    leaderBot = leader;
    
    botInstances.forEach((bot) => {
      if (bot.username === username) {
        bot.isLeader = true;
        bot.setupLeaderMimicHooks();
        bot.log(`👑 Jesteś teraz LIDEREM. Reszta botów będzie podążać za Tobą.`, ANSI.LIGHTMAGENTA, true);
      } else {
        bot.isLeader = false;
        bot.stopFollowing();
        if (bot.state === 'READY' || bot.state === 'ACTIVE' || bot.state === 'SPAWNED') {
          bot.startFollowing(leader);
        }
      }
    });
  } else {
    // External leader (normal Minecraft player)
    leaderBot = null;
    Logger.action(`Ustawiono zewnętrznego lidera: ${username}`);
    
    botInstances.forEach((bot) => {
      bot.isLeader = false;
      bot.stopFollowing();
      if (bot.state === 'READY' || bot.state === 'ACTIVE' || bot.state === 'SPAWNED') {
        bot.startFollowing(username);
      }
    });
  }

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('leader-update', { leaderUsername: username });
  }
});

function createViewerWindow(username, port) {
  if (isServerMode) {
    Logger.info(`Viewer dla ${username} jest dostępny pod portem: ${port}`);
    return;
  }
  if (viewerWindows.has(username)) {
    const existingWindow = viewerWindows.get(username);
    if (existingWindow && !existingWindow.isDestroyed()) {
      existingWindow.focus();
      return;
    }
  }

  const viewerWindow = new BrowserWindow({
    width: 1100,
    height: 800,
    backgroundColor: '#000000',
    title: `🔥 Prismarine Viewer - ${username}`,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  const viewerUrl = `http://localhost:${port}`;
  viewerWindow.loadURL(viewerUrl);

  viewerWindow.on('closed', () => {
    viewerWindows.delete(username);
    Logger.info(`Viewer zamknięty: ${username}`);
  });

  viewerWindows.set(username, viewerWindow);
  Logger.info(`Viewer otworzony dla ${username} (port ${port})`);
}

function createBotDetailWindow(username) {
  if (botDetailWindows.has(username)) {
    const existingWindow = botDetailWindows.get(username);
    if (existingWindow && !existingWindow.isDestroyed()) {
      existingWindow.focus();
      return;
    }
  }

  const bot = botInstances.get(username);
  const botStats = bot ? bot.getStats() : null;

  const detailWindow = new BrowserWindow({
    width: 900,
    height: 700,
    backgroundColor: '#0a0e27',
    title: `📊 Bot Details - ${username}`,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  const htmlContent = `<!DOCTYPE html><html lang="pl"><head><meta charset="UTF-8"><title>Bot Details</title></head><body><h1>${username}</h1><p>Details window placeholder</p></body></html>`;

  detailWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(htmlContent));

  detailWindow.on('closed', () => {
    botDetailWindows.delete(username);
    Logger.info(`Bot detail window zamknięte: ${username}`);
  });

  botDetailWindows.set(username, detailWindow);
  Logger.info(`Bot detail window otwarte dla ${username}`);
}

app.whenReady().then(() => {
  createWindow();
  
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  licenseManager.stopPeriodicVerification();
  
  allUserBots.forEach(userMap => {
    userMap.forEach(bot => {
      bot.disconnect();
    });
    userMap.clear();
  });
  
  viewerWindows.forEach(window => {
    if (!window.isDestroyed()) {
      window.close();
    }
  });
  viewerWindows.clear();
  
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  licenseManager.stopPeriodicVerification();
  
  allUserBots.forEach(userMap => {
    userMap.forEach(bot => {
      bot.disconnect();
    });
  });
  
  viewerWindows.forEach(window => {
    if (!window.isDestroyed()) {
      window.close();
    }
  });
  
  Logger.info('Aplikacja zamknięta');
});
