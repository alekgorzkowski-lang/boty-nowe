const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, '..', 'src', 'index.html');
let htmlContent = fs.readFileSync(filePath, 'utf8');

// Replace purple style hint backgrounds in HTML
htmlContent = htmlContent.replace(/background:\s*rgba\(114,\s*9,\s*183,\s*0\.15\)/g, 'background: rgba(0, 102, 255, 0.1)');
htmlContent = htmlContent.replace(/color:\s*#c77dff/g, 'color: #0088ff');
htmlContent = htmlContent.replace(/color:\s*#e0aaff/g, 'color: #00b0ff');

// Read the new style block
const newStyle = `    <style>
        :root {
            /* Black, White, Blue Palette */
            --bg-main: #000000;
            --bg-card: #0d0f14;
            --bg-sidebar: #06070a;
            --bg-input: #10121a;
            --border-accent: #0066ff;
            --border-glow: rgba(0, 102, 255, 0.6);
            --border-glow-strong: rgba(0, 102, 255, 0.9);
            --text-primary: #ffffff;
            --text-secondary: #b0b8c4;
            --text-accent: #0088ff;
            --text-accent-glow: 0 0 10px #0088ff, 0 0 20px #0066ff;
            --btn-blue-start: #0066ff;
            --btn-blue-end: #0044cc;
            --btn-text: #ffffff;
            
            /* Status Colors */
            --status-success: #00e676;
            --status-error: #ff1744;
            --status-warning: #ffc400;
            --status-info: #00b0ff;
        }

        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }

        body {
            font-family: 'Courier New', monospace;
            background: linear-gradient(135deg, var(--bg-main) 0%, #080c14 100%);
            color: var(--text-primary);
            overflow: hidden;
            height: 100vh;
            display: flex;
            flex-direction: column;
        }

        .license-modal {
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0, 0, 0, 0.98);
            display: none;
            justify-content: center;
            align-items: center;
            z-index: 10000;
            backdrop-filter: blur(10px);
        }

        .license-modal.active {
            display: flex;
        }

        .license-box {
            background: linear-gradient(135deg, var(--bg-main) 0%, var(--bg-card) 100%);
            border: 3px solid var(--border-accent);
            border-radius: 16px;
            padding: 40px;
            max-width: 600px;
            width: 90%;
            box-shadow: 0 0 80px var(--border-glow-strong), inset 0 0 40px rgba(0, 102, 255, 0.1);
            animation: licenseSlideIn 0.4s ease-out;
        }

        @keyframes licenseSlideIn {
            from {
                opacity: 0;
                transform: scale(0.8) translateY(-100px);
            }
            to {
                opacity: 1;
                transform: scale(1) translateY(0);
            }
        }

        .license-header {
            text-align: center;
            margin-bottom: 30px;
        }

        .license-icon {
            font-size: 72px;
            margin-bottom: 20px;
            animation: pulse 2s ease-in-out infinite;
        }

        @keyframes pulse {
            0%, 100% { transform: scale(1); opacity: 1; }
            50% { transform: scale(1.1); opacity: 0.8; }
        }

        .license-title {
            font-size: 32px;
            color: var(--text-primary);
            text-shadow: var(--text-accent-glow);
            margin-bottom: 10px;
            font-weight: bold;
            letter-spacing: 2px;
        }

        .license-subtitle {
            font-size: 14px;
            color: var(--text-secondary);
            text-transform: uppercase;
            letter-spacing: 3px;
        }

        .license-input-group {
            margin-bottom: 30px;
        }

        .license-label {
            display: block;
            color: var(--text-primary);
            font-size: 14px;
            font-weight: bold;
            margin-bottom: 10px;
            text-transform: uppercase;
            letter-spacing: 1px;
        }

        .license-input {
            width: 100%;
            padding: 15px;
            background: var(--bg-input);
            border: 2px solid var(--border-accent);
            color: var(--text-primary);
            font-family: 'Courier New', monospace;
            font-size: 16px;
            border-radius: 8px;
            text-align: center;
            letter-spacing: 2px;
            transition: all 0.3s;
        }

        .license-input:focus {
            outline: none;
            border-color: var(--text-primary);
            box-shadow: 0 0 30px var(--border-glow-strong);
            transform: scale(1.02);
        }

        .license-input::placeholder {
            color: #4a5568;
            letter-spacing: 1px;
        }

        .license-verify-btn {
            width: 100%;
            padding: 18px;
            background: linear-gradient(135deg, var(--btn-blue-start) 0%, var(--btn-blue-end) 100%);
            border: none;
            color: var(--btn-text);
            font-weight: bold;
            font-size: 18px;
            cursor: pointer;
            border-radius: 8px;
            text-transform: uppercase;
            letter-spacing: 3px;
            transition: all 0.3s;
            box-shadow: 0 0 30px var(--border-glow);
            margin-bottom: 20px;
        }

        .license-verify-btn:hover {
            transform: translateY(-3px);
            box-shadow: 0 0 50px var(--border-glow-strong);
        }

        .license-verify-btn:disabled {
            background: #444;
            color: #888;
            cursor: not-allowed;
            box-shadow: none;
            transform: none;
        }

        .license-status {
            padding: 15px;
            border-radius: 8px;
            text-align: center;
            font-size: 14px;
            font-weight: bold;
            margin-top: 20px;
            display: none;
        }

        .license-status.success {
            display: block;
            background: rgba(0, 230, 118, 0.2);
            border: 2px solid var(--status-success);
            color: var(--status-success);
            animation: successPulse 1s ease-in-out;
        }

        .license-status.error {
            display: block;
            background: rgba(255, 23, 68, 0.2);
            border: 2px solid var(--status-error);
            color: var(--status-error);
            animation: shake 0.5s ease-in-out;
        }

        .license-status.blocked {
            display: block;
            background: rgba(255, 23, 68, 0.3);
            border: 2px solid var(--status-error);
            color: var(--status-error);
            animation: blockedPulse 1s ease-in-out infinite;
        }

        @keyframes successPulse {
            0%, 100% { transform: scale(1); }
            50% { transform: scale(1.05); }
        }

        @keyframes shake {
            0%, 100% { transform: translateX(0); }
            25% { transform: translateX(-10px); }
            75% { transform: translateX(10px); }
        }

        @keyframes blockedPulse {
            0%, 100% { 
                transform: scale(1);
                box-shadow: 0 0 20px rgba(255, 23, 68, 0.6);
            }
            50% { 
                transform: scale(1.02);
                box-shadow: 0 0 40px rgba(255, 23, 68, 0.9);
            }
        }

        .license-footer {
            text-align: center;
            margin-top: 30px;
            padding-top: 20px;
            border-top: 1px solid rgba(0, 102, 255, 0.3);
        }

        .license-contact {
            color: var(--text-secondary);
            font-size: 12px;
            line-height: 1.8;
        }

        .license-contact strong {
            color: var(--text-primary);
            text-shadow: var(--text-accent-glow);
        }

        .license-discord {
            display: inline-block;
            margin-top: 10px;
            padding: 8px 16px;
            background: rgba(0, 102, 255, 0.2);
            border: 1px solid var(--border-accent);
            border-radius: 6px;
            color: var(--text-accent);
            font-weight: bold;
            text-decoration: none;
            transition: all 0.3s;
        }

        .license-discord:hover {
            background: rgba(0, 102, 255, 0.4);
            transform: scale(1.05);
            box-shadow: 0 0 20px var(--border-glow-strong);
        }

        .license-info-box {
            background: rgba(0, 102, 255, 0.1);
            border-left: 4px solid var(--border-accent);
            padding: 15px;
            margin-bottom: 20px;
            border-radius: 4px;
        }

        .license-info-box p {
            color: var(--text-secondary);
            font-size: 12px;
            line-height: 1.6;
            margin-bottom: 8px;
        }

        .license-info-box p:last-child {
            margin-bottom: 0;
        }

        .blocked-overlay {
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(255, 23, 68, 0.05);
            pointer-events: none;
            z-index: 9999;
            display: none;
        }

        .blocked-overlay.active {
            display: block;
            animation: redPulse 2s ease-in-out infinite;
        }

        @keyframes redPulse {
            0%, 100% { opacity: 0.05; }
            50% { opacity: 0.15; }
        }

        .container {
            display: flex;
            height: 100%;
            flex: 1;
            overflow: hidden;
        }

        .sidebar {
            width: 420px;
            background: var(--bg-sidebar);
            border-right: 2px solid var(--border-accent);
            display: flex;
            flex-direction: column;
            box-shadow: 0 0 30px var(--border-glow);
            overflow: hidden;
        }

        .tabs-nav {
            display: flex;
            background: rgba(0, 0, 0, 0.9);
            border-bottom: 2px solid var(--border-accent);
        }

        .tab-button {
            flex: 1;
            padding: 15px;
            background: transparent;
            border: none;
            color: var(--text-secondary);
            font-family: 'Courier New', monospace;
            font-size: 12px;
            font-weight: bold;
            cursor: pointer;
            text-transform: uppercase;
            letter-spacing: 1px;
            transition: all 0.3s;
            border-right: 1px solid rgba(0, 102, 255, 0.2);
        }

        .tab-button:last-child {
            border-right: none;
        }

        .tab-button:hover {
            background: rgba(0, 102, 255, 0.1);
            color: var(--text-primary);
        }

        .tab-button.active {
            background: rgba(0, 102, 255, 0.2);
            color: var(--text-primary);
            border-bottom: 3px solid var(--border-accent);
            text-shadow: 0 0 10px var(--text-accent);
        }

        .tabs-content {
            flex: 1;
            overflow-y: auto;
            padding: 20px;
        }

        .tab-panel {
            display: none;
        }

        .tab-panel.active {
            display: block;
        }

        .sidebar h2 {
            color: var(--text-primary);
            text-shadow: 0 0 10px var(--border-accent);
            margin-bottom: 20px;
            font-size: 24px;
            border-bottom: 2px solid var(--border-accent);
            padding-bottom: 10px;
        }

        .config-section {
            margin-bottom: 30px;
        }

        .config-section h3 {
            color: var(--text-accent);
            margin-bottom: 15px;
            font-size: 14px;
            text-transform: uppercase;
            letter-spacing: 2px;
        }

        label {
            display: block;
            color: var(--text-secondary);
            margin-bottom: 5px;
            font-size: 11px;
            text-transform: uppercase;
        }

        input, textarea, select {
            width: 100%;
            padding: 10px;
            margin-bottom: 15px;
            background: var(--bg-input);
            border: 1px solid var(--border-accent);
            color: var(--text-primary);
            font-family: 'Courier New', monospace;
            border-radius: 4px;
            transition: all 0.3s;
            font-size: 13px;
        }

        input:focus, textarea:focus, select:focus {
            outline: none;
            border-color: var(--text-primary);
            box-shadow: 0 0 15px var(--border-glow);
        }

        .radio-group {
            display: flex;
            gap: 20px;
            margin-bottom: 15px;
            padding: 10px;
            background: rgba(0, 102, 255, 0.15);
            border-radius: 4px;
        }

        .radio-option {
            display: flex;
            align-items: center;
            gap: 8px;
            cursor: pointer;
        }

        .radio-option input[type="radio"] {
            width: auto;
            margin: 0;
            cursor: pointer;
        }

        .radio-option label {
            margin: 0;
            cursor: pointer;
            color: var(--text-primary);
            font-weight: bold;
        }

        .bot-slot {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 10px;
            margin-bottom: 15px;
            padding: 12px;
            background: rgba(0, 102, 255, 0.1);
            border-radius: 4px;
            border-left: 3px solid var(--border-accent);
        }

        .bot-slot-label {
            grid-column: 1 / -1;
            color: var(--text-primary);
            font-size: 13px;
            font-weight: bold;
            margin-bottom: 5px;
        }

        .bot-slot input {
            margin-bottom: 0;
        }

        .add-bot-btn {
            width: 100%;
            padding: 15px;
            background: linear-gradient(135deg, var(--btn-blue-start) 0%, var(--btn-blue-end) 100%);
            border: none;
            color: var(--btn-text);
            font-weight: bold;
            font-size: 16px;
            cursor: pointer;
            border-radius: 4px;
            text-transform: uppercase;
            letter-spacing: 2px;
            transition: all 0.3s;
            margin-bottom: 20px;
            box-shadow: 0 0 20px var(--border-glow);
        }

        .add-bot-btn:hover {
            transform: translateY(-2px);
            box-shadow: 0 0 30px var(--border-glow-strong);
        }

        button {
            width: 100%;
            padding: 15px;
            background: linear-gradient(135deg, var(--btn-blue-start) 0%, var(--btn-blue-end) 100%);
            border: none;
            color: var(--btn-text);
            font-weight: bold;
            font-size: 16px;
            cursor: pointer;
            border-radius: 4px;
            text-transform: uppercase;
            letter-spacing: 2px;
            transition: all 0.3s;
            margin-bottom: 10px;
            box-shadow: 0 0 20px var(--border-glow);
        }

        button:hover {
            transform: translateY(-2px);
            box-shadow: 0 0 30px var(--border-glow-strong);
        }

        .btn-stop {
            background: linear-gradient(135deg, var(--status-error) 0%, #b3002d 100%);
            box-shadow: 0 0 20px rgba(255, 23, 68, 0.4);
            color: #ffffff;
        }

        .toggle-container {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: 15px;
            padding: 12px;
            background: rgba(0, 102, 255, 0.1);
            border-radius: 4px;
            border: 1px solid var(--border-accent);
        }

        .toggle-label {
            color: var(--text-primary);
            font-size: 13px;
            font-weight: bold;
        }

        .toggle-switch {
            position: relative;
            width: 60px;
            height: 30px;
        }

        .toggle-switch input {
            opacity: 0;
            width: 0;
            height: 0;
        }

        .toggle-slider {
            position: absolute;
            cursor: pointer;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background-color: #222;
            transition: 0.4s;
            border-radius: 30px;
            border: 2px solid #555;
        }

        .toggle-slider:before {
            position: absolute;
            content: "";
            height: 22px;
            width: 22px;
            left: 3px;
            bottom: 2px;
            background-color: white;
            transition: 0.4s;
            border-radius: 50%;
        }

        input:checked + .toggle-slider {
            background-color: var(--border-accent);
            border-color: var(--border-accent);
        }

        input:checked + .toggle-slider:before {
            transform: translateX(30px);
        }

        .hint-text {
            color: var(--status-warning);
            font-size: 11px;
            margin-bottom: 8px;
            line-height: 1.4;
        }

        .main-content {
            flex: 1;
            padding: 20px;
            overflow-y: auto;
            display: flex;
            flex-direction: column;
            min-height: 0;
        }

        .header {
            text-align: center;
            margin-bottom: 20px;
            flex-shrink: 0;
        }

        .header h1 {
            font-size: 48px;
            color: var(--text-primary);
            text-shadow: var(--text-accent-glow);
            letter-spacing: 4px;
            animation: glow 2s ease-in-out infinite alternate;
        }

        @keyframes glow {
            from { text-shadow: 0 0 20px var(--border-accent), 0 0 40px var(--border-accent); }
            to { text-shadow: 0 0 30px var(--border-accent), 0 0 60px var(--border-accent), 0 0 80px #0088ff; }
        }

        .bot-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(380px, 1fr));
            gap: 20px;
            flex: 1;
            align-content: start;
            overflow-y: auto;
        }

        .bot-card {
            background: var(--bg-card);
            border: 2px solid var(--border-accent);
            border-radius: 8px;
            padding: 15px;
            position: relative;
            transition: all 0.3s;
            box-shadow: 0 0 20px var(--border-glow);
            height: fit-content;
        }

        .bot-card:hover {
            transform: translateY(-5px);
            box-shadow: 0 0 40px var(--border-glow-strong);
        }

        .bot-card.status-kicked {
            border-color: var(--status-error);
            box-shadow: 0 0 30px rgba(255, 23, 68, 0.5);
        }

        .bot-card.status-error {
            border-color: var(--status-error);
            animation: errorPulse 1s ease-in-out infinite;
        }

        @keyframes errorPulse {
            0%, 100% { box-shadow: 0 0 20px rgba(255, 23, 68, 0.5); }
            50% { box-shadow: 0 0 40px rgba(255, 23, 68, 0.8); }
        }

        .bot-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 10px;
        }

        .bot-username {
            font-size: 20px;
            font-weight: bold;
            color: var(--text-primary);
            text-shadow: 0 0 10px var(--border-accent), 0 0 2px #000;
            cursor: pointer;
            transition: all 0.3s;
            position: relative;
        }

        .bot-username:hover {
            color: #fff;
            text-shadow: 0 0 20px var(--border-accent), 0 0 5px #000;
            transform: scale(1.05);
        }

        .bot-username:hover::after {
            content: '🔍 Kliknij aby otworzyć szczegóły';
            position: absolute;
            top: -30px;
            left: 0;
            background: var(--border-accent);
            color: #ffffff;
            padding: 5px 10px;
            border-radius: 4px;
            font-size: 11px;
            white-space: nowrap;
            box-shadow: 0 0 15px var(--border-glow-strong);
            z-index: 1000;
        }

        .bot-controls {
            display: flex;
            gap: 10px;
            align-items: center;
        }

        .bot-status {
            padding: 5px 10px;
            border-radius: 4px;
            font-size: 11px;
            font-weight: bold;
            text-transform: uppercase;
        }

        .status-idle { background: #444; color: #aaa; }
        .status-connecting { background: var(--status-info); color: #fff; }
        .status-spawned { background: var(--status-success); color: #fff; }
        .status-ready { background: var(--text-accent); color: #fff; }
        .status-kicked { background: var(--status-error); color: #fff; }
        .status-error { background: var(--status-error); color: #fff; }
        .status-disconnected { background: var(--status-warning); color: #000; }

        .bot-close-btn {
            background: var(--status-error);
            color: #fff;
            border: none;
            width: 25px;
            height: 25px;
            border-radius: 50%;
            cursor: pointer;
            font-size: 16px;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: all 0.3s;
            padding: 0;
        }

        .bot-close-btn:hover {
            background: #ff6666;
            transform: rotate(90deg);
        }

        .bot-console {
            background: #000;
            padding: 12px;
            border-radius: 4px;
            height: 140px;
            display: flex;
            flex-direction: column;
            overflow-y: scroll;
            font-size: 11px;
            line-height: 1.2;
            margin-top: 10px;
            border: 1px solid var(--border-accent);
            color: var(--text-primary);
        }

        .bot-console::-webkit-scrollbar {
            width: 8px;
        }

        .bot-console::-webkit-scrollbar-track {
            background: #000;
        }

        .bot-console::-webkit-scrollbar-thumb {
            background: var(--border-accent);
            border-radius: 4px;
        }

        .nearby-players {
            background: rgba(0, 102, 255, 0.1);
            padding: 8px;
            border-radius: 4px;
            margin-top: 8px;
            border-left: 3px solid var(--status-success);
            font-size: 11px;
        }

        .nearby-players-title {
            color: var(--status-success);
            font-weight: bold;
            margin-bottom: 5px;
        }

        .player-list {
            color: var(--text-secondary);
            line-height: 1.4;
        }

        .advanced-option {
            margin-bottom: 20px;
            padding: 15px;
            background: rgba(0, 102, 255, 0.1);
            border-radius: 4px;
            border-left: 3px solid var(--border-accent);
        }

        .advanced-option label {
            display: block;
            margin-bottom: 8px;
        }

        .chat-input-container {
            display: flex;
            gap: 10px;
            margin-top: 10px;
        }

        .chat-input-container input {
            flex: 1;
            margin: 0;
            padding: 8px;
            font-size: 12px;
        }

        .chat-send-btn {
            padding: 8px 15px;
            margin: 0;
            font-size: 12px;
            width: auto;
        }

        .terminal-container {
            display: flex;
            flex-direction: column;
            height: 100%;
        }

        .terminal-title {
            color: var(--text-primary);
            font-size: 20px;
            font-weight: bold;
            margin-bottom: 15px;
            text-shadow: 0 0 15px var(--border-accent);
            text-align: center;
            border-bottom: 2px solid var(--border-accent);
            padding-bottom: 10px;
        }

        .terminal-output {
            flex: 1;
            background: #000;
            border: 2px solid var(--border-accent);
            border-radius: 6px;
            padding: 15px;
            overflow-y: auto;
            font-family: 'Courier New', monospace;
            font-size: 13px;
            line-height: 1.6;
            color: var(--text-primary);
            margin-bottom: 15px;
            box-shadow: inset 0 0 20px rgba(0, 102, 255, 0.2);
        }

        .terminal-output::-webkit-scrollbar {
            width: 10px;
        }

        .terminal-output::-webkit-scrollbar-track {
            background: #000;
        }

        .terminal-output::-webkit-scrollbar-thumb {
            background: var(--border-accent);
            border-radius: 5px;
        }

        .terminal-line {
            margin-bottom: 8px;
            padding: 5px;
            border-left: 2px solid transparent;
            transition: all 0.2s;
        }

        .terminal-line:hover {
            background: rgba(0, 102, 255, 0.1);
            border-left-color: var(--border-accent);
        }

        .terminal-prompt {
            color: var(--status-success);
            font-weight: bold;
            text-shadow: 0 0 8px var(--status-success);
        }

        .terminal-command {
            color: var(--text-primary);
            margin-left: 10px;
        }

        .terminal-input-container {
            display: flex;
            gap: 10px;
        }

        .terminal-input {
            flex: 1;
            padding: 12px;
            background: var(--bg-input);
            border: 2px solid var(--border-accent);
            color: var(--text-primary);
            font-family: 'Courier New', monospace;
            border-radius: 4px;
            font-size: 14px;
            transition: all 0.3s;
        }

        .terminal-input:focus {
            outline: none;
            border-color: var(--text-primary);
            box-shadow: 0 0 20px var(--border-glow-strong);
        }

        .terminal-send-btn {
            padding: 12px 25px;
            background: linear-gradient(135deg, var(--btn-blue-start) 0%, var(--btn-blue-end) 100%);
            border: none;
            color: var(--btn-text);
            font-weight: bold;
            font-size: 14px;
            cursor: pointer;
            border-radius: 4px;
            text-transform: uppercase;
            transition: all 0.3s;
            width: auto;
            margin: 0;
            box-shadow: 0 0 20px var(--border-glow);
        }

        .terminal-send-btn:hover {
            transform: translateY(-2px);
            box-shadow: 0 0 30px var(--border-glow-strong);
        }

        .terminal-help {
            background: rgba(0, 102, 255, 0.1);
            padding: 12px;
            border-radius: 4px;
            margin-bottom: 15px;
            border-left: 3px solid var(--status-success);
            font-size: 11px;
            line-height: 1.5;
            color: var(--status-warning);
        }

        .terminal-help strong {
            color: var(--text-primary);
            text-shadow: 0 0 8px var(--border-accent);
        }

        .gui-slot-line {
            color: var(--text-primary);
            padding-left: 20px;
            font-weight: normal;
        }

        .gui-slot-empty {
            color: #666;
        }

        .gui-header {
            color: var(--text-accent);
            font-weight: bold;
            text-shadow: var(--text-accent-glow);
        }

        .modal-overlay {
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0, 0, 0, 0.95);
            display: none;
            justify-content: center;
            align-items: center;
            z-index: 1000;
            backdrop-filter: blur(8px);
        }

        .modal-overlay.active {
            display: flex;
        }

        .modal-content {
            background: rgba(0, 0, 0, 0.98);
            border: 3px solid var(--border-accent);
            border-radius: 12px;
            width: 90%;
            max-width: 1400px;
            height: 90%;
            padding: 30px;
            box-shadow: 0 0 60px var(--border-glow-strong);
            display: flex;
            flex-direction: column;
            animation: modalSlideIn 0.3s ease-out;
        }

        @keyframes modalSlideIn {
            from {
                opacity: 0;
                transform: scale(0.9) translateY(-50px);
            }
            to {
                opacity: 1;
                transform: scale(1) translateY(0);
            }
        }

        .modal-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 20px;
            border-bottom: 2px solid var(--border-accent);
            padding-bottom: 15px;
        }

        .modal-title {
            font-size: 36px;
            color: var(--text-primary);
            text-shadow: var(--text-accent-glow);
            font-weight: bold;
        }

        .modal-title::before {
            content: '🤖 ';
            font-size: 32px;
            margin-right: 10px;
        }

        .modal-close-btn {
            background: var(--status-error);
            color: #fff;
            border: none;
            width: 45px;
            height: 45px;
            border-radius: 50%;
            cursor: pointer;
            font-size: 28px;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: all 0.3s;
            padding: 0;
        }

        .modal-close-btn:hover {
            background: #ff6666;
            transform: rotate(90deg) scale(1.1);
        }

        .modal-info-row {
            display: flex;
            gap: 15px;
            margin-bottom: 20px;
            flex-wrap: wrap;
        }

        .modal-info-box {
            flex: 1;
            min-width: 200px;
            background: rgba(0, 102, 255, 0.1);
            border: 1px solid var(--border-accent);
            border-radius: 8px;
            padding: 15px;
            text-align: center;
        }

        .modal-info-label {
            color: var(--text-secondary);
            font-size: 11px;
            text-transform: uppercase;
            margin-bottom: 8px;
            letter-spacing: 1px;
        }

        .modal-info-value {
            color: var(--text-primary);
            font-size: 20px;
            font-weight: bold;
            text-shadow: 0 0 10px var(--border-accent);
        }

        .modal-viewer-section {
            background: rgba(0, 102, 255, 0.05);
            border: 2px solid var(--border-accent);
            border-radius: 8px;
            padding: 20px;
            margin-bottom: 20px;
        }

        .modal-viewer-title {
            font-size: 20px;
            color: var(--text-primary);
            text-shadow: 0 0 10px var(--border-accent);
            margin-bottom: 15px;
            text-align: center;
        }

        .modal-viewer-title::before {
            content: '🎥 ';
            font-size: 24px;
        }

        .modal-viewer-controls {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 15px;
        }

        .modal-viewer-btn {
            padding: 15px;
            background: linear-gradient(135deg, var(--btn-blue-start) 0%, var(--btn-blue-end) 100%);
            border: none;
            color: var(--btn-text);
            font-weight: bold;
            font-size: 14px;
            cursor: pointer;
            border-radius: 6px;
            text-transform: uppercase;
            letter-spacing: 1px;
            transition: all 0.3s;
            box-shadow: 0 0 20px var(--border-glow);
        }

        .modal-viewer-btn:hover:not(:disabled) {
            transform: translateY(-2px);
            box-shadow: 0 0 30px var(--border-glow-strong);
        }

        .modal-viewer-btn:disabled {
            background: #444;
            color: #888;
            cursor: not-allowed;
            box-shadow: none;
        }

        .modal-viewer-btn.copy {
            background: linear-gradient(135deg, #444 0%, #222 100%);
            box-shadow: none;
            border: 1px solid var(--border-accent);
            color: var(--text-primary);
        }

        .modal-viewer-btn.copy:hover:not(:disabled) {
            background: linear-gradient(135deg, #555 0%, #333 100%);
            box-shadow: 0 0 15px var(--border-glow);
        }

        .modal-console-section {
            flex: 1;
            display: flex;
            flex-direction: column;
            min-height: 0;
        }

        .modal-console-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 10px;
        }

        .modal-console-title {
            font-size: 18px;
            color: var(--text-primary);
            font-weight: bold;
        }

        .modal-copy-logs-btn {
            padding: 8px 15px;
            background: linear-gradient(135deg, var(--btn-blue-start) 0%, var(--btn-blue-end) 100%);
            border: none;
            color: var(--btn-text);
            font-weight: bold;
            font-size: 12px;
            cursor: pointer;
            border-radius: 4px;
            text-transform: uppercase;
            transition: all 0.3s;
        }

        .modal-copy-logs-btn:hover {
            transform: scale(1.05);
            box-shadow: 0 0 20px var(--border-glow-strong);
        }

        .modal-console {
            flex: 1;
            background: #000;
            border: 2px solid var(--border-accent);
            border-radius: 8px;
            padding: 20px;
            overflow-y: auto;
            font-size: 13px;
            line-height: 1.5;
            color: var(--text-primary);
            font-family: 'Courier New', monospace;
        }

        .modal-console::-webkit-scrollbar {
            width: 12px;
        }

        .modal-console::-webkit-scrollbar-track {
            background: #000;
        }

        .modal-console::-webkit-scrollbar-thumb {
            background: var(--border-accent);
            border-radius: 6px;
        }

        .modal-chat-section {
            margin-top: 15px;
            display: flex;
            gap: 10px;
        }

        .modal-chat-input {
            flex: 1;
            padding: 12px;
            background: var(--bg-input);
            border: 2px solid var(--border-accent);
            color: var(--text-primary);
            font-family: 'Courier New', monospace;
            border-radius: 6px;
            font-size: 14px;
        }

        .modal-chat-input:focus {
            outline: none;
            box-shadow: 0 0 20px var(--border-glow-strong);
        }

        .modal-chat-send {
            padding: 12px 25px;
            background: linear-gradient(135deg, var(--btn-blue-start) 0%, var(--btn-blue-end) 100%);
            border: none;
            color: var(--btn-text);
            font-weight: bold;
            font-size: 14px;
            cursor: pointer;
            border-radius: 6px;
            text-transform: uppercase;
            transition: all 0.3s;
        }

        .modal-chat-send:hover {
            transform: scale(1.05);
            box-shadow: 0 0 20px var(--border-glow-strong);
        }

        .toast {
            position: fixed;
            bottom: 30px;
            right: 30px;
            background: var(--border-accent);
            color: var(--btn-text);
            padding: 15px 25px;
            border-radius: 8px;
            font-weight: bold;
            font-size: 14px;
            box-shadow: 0 0 30px var(--border-glow-strong);
            opacity: 0;
            transform: translateY(20px);
            transition: all 0.3s;
            pointer-events: none;
            z-index: 10000;
        }

        .toast.show {
            opacity: 1;
            transform: translateY(0);
        }

        .tabs-content::-webkit-scrollbar,
        .main-content::-webkit-scrollbar,
        .bot-grid::-webkit-scrollbar {
            width: 12px;
        }

        .tabs-content::-webkit-scrollbar-track,
        .main-content::-webkit-scrollbar-track,
        .bot-grid::-webkit-scrollbar-track {
            background: rgba(0, 0, 0, 0.5);
        }

        .tabs-content::-webkit-scrollbar-thumb,
        .main-content::-webkit-scrollbar-thumb,
        .bot-grid::-webkit-scrollbar-thumb {
            background: var(--border-accent);
            border-radius: 6px;
        }
    </style>
`;

const styleStartIndex = htmlContent.indexOf('<style>');
const styleEndIndex = htmlContent.indexOf('</style>') + 8;

if (styleStartIndex !== -1 && styleEndIndex !== -1) {
    const updatedHtml = htmlContent.substring(0, styleStartIndex) + newStyle + htmlContent.substring(styleEndIndex);
    fs.writeFileSync(filePath, updatedHtml, 'utf8');
    console.log('SUCCESS: Style updated successfully.');
} else {
    console.error('ERROR: Could not find <style> tags in file.');
}
