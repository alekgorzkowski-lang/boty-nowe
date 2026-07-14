const fs = require('fs');

// 1. Fix index.html
let indexContent = fs.readFileSync('src/index.html', 'utf8');

// Change H1 title
indexContent = indexContent.replace(
  /<h1>Botowanie by pato_lovee<\/h1>/g,
  '<h1>Panel Sterowania Botami</h1>'
);

// Change title tag
indexContent = indexContent.replace(
  /<title>Botowanie by pato_lovee - License Protected Edition<\/title>/g,
  '<title>Panel Sterowania Botami</title>'
);

// Safely handle null config in load-saved-config
const oldLoadHandler = `        ipcRenderer.on('load-saved-config', (event, config) => {
            console.log('📂 Ładowanie zapisanej konfiguracji:', config);
            
            if (config.profiles) {
                savedProfiles = config.profiles;
                activeProfile = config.activeProfile || 'default';
            } else {
                // Wrapper dla starej pojedynczej konfiguracji
                savedProfiles = {
                    default: {
                        accounts: config.accounts || [],
                        serverConfig: config.serverConfig || {},
                        joinDelay: config.joinDelay || 5,
                        commandDelay: config.commandDelay || 10,
                        webhookConfig: config.webhookConfig || {}
                    }
                };
                activeProfile = 'default';
            }
            
            updateProfileDropdown();
            loadProfileData(activeProfile);
            showToast('📂 Konfiguracja załadowana!');
        });`;

const newLoadHandler = `        ipcRenderer.on('load-saved-config', (event, config) => {
            console.log('📂 Ładowanie zapisanej konfiguracji:', config);
            
            if (config && config.profiles) {
                savedProfiles = config.profiles;
                activeProfile = config.activeProfile || 'default';
            } else if (config) {
                // Wrapper dla starej pojedynczej konfiguracji
                savedProfiles = {
                    default: {
                        accounts: config.accounts || [],
                        serverConfig: config.serverConfig || {},
                        joinDelay: config.joinDelay || 5,
                        commandDelay: config.commandDelay || 10,
                        webhookConfig: config.webhookConfig || {}
                    }
                };
                activeProfile = 'default';
            } else {
                // Brak zapisanego pliku konfiguracji
                savedProfiles = {
                    default: {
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
                    }
                };
                activeProfile = 'default';
            }
            
            updateProfileDropdown();
            loadProfileData(activeProfile);
            showToast('📂 Konfiguracja załadowana!');
        });`;

// Ensure we find the exact text using regex/normalization if needed, or normal replace
if (indexContent.includes('ipcRenderer.on(\'load-saved-config\'')) {
  // Let's do a programmatic replace of load-saved-config event handler
  const startIdx = indexContent.indexOf('ipcRenderer.on(\'load-saved-config\'');
  const endIdx = indexContent.indexOf('showToast(\'📂 Konfiguracja załadowana!\');\r\n        });');
  
  if (startIdx !== -1 && endIdx !== -1) {
    const endStrLength = 'showToast(\'📂 Konfiguracja załadowana!\');\r\n        });'.length;
    indexContent = indexContent.substring(0, startIdx) + newLoadHandler + indexContent.substring(endIdx + endStrLength);
    console.log('Updated load-saved-config handler successfully');
  } else {
    // try with \n only
    const endIdxLF = indexContent.indexOf('showToast(\'📂 Konfiguracja załadowana!\');\n        });');
    if (startIdx !== -1 && endIdxLF !== -1) {
      const endStrLengthLF = 'showToast(\'📂 Konfiguracja załadowana!\');\n        });'.length;
      indexContent = indexContent.substring(0, startIdx) + newLoadHandler + indexContent.substring(endIdxLF + endStrLengthLF);
      console.log('Updated load-saved-config handler successfully (LF)');
    } else {
      console.log('Could not locate end of load-saved-config handler');
    }
  }
}

fs.writeFileSync('src/index.html', indexContent, 'utf8');
console.log('index.html fully updated');
