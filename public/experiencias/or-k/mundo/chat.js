// Direct chat with the O R-K customer-service agents. Answers come from /api/agente;
// when the server has no AI key (or fails) the agent falls back to local answers.
const $ = (s) => document.querySelector(s);

import { think } from './brain.js?v=4';
const STARTERS = {
  centro: ['¿Qué hace O R-K?', '¿Qué stand me conviene?'],
  aldea: ['¿Qué procesos puedo automatizar?', '¿Pueden conectar mis sistemas?'],
  molino: ['¿Cómo consigo más conversiones?', '¿Qué debería medir en mis campañas?'],
  bosque: ['¿Cómo activo mi comunidad?', '¿Qué contenido debería probar?'],
  lago: ['¿Cómo unifico mi catálogo?', '¿Qué incluye un sistema visual?'],
  torre: ['¿Cómo empiezo una tienda web?', '¿Qué necesita mi sitio actual?'],
  ruinas: ['¿Qué indicadores debo medir?', '¿Cómo construyo mi primer tablero?'],
  helada: ['¿Cómo planeo un video de marca?', '¿Qué formatos necesito para redes?'],
  volcan: ['¿Cómo diferencio mi marca?', '¿Cuándo tiene sentido renovar mi identidad?'],
};

const EN = {
  centro: ['Reception', 'I can help you find the right stand for your business.', 'What does O R-K do?', 'Which stand should I visit?'],
  aldea: ['Technology and development', 'We build digital tools and connect the systems your team already uses.', 'What can I automate?', 'Can you connect my systems?'],
  molino: ['Marketing and performance', 'We help teams attract customers and measure what turns interest into sales.', 'How can I improve conversions?', 'What should my campaigns measure?'],
  bosque: ['Community and content', 'We plan content and help brands build a community around it.', 'How do I engage my community?', 'What content should I try?'],
  lago: ['Corporate design', 'We create consistent visual materials, from catalogs to sales presentations.', 'How can I unify my catalog?', 'What goes into a visual system?'],
  torre: ['Web platforms', 'We design websites and online stores around the way your business works.', 'How do I start an online store?', 'What does my website need?'],
  ruinas: ['Analytics and KPIs', 'We help teams track the right numbers and turn them into decisions.', 'Which metrics should I track?', 'How do I build my first dashboard?'],
  helada: ['Audiovisual production', 'We plan and produce video and images for the channels your customers use.', 'How do I plan a brand video?', 'Which video formats should I use?'],
  volcan: ['Brand strategy and identity', 'We clarify what makes your brand different and give it a visual identity.', 'How can I stand out?', 'When should I refresh my brand?'],
};

function initialLanguage() {
  const requested = new URLSearchParams(location.search).get('lang');
  if (requested === 'en' || requested === 'es') return requested;
  try { return localStorage.getItem('ork-pavilion-lang') ?? localStorage.getItem('ork-lang') ?? 'es'; }
  catch { return 'es'; }
}

