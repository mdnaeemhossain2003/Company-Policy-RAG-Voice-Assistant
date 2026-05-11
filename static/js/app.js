// ── State ─────────────────────────────────────────────────────────────────────
function generateSessionId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const getRandom = () => {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const arr = new Uint8Array(1);
      crypto.getRandomValues(arr);
      return arr[0] / 255;
    }
    return Math.random();
  };
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.floor(getRandom() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

const state = {
  sessionId: generateSessionId(),
  mode: 'text',        // 'text' | 'voice'
  isRecording: false,
  isProcessing: false,
  mediaRecorder: null,
  audioChunks: [],
  messageCount: 0,
};

// ── DOM refs ──────────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);
const messagesEl    = $('messages');
const emptyState    = $('empty-state');
const textPanel     = $('text-panel');
const voicePanel    = $('voice-panel');
const textInput     = $('text-input');
const sendBtn       = $('send-btn');
const voiceBtn      = $('voice-btn');
const voiceLabel    = $('voice-label');
const tabText       = $('tab-text');
const tabVoice      = $('tab-voice');
const fileInput     = $('file-input');
const fileList      = $('file-list');
const statusDot     = $('status-dot');
const statusLabel   = $('status-label');
const toastContainer = $('toast-container');

// ── Toast ─────────────────────────────────────────────────────────────────────
function toast(msg, type = 'info', duration = 3500) {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  toastContainer.appendChild(el);
  setTimeout(() => el.remove(), duration);
}

// ── Mode tabs ─────────────────────────────────────────────────────────────────
function setMode(mode) {
  state.mode = mode;
  tabText.classList.toggle('active', mode === 'text');
  tabVoice.classList.toggle('active', mode === 'voice');
  textPanel.classList.toggle('hidden', mode !== 'text');
  voicePanel.classList.toggle('hidden', mode !== 'voice');
}
tabText.addEventListener('click', () => setMode('text'));
tabVoice.addEventListener('click', () => setMode('voice'));

// ── Messages ──────────────────────────────────────────────────────────────────
function hideEmpty() {
  if (emptyState) emptyState.style.display = 'none';
}

function appendMessage(role, content, isVoiceTranscript = null) {
  hideEmpty();
  const wrap = document.createElement('div');
  wrap.className = `message ${role}`;

  const meta = document.createElement('div');
  meta.className = 'message-meta';
  meta.textContent = role === 'user' ? 'you' : 'assistant';

  if (isVoiceTranscript) {
    const transcript = document.createElement('div');
    transcript.className = 'voice-transcript';
    transcript.textContent = `🎙 "${isVoiceTranscript}"`;
    wrap.appendChild(transcript);
  }

  const bubble = document.createElement('div');
  bubble.className = 'message-bubble';
  bubble.textContent = content;

  wrap.appendChild(meta);
  wrap.appendChild(bubble);
  messagesEl.appendChild(wrap);
  scrollToBottom();
  return bubble;
}

function appendTyping() {
  hideEmpty();
  const wrap = document.createElement('div');
  wrap.className = 'message assistant';
  wrap.id = 'typing-indicator';

  const meta = document.createElement('div');
  meta.className = 'message-meta';
  meta.textContent = 'assistant';

  const bubble = document.createElement('div');
  bubble.className = 'message-bubble';
  bubble.innerHTML = '<div class="typing-dots"><span></span><span></span><span></span></div>';

  wrap.appendChild(meta);
  wrap.appendChild(bubble);
  messagesEl.appendChild(wrap);
  scrollToBottom();
  return { wrap, bubble };
}

function scrollToBottom() {
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

// ── Text chat (SSE streaming) ─────────────────────────────────────────────────
async function sendTextMessage() {
  const message = textInput.value.trim();
  if (!message || state.isProcessing) return;

  state.isProcessing = true;
  sendBtn.disabled = true;
  textInput.value = '';
  textInput.style.height = '';

  appendMessage('user', message);
  const { wrap, bubble } = appendTyping();

  try {
    const res = await fetch('/api/chat/text', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, session_id: state.sessionId }),
    });

    if (!res.ok) throw new Error(`Server error ${res.status}`);

    // Update session id if server assigned one
    const newSessionId = res.headers.get('X-Session-Id');
    if (newSessionId) state.sessionId = newSessionId;

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let fullText = '';
    let started = false;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const raw = decoder.decode(value);
      for (const line of raw.split('\n')) {
        if (!line.startsWith('data: ')) continue;
        const token = line.slice(6);
        if (token === '[DONE]') break;
        if (!started) {
          // Replace typing indicator with actual bubble
          bubble.innerHTML = '';
          started = true;
        }
        fullText += token;
        bubble.textContent = fullText;
        scrollToBottom();
      }
    }
  } catch (err) {
    wrap.remove();
    toast('Failed to get response. Check your connection.', 'error');
    console.error(err);
  } finally {
    state.isProcessing = false;
    sendBtn.disabled = false;
    textInput.focus();
  }
}

sendBtn.addEventListener('click', sendTextMessage);
textInput.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendTextMessage(); }
});
textInput.addEventListener('input', () => {
  textInput.style.height = '';
  textInput.style.height = Math.min(textInput.scrollHeight, 140) + 'px';
});

