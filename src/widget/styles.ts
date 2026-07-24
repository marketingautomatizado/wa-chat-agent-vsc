export const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;700&display=swap');

:root {
  --wac-primary: #902ef2;
  --wac-secondary: #c930dd;
  --wac-gradient: linear-gradient(135deg, #902ef2 0%, #c930dd 100%);
}

#wac-root,
#wac-root * {
  box-sizing: border-box;
  font-family: 'Nunito', 'Open Sans', system-ui, -apple-system, sans-serif;
}

#wac-bubble {
  position: fixed; bottom: 24px; right: 24px; z-index: 9999;
  width: 56px; height: 56px; border-radius: 50%;
  background: var(--wac-gradient); color: #fff;
  border: none; cursor: pointer; font-size: 24px;
  box-shadow: 0 4px 16px rgba(144, 46, 242, 0.35);
  display: flex; align-items: center; justify-content: center;
  transition: transform 0.15s;
}
#wac-bubble:hover { transform: scale(1.08); }

#wac-panel {
  position: fixed !important;
  bottom: 92px !important;
  right: 24px !important;
  z-index: 9998 !important;
  width: 360px !important;
  height: 520px !important;
  max-height: 520px !important;
  min-height: 400px !important;
  background: #fff !important;
  border-radius: 16px !important;
  box-shadow: 0 8px 32px rgba(0,0,0,0.16) !important;
  display: flex !important;
  flex-direction: column !important;
  overflow: hidden !important;
  margin: 0 !important;
  padding: 0 !important;
}
#wac-panel.wac-hidden { display: none !important; }

#wac-messages {
  flex: 1 1 auto !important;
  min-height: 200px !important;
  overflow-y: auto !important;
  padding: 16px !important;
  display: flex !important;
  flex-direction: column !important;
  gap: 10px !important;
}

#wac-header {
  background: var(--wac-gradient); color: #fff;
  padding: 14px 16px; display: flex; justify-content: space-between; align-items: center;
}
#wac-header h3 { margin: 0; font-size: 15px; font-weight: 600; color: #fff !important; }
#wac-brand { display: flex; align-items: center; gap: 10px; }
#wac-logo { width: 34px; height: 34px; border-radius: 50%; object-fit: contain; background: #fff; padding: 4px; box-shadow: 0 1px 3px rgba(0,0,0,0.15); }
#wac-lang-toggle {
  background: rgba(255,255,255,0.2); border: none; color: #fff;
  padding: 4px 10px; border-radius: 12px; cursor: pointer; font-size: 12px;
}
#wac-lang-toggle:hover { background: rgba(255,255,255,0.3); }

.wac-msg {
  max-width: 82%; padding: 10px 14px; border-radius: 16px;
  font-size: 14px; line-height: 1.45; word-break: break-word;
}
.wac-msg-bot { background: #f0f0f0; color: #111; align-self: flex-start; border-bottom-left-radius: 4px; }
.wac-msg-user { background: var(--wac-gradient); color: #fff; align-self: flex-end; border-bottom-right-radius: 4px; }

.wac-typing { display: flex; gap: 4px; align-items: center; padding: 10px 14px; }
.wac-typing span {
  width: 7px; height: 7px; border-radius: 50%; background: #aaa;
  animation: wac-bounce 1.2s infinite;
}
.wac-typing span:nth-child(2) { animation-delay: 0.2s; }
.wac-typing span:nth-child(3) { animation-delay: 0.4s; }
@keyframes wac-bounce { 0%,60%,100%{transform:translateY(0)} 30%{transform:translateY(-6px)} }

.wac-calendly-card {
  background: #faf3ff; border: 1px solid #e6cdf5; border-radius: 12px;
  padding: 14px; margin: 4px 0;
}
.wac-calendly-card p { margin: 0 0 10px; font-size: 13px; color: #444; }
.wac-calendly-card a {
  display: inline-block; background: var(--wac-gradient); color: #fff;
  padding: 8px 18px; border-radius: 8px; text-decoration: none;
  font-size: 13px; font-weight: 600;
}
.wac-calendly-card a:hover { opacity: 0.9; }

#wac-footer { padding: 10px; border-top: 1px solid #eee; display: flex; gap: 8px; }
#wac-input {
  flex: 1; border: 1px solid #ddd; border-radius: 20px;
  padding: 9px 14px; font-size: 14px; outline: none;
}
#wac-input:focus { border-color: var(--wac-primary); }
#wac-send {
  background: var(--wac-gradient); color: #fff; border: none;
  border-radius: 50%; width: 38px; height: 38px; cursor: pointer;
  font-size: 16px; display: flex; align-items: center; justify-content: center;
}
#wac-send:disabled { opacity: 0.5; cursor: not-allowed; }

.wac-error-banner {
  background: #fff3cd; color: #856404; font-size: 12px;
  padding: 6px 12px; text-align: center;
}

@media (max-width: 400px) {
  #wac-panel { right: 0; bottom: 0; width: 100vw; max-height: 70vh; border-radius: 16px 16px 0 0; }
  #wac-bubble { bottom: 16px; right: 16px; }
}
`
