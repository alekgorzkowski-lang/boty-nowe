const fs = require('fs');
let content = fs.readFileSync('src/index.html', 'utf8');

// 1. Update Tabs Navigation
const oldTabsNav = `<div class="tabs-nav">
                <button class="tab-button active" data-tab="connection">🌐 Połączenie</button>
                <button class="tab-button" data-tab="automation">⚙️ Automat</button>
                <button class="tab-button" data-tab="mimic">👥 PODĄŻANIE</button>
                <button class="tab-button" data-tab="accounts">🤖 Konta</button>
                <button class="tab-button" data-tab="terminal">💻 Konsola</button>
                <button class="tab-button" data-tab="webhook">📢 Discord</button>
                <button class="tab-button" data-tab="profiles">📂 Profile</button>
            </div>`;

const newTabsNav = `<div class="tabs-nav">
                <button class="tab-button active" data-tab="connection">🌐 GŁÓWNE</button>
                <button class="tab-button" data-tab="automation">⚙️ ZAAWANSOWANE</button>
                <button class="tab-button" data-tab="terminal">💻 TERMINAL</button>
                <button class="tab-button" data-tab="profiles">📂 PROFILE</button>
            </div>`;

content = content.replace(oldTabsNav, newTabsNav);

// 2. Extract sections
const accountsSection = `                    <div class="config-section">
                        <h3>🤖 BOTY (MAX 1000)</h3>
                        <div id="bot-slots-container"></div>
                        <button class="add-bot-btn" id="add-bot-btn">➕ DODAJ NOWE KONTO</button>
                        <button class="add-bot-btn" id="randomize-nicks-btn" onclick="openGeneratorModal()" style="background: linear-gradient(135deg, #00b0ff 0%, #0088ff 100%); color: #fff;">🎲 GENERATOR KONT</button>
                        <button class="add-bot-btn" id="clear-all-accounts-btn" onclick="clearAllAccounts()" style="background: linear-gradient(135deg, #ff4444 0%, #cc0000 100%); color: #fff;">🗑️ USUŃ WSZYSTKIE KONTA</button>
                    </div>`;

// Move Accounts Section inside TAB: CONNECTION (before panel closing </div>)
// Let's locate the end of tab-connection
const connectionTabEnd = `                    </div>
                </div>`; // end of proxy system and tab-connection

// Let's replace the end of connection tab to include the accounts section
content = content.replace(
  `                    <div class="config-section">
                        <h3>🌐 SYSTEM PROXY</h3>
                        
                        <div class="toggle-container">
                            <span class="toggle-label">Włącz Proxy</span>
                            <label class="toggle-switch">
                                <input type="checkbox" id="proxy-enabled">
                                <span class="toggle-slider"></span>
                            </label>
                        </div>

                        <div class="advanced-option">
                            <label>Lista serwerów proxy (SOCKS5/SOCKS4, jedno na linię)</label>
                            <p class="hint-text">
                                Wpisz w formacie: <code>host:port</code> lub <code>host:port:user:pass</code><br>
                                Każdy bot użyje kolejnego proxy z listy (round-robin).
                            </p>
                            <textarea id="proxy-list" placeholder="np. 127.0.0.1:1080&#10;192.168.1.1:1080:login:haslo" style="width: 100%; height: 120px; font-family: monospace; background: var(--bg-input); border: 1px solid rgba(255,255,255,0.1); color: var(--text-primary); border-radius: 8px; padding: 10px; resize: vertical;"></textarea>
                        </div>
                    </div>
                </div>`,
  `                    <div class="config-section">
                        <h3>🌐 SYSTEM PROXY</h3>
                        
                        <div class="toggle-container">
                            <span class="toggle-label">Włącz Proxy</span>
                            <label class="toggle-switch">
                                <input type="checkbox" id="proxy-enabled">
                                <span class="toggle-slider"></span>
                            </label>
                        </div>

                        <div class="advanced-option">
                            <label>Lista serwerów proxy (SOCKS5/SOCKS4, jedno na linię)</label>
                            <p class="hint-text">
                                Wpisz w formacie: <code>host:port</code> lub <code>host:port:user:pass</code><br>
                                Każdy bot użyje kolejnego proxy z listy (round-robin).
                            </p>
                            <textarea id="proxy-list" placeholder="np. 127.0.0.1:1080&#10;192.168.1.1:1080:login:haslo" style="width: 100%; height: 120px; font-family: monospace; background: var(--bg-input); border: 1px solid rgba(255,255,255,0.1); color: var(--text-primary); border-radius: 8px; padding: 10px; resize: vertical;"></textarea>
                        </div>
                    </div>
                    
                    <div class="config-section">
                        <h3>🤖 BOTY (MAX 1000)</h3>
                        <div id="bot-slots-container"></div>
                        <button class="add-bot-btn" id="add-bot-btn">➕ DODAJ NOWE KONTO</button>
                        <button class="add-bot-btn" id="randomize-nicks-btn" onclick="openGeneratorModal()" style="background: linear-gradient(135deg, #00b0ff 0%, #0088ff 100%); color: #fff;">🎲 GENERATOR KONT</button>
                        <button class="add-bot-btn" id="clear-all-accounts-btn" onclick="clearAllAccounts()" style="background: linear-gradient(135deg, #ff4444 0%, #cc0000 100%); color: #fff;">🗑️ USUŃ WSZYSTKIE KONTA</button>
                    </div>
                </div>`
);

