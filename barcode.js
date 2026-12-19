/* Optical ISBN scanner. Camera frames and barcode photos stay in the browser. */
(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const button = el('isbn-camera'), imageButton = el('isbn-image'), input = el('isbn-file');
  const panel = el('isbn-live'), video = el('isbn-video'), cancel = el('isbn-cancel');
  const message = el('isbn-message');
  const canvas = document.createElement('canvas');
  let stream, timer, attempt = 0, running = false;

  function say(text, error = false) {
    message.textContent = text;
    message.classList.toggle('err', error);
  }

  function stop() {
    attempt++;
    clearTimeout(timer);
    if (stream) stream.getTracks().forEach(track => track.stop());
    stream = null;
    video.srcObject = null;
    panel.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    button.disabled = false;
    imageButton.disabled = false;
    running = false;
  }

  function stopSilently() {
    if (running) {
      stop();
      say('');
    }
  }

  function acceptedISBN(value) {
    if (!/^(?:978|979[1-9])\d+$/.test(value) || value.length !== 13) return false;
    return [...value].reduce((sum, digit, i) => sum + Number(digit) * (i % 2 ? 3 : 1), 0) % 10 === 0;
  }

  function decode(source, w, h, rotated = false, full = false) {
    const factor = Math.min(1, (full ? 1600 : 1024) / Math.max(w, h));
    w = Math.max(1, Math.round(w * factor));
    h = Math.max(1, Math.round(h * factor));
    const width = rotated ? h : w, height = rotated ? w : h;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.resetTransform();
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
    if (rotated) { ctx.translate(width, 0); ctx.rotate(Math.PI / 2); }
    ctx.drawImage(source, 0, 0, w, h);
    return BookLensEAN13.read(ctx, width, height, full);
  }

  function found(value) {
    stop();
    say(`ISBN leído: ${value}.`);
    el('q').value = value;
    searchBarcode(value);
    button.focus({ preventScroll: true });
  }

  async function start() {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      say('La cámara necesita una página segura y un navegador compatible. Prueba con una foto o escribe el ISBN.', true);
      return;
    }
    stop();
    const id = attempt;
    running = true;
    button.disabled = true;
    imageButton.disabled = true;
    panel.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    cancel.focus({ preventScroll: true });
    say('Esperando permiso para usar la cámara…');
    try {
      const current = await navigator.mediaDevices.getUserMedia({ audio: false, video: {
        facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 }
      } });
      if (id !== attempt) { current.getTracks().forEach(track => track.stop()); return; }
      stream = current;
      current.getVideoTracks().forEach(track => track.addEventListener('ended', () => {
        if (id !== attempt) return;
        stop();
        say('La cámara se ha interrumpido. Puedes volver a abrirla o elegir una foto.', true);
      }));
      video.srcObject = current;
      await video.play();
      if (id !== attempt) return;
      say('Coloca las barras dentro del marco, con buena luz y sin reflejos.');
      const began = performance.now();
      let last = '', lastAt = 0, otherCode = false;
      const step = () => {
        if (id !== attempt) return;
        const now = performance.now();
        if (now - began >= 45000) {
          stop();
          say('La cámara se ha cerrado sin leer un ISBN. Vuelve a probar, elige una foto o escribe el número.', true);
          button.focus({ preventScroll: true });
          return;
        }
        try {
          if (video.readyState >= 2 && video.videoWidth > 0) {
            // ZXing checks the centre rows first, around the alignment guide.
            const w = video.videoWidth, h = video.videoHeight;
            const value = decode(video, w, h);
            if (acceptedISBN(value)) {
              if (last === value && now - lastAt < 1100) return found(value);
              last = value; lastAt = now;
            } else if (value && !otherCode) {
              otherCode = true;
              say('Ese código no es un ISBN. Busca en la contraportada un código que empiece por 978 o 979.');
            } else if (!otherCode && now - began > 8000) {
              say('Aún no se lee. Gira el libro para que las barras queden verticales, acércalo un poco y evita reflejos.');
            }
          }
        } catch {
          stop();
          say('No se ha podido leer el vídeo. Prueba con una foto o escribe el ISBN.', true);
          return;
        }
        timer = setTimeout(step, 160);
      };
      step();
    } catch (err) {
      if (id !== attempt) return;
      stop();
      const explanations = {
        NotAllowedError: 'No se ha concedido acceso a la cámara. Puedes cambiar el permiso en el navegador, elegir una foto o escribir el ISBN.',
        NotFoundError: 'No se ha encontrado una cámara. Elige una foto o escribe el ISBN.',
        NotReadableError: 'No se ha podido iniciar la cámara. Si otra app la está usando, ciérrala e inténtalo otra vez.'
      };
      say(explanations[err.name] || 'No se ha podido abrir la cámara. Prueba con una foto o escribe el ISBN.', true);
      button.focus({ preventScroll: true });
    }
  }

  async function fromImage(file) {
    stop();
    const id = attempt;
    running = true;
    say('Leyendo el código de la foto…');
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (id !== attempt) return;
      const { naturalWidth: w, naturalHeight: h } = image;
      let code = decode(image, w, h, false, true);
      if (!acceptedISBN(code)) code = decode(image, w, h, true, true) || code;
      if (acceptedISBN(code)) return found(code);
      stop();
      say(code ? 'El código leído no es un ISBN. Busca otro en la contraportada.' : 'No se ha leído ningún ISBN. Elige una foto nítida en la que se vea el código entero, o escríbelo.', true);
    } catch {
      if (id !== attempt) return;
      stop();
      say('No se ha podido leer la imagen. Prueba con otra foto o escribe el ISBN.', true);
    } finally { URL.revokeObjectURL(url); }
  }

  button.addEventListener('click', start);
  imageButton.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    const selected = input.files[0];
    input.value = '';
    if (selected) fromImage(selected);
  });
  function dismiss() {
    stop();
    say('Cámara cerrada.');
    button.focus({ preventScroll: true });
  }
  cancel.addEventListener('click', dismiss);
  panel.addEventListener('keydown', event => { if (event.key === 'Escape') dismiss(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && running) { stop(); say('Escáner pausado al salir de la pestaña.'); }
  });
  window.addEventListener('pagehide', stop);
  ['form', 'file', 'm-cover', 'm-spines', 'drop'].forEach(name => {
    el(name).addEventListener(name === 'form' ? 'submit' : name === 'file' ? 'change' : name === 'drop' ? 'drop' : 'click', () => {
      stopSilently();
      say('');
    });
  });
})();
