// Pane Windows — content bridge
// Receives broadcastPrompt / broadcastFile from the panes page (window.postMessage)
// and types the text / attaches the file into whatever input is on each pane's page.

(() => {
  const isVisible = (node) => {
    if (!node) return false;
    const cs = getComputedStyle(node);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
    const r = node.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };

  const isEditable = (node) => {
    if (!node || !isVisible(node)) return false;
    if (node.getAttribute('aria-hidden') === 'true') return false;
    if (node.disabled || node.readOnly) return false;
    if (node instanceof HTMLTextAreaElement) return true;
    if (node instanceof HTMLInputElement && ['', 'text', 'search', 'url'].includes(node.type)) return true;
    if (node.isContentEditable) return true;
    return node.getAttribute('role') === 'textbox';
  };

  const findInput = () => {
    if (isEditable(document.activeElement)) return document.activeElement;

    const candidates = Array.from(document.querySelectorAll(
      '[contenteditable="true"], [role="textbox"], textarea, input[type="text"], input[type="search"], input:not([type])'
    )).filter(isEditable);

    if (!candidates.length) return null;
    // Inputs sit near the bottom of the page — prefer the lowest one
    candidates.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
    return candidates[0];
  };

  const fireInput = (el, text) => {
    el.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: text }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };

  const setText = (el, text) => {
    el.focus();

    if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
      setter.call(el, text);
      fireInput(el, text);
      return;
    }

    // contenteditable: select everything inside the editor, then insert via execCommand.
    // NOTE: execCommand('insertText') fires its own native `input` event, which
    // editors like Quill/ProseMirror (Gemini, Claude, ChatGPT) rely on. Do NOT
    // dispatch a second InputEvent afterwards or the text lands twice.
    try {
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);
      const ok = document.execCommand('insertText', false, text);
      if (ok && el.textContent.trim()) return;
      throw new Error('execCommand insertText failed');
    } catch {
      el.textContent = text;
      try {
        const sel = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
      } catch { /* ignore */ }
      fireInput(el, text);
    }
  };

  const pressEnter = (el) => {
    for (const type of ['keydown', 'keypress', 'keyup']) {
      el.dispatchEvent(new KeyboardEvent(type, {
        bubbles: true, cancelable: true, key: 'Enter', code: 'Enter', which: 13, keyCode: 13,
      }));
    }
  };

  const SEND_SELECTORS = [
    'button[data-testid="send-button"]',
    'button[aria-label*="send" i]',
    'button[aria-label*="submit" i]',
    'button[title*="send" i]',
    'button[type="submit"]',
    'button[class*="send"]',
    'div[role="button"][aria-label*="send" i]',
    'div[role="button"][aria-label*="submit" i]',
  ];

  const findSendButton = () => {
    for (const sel of SEND_SELECTORS) {
      const btn = Array.from(document.querySelectorAll(sel)).find((b) => {
        if (!isVisible(b)) return false;
        if (b.disabled) return false;
        if (b.getAttribute('aria-disabled') === 'true') return false;
        return true;
      });
      if (btn) return btn;
    }
    return null;
  };

  const clickSend = (el) => {
    const btn = findSendButton();
    if (btn) {
      btn.click();
      return true;
    }
    const form = el.closest('form');
    if (form && form.requestSubmit) {
      form.requestSubmit();
      return true;
    }
    return false;
  };

  const submit = (el, text) => {
    pressEnter(el);
    // If after a moment the text is still sitting in the box, try the send button.
    setTimeout(() => {
      const still = el.isContentEditable ? (el.textContent || '').includes(text.slice(0, 24)) : el.value === text;
      if (still) clickSend(el);
    }, 350);
  };

  const dataUrlToFile = async (dataUrl, type, name) => {
    const blob = await (await fetch(dataUrl)).blob();
    return new File([blob], name, { type });
  };

  const attachFile = async (fileData, fileType, fileName) => {
    let file;
    try { file = await dataUrlToFile(fileData, fileType, fileName); } catch { return; }

    const dt = new DataTransfer();
    dt.items.add(file);

    // 1) prefer a hidden file input (Claude has a dedicated one)
    const fileInput = document.querySelector('#chat-input-file-upload-onpage, input[type="file"]');
    if (fileInput) {
      try {
        fileInput.files = dt.files;
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      } catch { /* fall through */ }
    }

    // 2) otherwise synthesize a paste on the editor
    const el = findInput();
    if (!el) return;
    el.focus();
    try {
      const ev = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt });
      el.dispatchEvent(ev);
    } catch { /* ignore */ }
  };

  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg || msg.source !== 'pane-windows') return;

    if (msg.type === 'broadcastPrompt') {
      const el = findInput();
      if (!el) return;
      setText(el, String(msg.prompt || ''));
      submit(el, String(msg.prompt || ''));
      return;
    }

    if (msg.type === 'broadcastFile') {
      attachFile(msg.fileData, msg.fileType, msg.fileName);
    }
  });
})();