// Remove the standalone TAB: ACCOUNTS
content = content.replace(
  `                <!-- TAB: ACCOUNTS -->
                <div class="tab-panel" id="tab-accounts">
                    <h2>🤖 KONTA BOTÓW</h2>
                    
                    <div class="config-section">
                        <h3>🤖 BOTY (MAX 1000)</h3>
                        <div id="bot-slots-container"></div>
                        <button class="add-bot-btn" id="add-bot-btn">➕ DODAJ NOWE KONTO</button>
                        <button class="add-bot-btn" id="randomize-nicks-btn" onclick="openGeneratorModal()" style="background: linear-gradient(135deg, #00b0ff 0%, #0088ff 100%); color: #fff;">🎲 GENERATOR KONT</button>
                        <button class="add-bot-btn" id="clear-all-accounts-btn" onclick="clearAllAccounts()" style="background: linear-gradient(135deg, #ff4444 0%, #cc0000 100%); color: #fff;">🗑️ USUŃ WSZYSTKIE KONTA</button>
                    </div>
                </div>`,
  ''
);

// 3. Move Webhook panel inside TAB: AUTOMATION (Advanced tab)
// First find the Webhook section
const webhookSection = `                    <div class="config-section">
                        <h3>📢 DISCORD WEBHOOK REPORTING</h3>
                        
                        <div class="toggle-container">
                            <span class="toggle-label">Włącz Discord Webhook</span>
                            <label class="toggle-switch">
                                <input type="checkbox" id="webhook-enabled">
                                <span class="toggle-slider"></span>
                            </label>
                        </div>

                        <label>Discord Webhook URL</label>
                        <input type="text" id="webhook-url" placeholder="https://discord.com/api/webhooks/..." style="margin-bottom: 12px;">

                        <label>Tryb raportów</label>
                        <select id="webhook-mode" style="width: 100%; padding: 12px; background: var(--bg-input); border: 1px solid rgba(255,255,255,0.1); color: var(--text-primary); border-radius: 8px; font-family: 'Outfit', sans-serif; font-size: 13px;">
                            <option value="grouped" selected>Grupowy (jeden wspólny log co 3 min)</option>
                            <option value="individual">Indywidualny (osobne logi per bot)</option>
                        </select>
                    </div>`;

// Move Webhook Section to end of Automation Panel (Advanced tab)
content = content.replace(
  `                    <div class="config-section">
                        <h3>👥 PODĄŻANIE ZA LIDEREM</h3>
                        
                        <div class="toggle-container">
                            <span class="toggle-label">Włącz podążanie za liderem</span>
                            <label class="toggle-switch">
                                <input type="checkbox" id="mimic-npc" checked>
                                <span class="toggle-slider"></span>
                            </label>
                        </div>

                        <div class="toggle-container">
                            <span class="toggle-label">Naśladuj kliknięcia GUI</span>
                            <label class="toggle-switch">
                                <input type="checkbox" id="mimic-gui" checked>
                                <span class="toggle-slider"></span>
                            </label>
                        </div>

                        <div class="toggle-container">
                            <span class="toggle-label">Naśladuj używanie przedmiotów</span>
                            <label class="toggle-switch">
                                <input type="checkbox" id="mimic-use" checked>
                                <span class="toggle-slider"></span>
                            </label>
                        </div>

                        <div class="toggle-container">
                            <span class="toggle-label">Naśladuj wyrzucanie przedmiotów</span>
                            <label class="toggle-switch">
                                <input type="checkbox" id="mimic-drop" checked>
                                <span class="toggle-slider"></span>
                            </label>
                        </div>
                    </div>
                </div>`,
  `                    <div class="config-section">
                        <h3>👥 PODĄŻANIE ZA LIDEREM</h3>
                        
                        <div class="toggle-container">
                            <span class="toggle-label">Włącz podążanie za liderem</span>
                            <label class="toggle-switch">
                                <input type="checkbox" id="mimic-npc" checked>
                                <span class="toggle-slider"></span>
                            </label>
                        </div>

                        <div class="toggle-container">
                            <span class="toggle-label">Naśladuj kliknięcia GUI</span>
                            <label class="toggle-switch">
                                <input type="checkbox" id="mimic-gui" checked>
                                <span class="toggle-slider"></span>
                            </label>
                        </div>

                        <div class="toggle-container">
                            <span class="toggle-label">Naśladuj używanie przedmiotów</span>
                            <label class="toggle-switch">
                                <input type="checkbox" id="mimic-use" checked>
                                <span class="toggle-slider"></span>
                            </label>
                        </div>

                        <div class="toggle-container">
                            <span class="toggle-label">Naśladuj wyrzucanie przedmiotów</span>
                            <label class="toggle-switch">
                                <input type="checkbox" id="mimic-drop" checked>
                                <span class="toggle-slider"></span>
                            </label>
                        </div>
                    </div>
                    
                    <div class="config-section">
                        <h3>📢 DISCORD WEBHOOK REPORTING</h3>
                        
                        <div class="toggle-container">
                            <span class="toggle-label">Włącz Discord Webhook</span>
                            <label class="toggle-switch">
                                <input type="checkbox" id="webhook-enabled">
                                <span class="toggle-slider"></span>
                            </label>
                        </div>

                        <label>Discord Webhook URL</label>
                        <input type="text" id="webhook-url" placeholder="https://discord.com/api/webhooks/..." style="margin-bottom: 12px;">

                        <label>Tryb raportów</label>
                        <select id="webhook-mode" style="width: 100%; padding: 12px; background: var(--bg-input); border: 1px solid rgba(255,255,255,0.1); color: var(--text-primary); border-radius: 8px; font-family: 'Outfit', sans-serif; font-size: 13px;">
                            <option value="grouped" selected>Grupowy (jeden wspólny log co 3 min)</option>
                            <option value="individual">Indywidualny (osobne logi per bot)</option>
                        </select>
                    </div>
                </div>`
);