export function createChat({ onReply, onOpen, onClose, openChallenge, enterWorld, onListen, onSend, onGreeting, wantsVoice }) {
  const panel = $('#chat'), log = $('#chatLog'), form = $('#chatForm'), input = $('#chatInput'), chips = $('#chatChips');
  const submit = form.querySelector('button[type="submit"]');
  const language = $('#chatLanguage');
  let lang = initialLanguage() === 'en' ? 'en' : 'es';
  const english = () => lang === 'en';
  const prompt = () => english() ? 'Type or use the microphone…' : 'Escribe o usa el 🎤…';
  const histories = {}, minds = {};
  let current = null, busy = false, activeRequest = null;

  const bubble = (role, text, cls = '') => {
    const p = document.createElement('p');
    p.className = `msg ${role} ${cls}`.trim(); p.textContent = text;
    log.appendChild(p); log.scrollTop = log.scrollHeight; return p;
  };
  const setBusy = (value) => {
    busy = value;
    form.classList.toggle('busy', value);
    submit.disabled = value;
    language.disabled = value;
  };
  function renderStarters() {
    chips.replaceChildren();
    if (histories[current.id].some(({ role }) => role === 'user')) return;
    for (const question of (english() ? EN[current.id]?.slice(2) : STARTERS[current.id]) ?? []) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = question;
      button.onclick = () => { void send(question); };
      chips.append(button);
    }
  }
  const render = () => {
    log.replaceChildren();
    for (const m of histories[current.id]) bubble(m.role, m.content);
    renderStarters();
  };

  async function send(text) {
    text = text.trim().slice(0, 400);
    if (!text || busy || !current) return;
    const { id } = current, history = histories[id];
    const controller = new AbortController();
    activeRequest = controller;
    onSend?.();
    const message = { role: 'user', content: text };
    history.push(message); bubble('user', text);
    controller.signal.addEventListener('abort', () => {
      const index = history.indexOf(message);
      if (index !== -1) history.splice(index, 1);
    }, { once: true });
    input.value = ''; setBusy(true); renderStarters();
    const typing = bubble('assistant', (english() ? `${current.short} is replying…` : `${current.short} está escribiendo…`), 'typing');
    let reply = null, audio = null;
    try {
      const res = await fetch('/api/agente', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ agent: id, messages: history.slice(-12), voice: wantsVoice?.() === true, lang }), signal: controller.signal });
      const data = await res.json().catch(() => ({}));
      if (res.ok && typeof data.reply === 'string' && data.reply) {
        reply = data.reply;
        if (typeof data.audio === 'string') audio = data.audio;
      }
    } catch { /* offline: use the local answer */ }
    if (activeRequest !== controller) return;
    activeRequest = null;
    reply ??= english()
      ? `${EN[id][1]} If you share your main goal through the contact form, our team can help you plan the next step.`
      : think(id, text, (minds[id] ??= {}));
    typing.remove();
    history.push({ role: 'assistant', content: reply });
    setBusy(false);
    if (current?.id === id) {
      bubble('assistant', reply);
      input.focus();
      onReply?.(id, reply, audio, lang);
    }
  }

  form.onsubmit = (e) => { e.preventDefault(); send(input.value); };

  // ---- talk with your voice (Web Speech API speech recognition) ----
  const mic = $('#chatMic'), SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const isSafari = /^((?!chrome|android|crios|edg).)*safari/i.test(navigator.userAgent);
  let rec = null, listening = false, heard = '', micReady = false;
  const help = document.createElement('p'); help.id = 'chatMicHelp'; help.setAttribute('role', 'status'); help.hidden = true;
  form.after(help);
  const showHelp = (html) => { help.innerHTML = html; help.hidden = !html; };
  const HELP = {
    blocked: isSafari
      ? '🎤 El micrófono está bloqueado. En Safari ve a <b>Safari › Ajustes para este sitio web › Micrófono › Permitir</b>. Si sigue sin funcionar, revisa <b>Ajustes del Sistema › Privacidad y seguridad › Micrófono</b> y activa Safari.'
      : '🎤 El micrófono está bloqueado. Haz clic en el ícono <b>de la izquierda de la barra de direcciones</b> (🔒 o ⓘ) › <b>Micrófono › Permitir</b> y recarga. Si sigue igual, en el Mac abre <b>Ajustes del Sistema › Privacidad y seguridad › Micrófono</b> y activa tu navegador.',
    service: isSafari
      ? '🎤 Safari necesita el <b>Dictado</b> activado: <b>Ajustes del Sistema › Teclado › Dictado</b>. Mientras tanto, puedes escribirme.'
      : '🎤 El reconocimiento de voz no está disponible en este navegador ahora mismo. Prueba en Chrome o escríbeme.',
    nodevice: '🎤 No encuentro un micrófono conectado. Revisa que esté activo o escríbeme.',
    network: '🎤 El reconocimiento de voz necesita conexión a internet. Revísala o escríbeme.',
  };
  const setMic = (on) => {
    listening = on;
    mic.setAttribute('aria-pressed', String(on));
    input.placeholder = on ? (english() ? 'Listening… speak now' : 'Te escucho… habla ahora') : prompt();
  };
  // ask for the microphone explicitly first: this is what shows the browser's permission prompt
  async function ensureMic() {
    if (micReady || !navigator.mediaDevices?.getUserMedia) return true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach(t => t.stop()); micReady = true; return true;
    } catch (err) {
      showHelp(english() ? 'Microphone unavailable. Check this site’s microphone permission or type your message.' : (err?.name === 'NotFoundError' || err?.name === 'OverconstrainedError' ? HELP.nodevice : HELP.blocked));
      return false;
    }
  }
  if (SR && mic) {
    mic.hidden = false;
    rec = new SR(); rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      let interim = ''; heard = '';
      for (const r of e.results) { if (r.isFinal) heard += r[0].transcript; else interim += r[0].transcript; }
      input.value = (heard + interim).trim();
    };
    rec.onend = () => { const said = heard.trim() || input.value.trim(); const was = listening; setMic(false); if (was && said && !busy) send(said); heard = ''; };
    rec.onerror = (e) => {
      setMic(false);
      if (english()) {
        if (e.error === 'not-allowed') micReady = false;
        if (e.error === 'no-speech') input.placeholder = 'I couldn’t hear you. Try the microphone again.';
        else if (e.error !== 'aborted') showHelp('Voice recognition is unavailable. Check your microphone or type a message.');
        return;
      }
      if (e.error === 'not-allowed') { micReady = false; showHelp(HELP.blocked); }
      else if (e.error === 'service-not-allowed') showHelp(HELP.service);
      else if (e.error === 'audio-capture') showHelp(HELP.nodevice);
      else if (e.error === 'network') showHelp(HELP.network);
      else if (e.error === 'no-speech') input.placeholder = 'No te escuché. Pulsa 🎤 e inténtalo de nuevo.';
    };
    mic.onclick = async () => {
      if (busy) return;
      if (listening) { rec.stop(); return; }
      const conversation = current;
      if (!(await ensureMic()) || current !== conversation || panel.hidden || busy || listening) return;
      showHelp(''); onListen?.(); input.value = ''; heard = '';
      rec.lang = english() ? 'en-US' : 'es-CO';
      try { rec.start(); setMic(true); } catch { setMic(false); }
    };
  }
  function localize() {
    panel.lang = lang;
    panel.setAttribute('aria-label', english() ? 'Chat with the O R-K team' : 'Chat con el equipo O R-K');
    language.value = lang;
    input.setAttribute('aria-label', english() ? 'Write your message' : 'Escribe tu mensaje');
    input.placeholder = prompt();
    mic.setAttribute('aria-label', english() ? 'Speak with the microphone' : 'Hablar con el micrófono');
    mic.title = english() ? 'Speak with the microphone' : 'Hablar con el micrófono';
    submit.textContent = english() ? 'Send' : 'Enviar';
    $('#chatClose').setAttribute('aria-label', english() ? 'Close chat' : 'Cerrar chat');
    $('#chatChallenge').textContent = english() ? 'View challenge' : 'Ver reto';
    $('#chatWorld').textContent = english() ? 'Enter this world' : 'Entrar a este mundo';
    $('#chatDisclosure').textContent = english() ? 'AI-generated replies and voices. Prefer to talk to a person?' : 'Respuestas y voces generadas por IA. ¿Prefieres hablar con una persona?';
    $('#chatContact').textContent = english() ? 'Contact us →' : 'Escríbenos →';
    if (!current) return;
    $('#chatName').textContent = english() ? `${current.short} · ${EN[current.id][0]}` : current.name;
    $('#chatRole').textContent = english() ? EN[current.id][0] : current.role;
  }

  language.onchange = () => {
    if (listening) { setMic(false); rec?.abort(); }
    lang = language.value === 'en' ? 'en' : 'es';
    try { localStorage.setItem('ork-pavilion-lang', lang); } catch { /* storage unavailable */ }
    showHelp(''); localize();
    if (current) {
      histories[current.id][0].content = greeting();
      render();
      onSend?.();
    }
  };

  const greeting = () => english()
    ? `Hi, I’m ${current.short}. ${EN[current.id][1]}`
    : current.greeting;

  function open({ id, name, role, greeting: spanishGreeting, hasChallenge }) {
    current = { id, name, short: name.split(' ·')[0], role, greeting: spanishGreeting };
    histories[id] ??= [{ role: 'assistant', content: greeting() }];
    histories[id][0].content = greeting();
    $('#chatChallenge').hidden = $('#chatWorld').hidden = !hasChallenge;
    showHelp(''); localize(); render(); panel.hidden = false;
    document.exitPointerLock?.();
    setTimeout(() => input.focus(), 30);
    onOpen?.(id);
    onGreeting?.(id, greeting(), lang);
  }
  function close() {
    if (panel.hidden) return;
    panel.hidden = true; input.blur();
    if (listening) { setMic(false); rec?.abort(); }
    activeRequest?.abort(); activeRequest = null;
    setBusy(false);
    const id = current?.id; current = null; onClose?.(id);
  }
  $('#chatClose').onclick = close;
  $('#chatChallenge').onclick = () => { const id = current?.id; close(); if (id) openChallenge?.(id); };
  $('#chatWorld').onclick = () => { const id = current?.id; close(); if (id) enterWorld?.(id); };
  return { open, close, isOpen: () => !panel.hidden };
}
