/* Optical ISBN scanner. Camera frames and barcode photos stay in the browser. */
(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const button = el('isbn-camera'), imageButton = el('isbn-image'), input = el('isbn-file');
  const panel = el('isbn-live'), video = el('isbn-video'), cancel = el('isbn-cancel');
  const message = el('isbn-message');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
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

  // Scan the full view and then the marked area at higher detail. Alternate tilted
  // passes across frames instead of rotating every frame (which slows down phones).
  const whole = [0, 0, 1, 1], guide = [.07, .22, .86, .56], closeup = [.32, .33, .36, .34];
  const livePasses = [
    [whole, 0, false, 1024], [guide, 0, true, 1440], [closeup, 0, true, 900, 2],
    [whole, 90, true, 1120],
    [guide, 22, true, 1200], [guide, -22, true, 1200],
    [guide, 10, true, 1200], [guide, -10, true, 1200], [whole, 0, true, 1440]
  ];
  const pause = () => new Promise(resolve => setTimeout(resolve, 0));

  function decode(source, sourceW, sourceH, [crop, degrees, full, limit, magnify = 1]) {
    const [left, top, width, height] = crop;
    const sw = width * sourceW, sh = height * sourceH;
    const scale = Math.min(magnify, limit / Math.max(sw, sh));
    const w = Math.max(1, Math.round(sw * scale)), h = Math.max(1, Math.round(sh * scale));
    const radians = degrees * Math.PI / 180;
    const sin = Math.abs(Math.sin(radians)), cos = Math.abs(Math.cos(radians));
    const outW = Math.ceil(w * cos + h * sin - 1e-9);
    const outH = Math.ceil(w * sin + h * cos - 1e-9);
    if (canvas.width !== outW) canvas.width = outW;
    if (canvas.height !== outH) canvas.height = outH;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, outW, outH);
    ctx.translate(outW / 2, outH / 2);
    ctx.rotate(radians);
    ctx.drawImage(source, left * sourceW, top * sourceH, sw, sh, -w / 2, -h / 2, w, h);
    return BookLensEAN13.read(ctx, outW, outH, full);
  }

  function* photoPasses() {
    yield [whole, 0, true, 1800];
    yield [whole, 90, true, 1600];
    yield [closeup, 0, true, 1000, 2];
    yield [closeup, 0, true, 1400, 3];
    // Cover all four corners and the middle at a higher effective resolution.
    const tiles = [[.2, .2, .6, .6], [0, .4, .6, .6], [.4, .4, .6, .6], [0, 0, .6, .6], [.4, 0, .6, .6]];
    for (const tile of tiles) yield [tile, 0, true, 1800];
    for (const angle of [22, -22, 10, -10, 90]) {
      for (const tile of [whole, ...tiles]) yield [tile, angle, true, 1400];
    }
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
    cancelBarcodeSearch();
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
        facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }
      } });
      if (id !== attempt) { current.getTracks().forEach(track => track.stop()); return; }
      stream = current;
      current.getVideoTracks().forEach(track => track.addEventListener('ended', () => {
        if (id !== attempt) return;
        stop();
        say('La cámara se ha interrumpido. Puedes volver a abrirla o elegir una foto.', true);
      }));
      const track = current.getVideoTracks()[0];
      try {
        if (track?.getCapabilities?.().focusMode?.includes('continuous')) {
          track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
        }
      } catch { /* Keep scanning if the camera does not expose focus controls. */ }
      video.srcObject = current;
      await video.play();
      if (id !== attempt) return;
      say('Centra el código entero en el marco. Si se ve pequeño, acerca el libro.');
      const began = performance.now();
      let last = '', lastAt = 0, otherCode = false, pass = 0, confirmPass = null;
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
            const w = video.videoWidth, h = video.videoHeight;
            const strategy = confirmPass || livePasses[pass++ % livePasses.length];
            confirmPass = null;
            const value = decode(video, w, h, strategy);
            if (acceptedISBN(value)) {
              if (last === value && now - lastAt < 2200) return found(value);
              last = value; lastAt = now;
              confirmPass = strategy;
            } else if (value && !otherCode) {
              otherCode = true;
              say('Ese código no es un ISBN. Busca en la contraportada un código que empiece por 978 o 979.');
            } else if (!otherCode && now - began > 8000) {
              say('Aún no se lee. Acerca el libro hasta llenar el marco sin cortar las barras y evita reflejos.');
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
    cancelBarcodeSearch();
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
      let otherCode = false;
      for (const strategy of photoPasses()) {
        await pause();
        if (id !== attempt) return;
        const code = decode(image, w, h, strategy);
        if (acceptedISBN(code)) return found(code);
        if (code) otherCode = true;
      }
      stop();
      say(otherCode ? 'El código leído no es un ISBN. Busca otro en la contraportada.' : 'No se ha leído ningún ISBN. Elige una foto nítida en la que se vea el código entero, o escríbelo.', true);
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