// Remove the standalone TAB: WEBHOOK
content = content.replace(
  `                <!-- TAB: WEBHOOK -->
                <div class="tab-panel" id="tab-webhook">
                    <h2>📢 DISCORD WEBHOOK REPORTING</h2>
                    
                    <div class="config-section">
                        <h3>📢 DISCORD WEBHOOK REPORTING</h3>
                        
                        <div class="toggle-container">
                            <span class="toggle-label">Włącz Discord Webhook</span>
                            <label class="toggle-switch">
                                <input type="checkbox" id="webhook-enabled">
                                <span class="toggle-slider"></span>
                            </label>
                        </div>

                        <label>Discord Webhook URL</label>
                        <input type="text" id="webhook-url" placeholder="https://discord.com/api/webhooks/..." style="margin-bottom: 12px;">

                        <label>Tryb raportów</label>
                        <select id="webhook-mode" style="width: 100%; padding: 12px; background: var(--bg-input); border: 1px solid rgba(255,255,255,0.1); color: var(--text-primary); border-radius: 8px; font-family: 'Outfit', sans-serif; font-size: 13px;">
                            <option value="grouped" selected>Grupowy (jeden wspólny log co 3 min)</option>
                            <option value="individual">Indywidualny (osobne logi per bot)</option>
                        </select>
                    </div>
                </div>`,
  ''
);

// Remove standalone TAB: MIMIC
content = content.replace(
  `                <!-- TAB: MIMIC -->
                <div class="tab-panel" id="tab-mimic">
                    <h2>👥 PODĄŻANIE</h2>
                    
                    <div class="config-section">
                        <h3>👥 PODĄŻANIE ZA LIDEREM</h3>
                        
                        <div class="toggle-container">
                            <span class="toggle-label">Włącz podążanie za liderem</span>
                            <label class="toggle-switch">
                                <input type="checkbox" id="mimic-npc" checked>
                                <span class="toggle-slider"></span>
                            </label>
                        </div>

                        <div class="toggle-container">
                            <span class="toggle-label">Naśladuj kliknięcia GUI</span>
                            <label class="toggle-switch">
                                <input type="checkbox" id="mimic-gui" checked>
                                <span class="toggle-slider"></span>
                            </label>
                        </div>

                        <div class="toggle-container">
                            <span class="toggle-label">Naśladuj używanie przedmiotów</span>
                            <label class="toggle-switch">
                                <input type="checkbox" id="mimic-use" checked>
                                <span class="toggle-slider"></span>
                            </label>
                        </div>

                        <div class="toggle-container">
                            <span class="toggle-label">Naśladuj wyrzucanie przedmiotów</span>
                            <label class="toggle-switch">
                                <input type="checkbox" id="mimic-drop" checked>
                                <span class="toggle-slider"></span>
                            </label>
                        </div>
                    </div>
                </div>`,
  ''
);

fs.writeFileSync('src/index.html', content, 'utf8');
console.log('Restored classic layout with combined tabs!');