// ── Voice chat ────────────────────────────────────────────────────────────────
async function toggleRecording() {
  if (state.isProcessing) return;

  if (!state.isRecording) {
    await startRecording();
  } else {
    stopRecording();
  }
}

async function startRecording() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    state.audioChunks = [];
    state.mediaRecorder = new MediaRecorder(stream, { mimeType: getSupportedMimeType() });

    state.mediaRecorder.ondataavailable = e => {
      if (e.data.size > 0) state.audioChunks.push(e.data);
    };

    state.mediaRecorder.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      await processVoice();
    };

    state.mediaRecorder.start(100);
    state.isRecording = true;
    voiceBtn.classList.add('recording');
    voiceLabel.textContent = 'tap to stop';
  } catch (err) {
    toast('Microphone access denied.', 'error');
    console.error(err);
  }
}

function stopRecording() {
  if (state.mediaRecorder && state.isRecording) {
    state.mediaRecorder.stop();
    state.isRecording = false;
    voiceBtn.classList.remove('recording');
    voiceBtn.classList.add('processing');
    voiceLabel.textContent = 'processing…';
    state.isProcessing = true;
  }
}

async function processVoice() {
  const mimeType = getSupportedMimeType();
  const blob = new Blob(state.audioChunks, { type: mimeType });
  const ext = mimeType.includes('ogg') ? 'ogg' : mimeType.includes('mp4') ? 'mp4' : 'webm';

  const formData = new FormData();
  formData.append('audio', blob, `recording.${ext}`);
  formData.append('session_id', state.sessionId);

  // Placeholder user bubble while processing
  const userBubble = appendMessage('user', '🎙 Processing voice…');

  try {
    const res = await fetch('/api/chat/voice', {
      method: 'POST',
      body: formData,
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || `Server error ${res.status}`);
    }

    const transcriptHeader = res.headers.get('X-Transcript') || '';
    const transcript = transcriptHeader ? decodeURIComponent(transcriptHeader) : '';
    const newSessionId = res.headers.get('X-Session-Id');
    if (newSessionId) state.sessionId = newSessionId;

    // Update user bubble with transcript
    userBubble.textContent = transcript || '(voice message)';

    const audioBlob = await res.blob();
    const audioUrl = URL.createObjectURL(audioBlob);
    const audio = new Audio(audioUrl);

    // Show assistant response indicator
    appendMessage('assistant', '🔊 Playing audio response…');

    audio.play();
    audio.onended = () => URL.revokeObjectURL(audioUrl);

  } catch (err) {
    userBubble.textContent = '(voice error)';
    toast(`Voice error: ${err.message}`, 'error');
    console.error(err);
  } finally {
    voiceBtn.classList.remove('processing');
    voiceLabel.textContent = 'tap to speak';
    state.isProcessing = false;
  }
}

voiceBtn.addEventListener('click', toggleRecording);

function getSupportedMimeType() {
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
  return types.find(t => MediaRecorder.isTypeSupported(t)) || 'audio/webm';
}

// ── Document upload ───────────────────────────────────────────────────────────
const uploadZone = document.querySelector('.upload-zone');

uploadZone.addEventListener('dragover', e => { e.preventDefault(); uploadZone.classList.add('drag-over'); });
uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('drag-over'));
uploadZone.addEventListener('drop', e => {
  e.preventDefault();
  uploadZone.classList.remove('drag-over');
  [...e.dataTransfer.files].forEach(uploadFile);
});

fileInput.addEventListener('change', () => {
  [...fileInput.files].forEach(uploadFile);
  fileInput.value = '';
});

async function uploadFile(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (!['pdf', 'txt', 'md'].includes(ext)) {
    toast(`Unsupported file: .${ext}`, 'error');
    return;
  }

  const item = addFileItem(file.name, 'uploading…', 'loading');

  const formData = new FormData();
  formData.append('file', file);

  try {
    const res = await fetch('/api/documents/upload', {
      method: 'POST',
      body: formData,
    });
    const data = await res.json();

    if (!res.ok) throw new Error(data.detail || 'Upload failed');

    updateFileItem(item, `${data.chunks_stored} chunks`, 'done');
    toast(`"${file.name}" ingested (${data.chunks_stored} chunks)`, 'success');
    setStatus('ready');
  } catch (err) {
    updateFileItem(item, 'error', 'error');
    toast(`Upload failed: ${err.message}`, 'error');
  }
}

function addFileItem(name, meta, status) {
  const icons = { pdf: '📄', txt: '📝', md: '📋' };
  const ext = name.split('.').pop().toLowerCase();
  const el = document.createElement('div');
  el.className = `file-item ${status}`;
  el.innerHTML = `
    <span class="file-item-icon">${icons[ext] || '📁'}</span>
    <span class="file-item-name" title="${name}">${name}</span>
    <span class="file-item-meta">${meta}</span>
  `;
  fileList.appendChild(el);
  return el;
}

function updateFileItem(el, meta, status) {
  el.className = `file-item ${status}`;
  el.querySelector('.file-item-meta').textContent = meta;
}

function setStatus(s) {
  statusDot.className = `status-dot ${s}`;
  statusLabel.textContent = s === 'ready' ? 'READY' : 'OFFLINE';
}

// ── Init ──────────────────────────────────────────────────────────────────────
setMode('text');
setStatus('ready');
