const fs = require('fs');
let content = fs.readFileSync('src/main.js', 'utf8');

const oldConfigManager = `class ConfigManager {
  constructor() {
    // Local configuration file inside the application working folder for guaranteed write access
    this.configPath = path.join(process.cwd(), 'zapisane_konta.json');
    this.config = null;
  }

  async load() {
    try {
      const data = await fs.readFile(this.configPath, 'utf8');
      this.config = JSON.parse(data);
      Logger.success(\`📂 Konfiguracja załadowana z pliku lokalnego: \${this.configPath}\`);
      return this.config;
    } catch (error) {
      // Fallback: try loading from old AppData if local is not present yet
      try {
        const oldPath = path.join(app.getPath('userData'), 'config.json');
        const data = await fs.readFile(oldPath, 'utf8');
        this.config = JSON.parse(data);
        Logger.success(\`📂 Zaimportowano konta z AppData: \${oldPath}\`);
        // Save to local file immediately
        await this.save(this.config);
        return this.config;
      } catch (err) {
        Logger.info('📂 Brak pliku zapisane_konta.json - tworzę nowy przy pierwszej zmianie');
        return null;
      }
    }
  }

  async save(config) {
    try {
      const data = JSON.stringify(config, null, 2);
      await fs.writeFile(this.configPath, data, 'utf8');
      this.config = config;
      Logger.success(\`💾 Konfiguracja pomyślnie zapisana do: \${this.configPath}\`);
      return true;
    } catch (error) {
      Logger.error(\`❌ Błąd zapisu konfiguracji: \${error.message}\`);
      return false;
    }
  }

  getConfig() {
    return this.config;
  }
}`;

const newConfigManager = `class ConfigManager {
  constructor() {
    let baseDir;
    if (app.isPackaged) {
      baseDir = path.dirname(process.execPath);
    } else {
      baseDir = process.cwd();
    }
    this.configsDir = path.join(baseDir, 'configs');
    this.settingsPath = path.join(this.configsDir, 'settings.json');
    this.config = null;
  }

  async ensureDir() {
    try {
      await fs.mkdir(this.configsDir, { recursive: true });
    } catch (e) {}
  }

  async load() {
    await this.ensureDir();
    try {
      let settings = { licenseKey: null, activeProfile: 'default' };
      try {
        const settingsData = await fs.readFile(this.settingsPath, 'utf8');
        settings = JSON.parse(settingsData);
      } catch (e) {
        const oldPath = path.join(process.cwd(), 'zapisane_konta.json');
        try {
          const oldData = await fs.readFile(oldPath, 'utf8');
          const oldConfig = JSON.parse(oldData);
          settings.licenseKey = oldConfig.licenseKey || null;
          settings.activeProfile = oldConfig.activeProfile || 'default';
          
          if (oldConfig.profiles) {
            for (const [name, prof] of Object.entries(oldConfig.profiles)) {
              await fs.writeFile(path.join(this.configsDir, \`\${name}.json\`), JSON.stringify(prof, null, 2), 'utf8');
            }
          } else {
            const defaultProfile = {
              accounts: oldConfig.accounts || [],
              serverConfig: oldConfig.serverConfig || {},
              joinDelay: oldConfig.joinDelay || 5,
              commandDelay: oldConfig.commandDelay || 10,
              webhookConfig: oldConfig.webhookConfig || {}
            };
            await fs.writeFile(path.join(this.configsDir, 'default.json'), JSON.stringify(defaultProfile, null, 2), 'utf8');
          }
          await fs.writeFile(this.settingsPath, JSON.stringify(settings, null, 2), 'utf8');
        } catch (oldErr) {}
      }

      const files = await fs.readdir(this.configsDir);
      const profiles = {};
      
      for (const file of files) {
        if (file.endsWith('.json') && file !== 'settings.json') {
          const profileName = path.basename(file, '.json');
          try {
            const profileData = await fs.readFile(path.join(this.configsDir, file), 'utf8');
            profiles[profileName] = JSON.parse(profileData);
          } catch (err) {
            Logger.error(\`Error loading profile file \${file}: \${err.message}\`);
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
        await fs.writeFile(path.join(this.configsDir, 'default.json'), JSON.stringify(profiles.default, null, 2), 'utf8');
      }

      this.config = {
        licenseKey: settings.licenseKey,
        activeProfile: settings.activeProfile,
        profiles: profiles
      };

      Logger.success(\`📂 Konfiguracje wczytane z katalogu: \${this.configsDir}\`);
      return this.config;
    } catch (error) {
      Logger.error(\`Error in ConfigManager.load: \${error.message}\`);
      return null;
    }
  }

  async save(config) {
    await this.ensureDir();
    try {
      this.config = config;
      
      const settings = {
        licenseKey: config.licenseKey,
        activeProfile: config.activeProfile
      };
      await fs.writeFile(this.settingsPath, JSON.stringify(settings, null, 2), 'utf8');

      if (config.profiles) {
        for (const [name, prof] of Object.entries(config.profiles)) {
          const profilePath = path.join(this.configsDir, \`\${name}.json\`);
          await fs.writeFile(profilePath, JSON.stringify(prof, null, 2), 'utf8');
        }
      }

      const files = await fs.readdir(this.configsDir);
      for (const file of files) {
        if (file.endsWith('.json') && file !== 'settings.json') {
          const profileName = path.basename(file, '.json');
          if (!config.profiles || !config.profiles[profileName]) {
            try {
              await fs.unlink(path.join(this.configsDir, file));
              Logger.info(\`🗑️ Usunięto plik profilu: \${file}\`);
            } catch (e) {}
          }
        }
      }

      Logger.success(\`💾 Wszystkie konfiguracje zapisane w: \${this.configsDir}\`);
      return true;
    } catch (error) {
      Logger.error(\`Error saving configurations: \${error.message}\`);
      return false;
    }
  }

  getConfig() {
    return this.config;
  }
}`;

if (content.includes(oldConfigManager)) {
  content = content.replace(oldConfigManager, newConfigManager);
  fs.writeFileSync('src/main.js', content, 'utf8');
  console.log('SUCCESSFULLY REPLACED ConfigManager IN main.js');
} else {
  // Try normal replacement using index
  const startIdx = content.indexOf('class ConfigManager {');
  const endIdx = content.indexOf('getConfig() {');
  
  if (startIdx !== -1 && endIdx !== -1) {
    const endStr = 'getConfig() {\r\n    return this.config;\r\n  }\r\n}';
    const endStrLF = 'getConfig() {\n    return this.config;\n  }\n}';
    
    let actualEndIdx = content.indexOf(endStr, endIdx);
    let endLen = endStr.length;
    if (actualEndIdx === -1) {
      actualEndIdx = content.indexOf(endStrLF, endIdx);
      endLen = endStrLF.length;
    }
    
    if (actualEndIdx !== -1) {
      content = content.substring(0, startIdx) + newConfigManager + content.substring(actualEndIdx + endLen);
      fs.writeFileSync('src/main.js', content, 'utf8');
      console.log('SUCCESSFULLY REPLACED ConfigManager via index search');
    } else {
      console.log('Could not find end of getConfig method');
    }
  } else {
    console.log('Could not find ConfigManager class start');
  }
}
