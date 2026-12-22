(() => {
  'use strict';
  const dialog = document.getElementById('tour360');
  if (!dialog || typeof dialog.showModal !== 'function') return;
  const get = selector => dialog.querySelector(selector);
  const surface = get('.pano-surface');
  const strip = get('.pano-strip');
  const pins = get('.pano-pins');
  const wait = get('.pano-wait');
  const failure = get('.pano-error');
  const hint = get('.pano-hint');
  const buttons = Array.from(strip.children);
  const full = get('[data-do="full"]');
  const rad = Math.PI / 180;
  const limit = (x, min, max) => Math.min(max, Math.max(min, x));
  const wrap = degrees => ((degrees % 360 + 540) % 360) - 180;
  const address = '#visite-360';
  let renderer, active, source, frame, opener, notice, returnHash;
  let yaw = 0, pitch = 0, zoom = 1, revision = 0;
  let canvas = get('canvas');
  const pointers = new Map();

  // Project a flat screen onto the inside of a sphere. Positive pitch looks up.
  function gpu(canvas) {
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false });
    if (!gl) return null;
    const program = gl.createProgram();
    function attach(type, code) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error('shader');
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    attach(gl.VERTEX_SHADER, `
      attribute vec2 position;
      varying vec2 uv;
      void main() {
        uv = position;
        gl_Position = vec4(position, 0.0, 1.0);
      }`);
    attach(gl.FRAGMENT_SHADER, `
      precision highp float;
      varying vec2 uv;
      uniform sampler2D photo;
      uniform vec2 angle;
      uniform vec2 scale;
      void main() {
        vec2 p = uv * scale;
        float c = cos(angle.y), s = sin(angle.y);
        float z = c - p.y*s, y = s + p.y*c;
        float longitude = atan(p.x,z) + angle.x;
        float latitude = atan(y,length(vec2(p.x,z)));
        gl_FragColor = texture2D(photo,vec2(fract(0.5+longitude/6.28318530718),0.5-latitude/3.14159265359));
      }`);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('panorama');
    gl.useProgram(program);
    const pos = gl.getAttribLocation(program, 'position');
    const angle = gl.getUniformLocation(program, 'angle');
    const scale = gl.getUniformLocation(program, 'scale');
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
    let texture;
    return {
      maxWidth: gl.getParameter(gl.MAX_TEXTURE_SIZE),
      load(image) {
        this.release();
        texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) throw Error('texture');
      },
      draw(w, h, focal) {
        const ratio = Math.min(window.devicePixelRatio || 1, 2, 2560/Math.max(w,h));
        const width = Math.round(w*ratio), height = Math.round(h*ratio);
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        gl.viewport(0,0,width,height);
        gl.uniform2f(angle,yaw*rad,pitch*rad);
        gl.uniform2f(scale,w/(2*focal),h/(2*focal));
        gl.drawArrays(gl.TRIANGLES,0,3);
      },
      release() {
        if (texture) gl.deleteTexture(texture);
        texture = null;
      },
    };
  }

  // Same spherical projection on browsers without WebGL, at a lower resolution.
  function software(canvas) {
    const ctx = canvas.getContext('2d', { alpha: false });
    let pixels, output;
    const width = 3072, height = width/2;
    return {
      maxWidth: width,
      load(img) {
        const temp = document.createElement('canvas');
        temp.width = width;
        temp.height = height;
        const buffer = temp.getContext('2d', { willReadFrequently: true });
        buffer.drawImage(img, 0, 0, width, height);
        pixels = new Uint32Array(buffer.getImageData(0,0,width,height).data.buffer);
        temp.width = 0;
      },
      draw(w,h,focal) {
        const ratio = Math.min(1,1050/Math.max(w,h));
        const W = Math.round(w*ratio), H = Math.round(h*ratio);
        if (!output || canvas.width !== W || canvas.height !== H) {
          canvas.width = W;
          canvas.height = H;
          output = ctx.createImageData(W,H);
        }
        const data = new Uint32Array(output.data.buffer);
        const c = Math.cos(pitch*rad), s = Math.sin(pitch*rad), f = focal*ratio;
        const start = 1.5+yaw/360;
        for (let j=0; j<H; j++) {
          const y = (H/2-j-.5)/f, z = c-y*s, up = s+y*c;
          for (let i=0; i<W; i++) {
            const x = (i+.5-W/2)/f;
            const u = Math.floor((start+Math.atan2(x,z)/(2*Math.PI))*width)%width;
            const v = Math.min(height-1,Math.floor((.5-Math.atan2(up,Math.sqrt(x*x+z*z))/Math.PI)*height));
            data[j*W+i] = pixels[v*width+u];
          }
        }
        ctx.putImageData(output,0,0);
      },
      release() { pixels = output = null; },
    };
  }

  function useSoftware() {
    renderer?.release();
    const next = canvas.cloneNode(false);
    canvas.replaceWith(next);
    canvas = next;
    renderer = software(canvas);
  }

  // Local ZIP previews cannot read pixels across file: URLs. Draw the image
  // directly in small projected strips, without trying to read canvas data.
  function localPreview(canvas) {
    const ctx = canvas.getContext('2d', {alpha: false});
    let image;
    return {
      maxWidth: 4096,
      load(img) { image = img; },
      draw(w, h, focal) {
        const ratio = Math.min(1,1080/Math.max(w,h));
        const W = Math.round(w*ratio), H = Math.round(h*ratio);
        if (canvas.width !== W || canvas.height !== H) {
          canvas.width = W;
          canvas.height = H;
        }
        const f = focal*ratio, c = Math.cos(pitch*rad), s = Math.sin(pitch*rad);
        const iw = image.naturalWidth, ih = image.naturalHeight;
        const t = iw/(2*Math.PI);
        const step = Math.abs(pitch) > 30 ? 3 : 7;
        for (let j=0; j<H; j+=step) {
          const y = (H/2-j-step/2)/f, z = c-y*s, up = s+y*c;
          for (let i=0; i<W; i+=3) {
            const x = (i+1.5-W/2)/f;
            const r = Math.sqrt(x*x+z*z);
            const u = (iw*(1.5+yaw/360)+t*Math.atan2(x,z))%iw;
            const v = ih/2-t*Math.atan2(up,r);
            const dx = limit(3*t/(r*f),1,iw/4), dy = step*t/(f*(1+y*y));
            ctx.drawImage(image,limit(u-dx/2,0,iw-dx),limit(v-dy/2,0,ih-dy),dx,dy,i,j,3,step);
          }
        }
      },
      release() { image = null; },
    };
  }
  function setup() {
    if (location.protocol === 'file:') {
      renderer = localPreview(canvas);
      return;
    }
    try {
      renderer = gpu(canvas);
    } catch { renderer = null; }
    if (!renderer) useSoftware();
    else canvas.addEventListener('webglcontextlost', () => {
      useSoftware();
      if (dialog.open) switchView(active);
    }, { once: true });
  }
  function focalLength(w,h) {
    // Limit peripheral stretching on both portrait phones and wide displays.
    return Math.min(w*.94,Math.max(w/2.75, h/2.18, Math.sqrt(w*h)/2.07)) * zoom;
  }
  function draw() {
    frame = null;
    if (!dialog.open || !source) return;
    const w = surface.clientWidth, h = surface.clientHeight;
    if (!w || !h) return;
    const f = focalLength(w,h);
    renderer.draw(w,h,f);
    const c = Math.cos(pitch*rad), s = Math.sin(pitch*rad);
    for (const pin of pins.children) {
      const a = (Number(pin.dataset.yaw)-yaw)*rad;
      const b = Number(pin.dataset.pitch)*rad;
      const forward = Math.cos(b)*Math.cos(a);
      const depth = c*forward+s*Math.sin(b);
      const x = w/2 + f*Math.cos(b)*Math.sin(a)/depth;
      const y = h/2 - f*(c*Math.sin(b)-s*forward)/depth;
      const bottomTools = matchMedia('(max-width:660px) and (min-height:501px), (max-width:520px)').matches;
      const edgeY = bottomTools && h > 330 ? 120 : 64;
      pin.hidden = depth <= 0 || x < 27 || x > w-27 || y < (h<380?60:90) || y > h-edgeY;
      if (!pin.hidden) {
        pin.style.left = x+'px';
        pin.style.top = y+'px';
        const label = pin.querySelector('span');
        const margin = label.offsetWidth/2+6;
        label.style.left = (50+(limit(x,margin,w-margin)-x)*100/40)+'%';
      }
    }
  }
  function paint() {
    if (!frame && dialog.open) frame = requestAnimationFrame(draw);
  }
  function reset() {
    const view = buttons[active].dataset;
    yaw = Number(view.yaw);
    pitch = Number(view.pitch);
    zoom = 1;
    paint();
  }
  function makePins(view) {
    pins.replaceChildren();
    for (const [id,yaw,pitch] of JSON.parse(view.dataset.exits)) {
      const target = buttons.find(btn => btn.dataset.view === id);
      const pin = get('template').content.querySelector('button').cloneNode(true);
      pin.querySelector('span').textContent = target.textContent.trim();
      Object.assign(pin.dataset, { yaw, pitch, to: id });
      pin.onclick = () => {
        surface.focus({ preventScroll: true });
        switchView(buttons.indexOf(target));
      };
      pins.append(pin);
    }
  }
  async function switchView(index) {
    const ticket = ++revision;
    active = (index+buttons.length)%buttons.length;
    const view = buttons[active];
    for (const b of buttons) b.removeAttribute('aria-current');
    view.setAttribute('aria-current','true');
    strip.scrollLeft += view.getBoundingClientRect().left - strip.getBoundingClientRect().left + (view.offsetWidth-strip.clientWidth)/2;
    get('#pano-name').textContent = view.textContent.trim();
    get('#pano-count').textContent = (active+1)+' / '+buttons.length;
    failure.hidden = true;
    wait.hidden = false;
    pins.replaceChildren();
    source = null;
    surface.setAttribute('aria-busy','true');
    if (!renderer) setup();
    const small = view.dataset.mobile;
    const useSmall = renderer.maxWidth < 6144 || matchMedia('(max-width: 900px), (pointer: coarse)').matches || navigator.connection?.saveData;
    const paths = useSmall ? [small] : [view.dataset.large, small];
    failure.querySelector('a').href = small;
    for (const src of paths) {
      const img = new Image();
      img.src = src;
      try {
        await img.decode();
        if (ticket !== revision) return;
        try { renderer.load(img); }
        catch {
          if (src !== small) continue;
          useSoftware();
          renderer.load(img);
        }
        source = src;
        reset();
        makePins(view);
        break;
      } catch {
        if (ticket !== revision) return;
      }
    }
    wait.hidden = true;
    surface.setAttribute('aria-busy','false');
    failure.hidden = !!source;
    surface.hidden = !source;
    if (!source) hint.hidden = true;
    else if (!hint.hidden) {
      clearTimeout(notice);
      notice = setTimeout(() => { hint.hidden = true; }, 5500);
    }
  }

  function changeZoom(factor) {
    zoom = limit(zoom*factor,.9,2.7);
    paint();
  }
  function pan(dx,dy) {
    const f = focalLength(surface.clientWidth,surface.clientHeight);
    yaw = wrap(yaw - Math.atan2(dx,f)/rad);
    pitch = limit(pitch + Math.atan2(dy,f)/rad,-82,82);
    paint();
  }
  const span = () => {
    const [a,b] = pointers.values();
    return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  };
  surface.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !source) return;
    hint.hidden = true;
    surface.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId,event);
  });
  surface.addEventListener('pointermove', event => {
    const old = pointers.get(event.pointerId);
    if (!old || !source) return;
    const distance = pointers.size === 2 ? span() : 0;
    pointers.set(event.pointerId,event);
    if (distance > 2) changeZoom(span()/distance);
    else if (pointers.size === 1) pan(event.clientX-old.clientX,event.clientY-old.clientY);
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) {
    surface.addEventListener(type, event => pointers.delete(event.pointerId));
  }
  surface.addEventListener('wheel', event => {
    event.preventDefault();
    hint.hidden = true;
    changeZoom(Math.exp(-limit(event.deltaY,-150,150)/650));
  }, { passive: false });

  const expand = full.firstElementChild;
  const shrink = get('template').content.lastElementChild;
  const viewer = get('.pano-frame');
  const fullscreen = () => document.fullscreenElement === viewer;
  function setFullIcon() {
    const text = fullscreen() ? dialog.dataset.exit : dialog.dataset.full;
    full.setAttribute('aria-label', text);
    full.title = text;
    full.replaceChildren(fullscreen() ? shrink : expand);
    paint();
  }
  async function toggleFull() {
    if (full.hidden) return;
    try {
      if (fullscreen()) await document.exitFullscreen();
      else await viewer.requestFullscreen();
    } catch { full.hidden = !fullscreen(); }
  }
  full.hidden = !document.fullscreenEnabled || !viewer.requestFullscreen;
  document.addEventListener('fullscreenchange', setFullIcon);
  surface.addEventListener('dblclick', toggleFull);
  const close = () => {
    if (fullscreen()) document.exitFullscreen().catch(() => {});
    dialog.close();
  };
  const actions = {
    plus: () => changeZoom(1.2), minus: () => changeZoom(1/1.2),
    next: () => switchView(active+1), prev: () => switchView(active-1),
    full: toggleFull, close, reset, retry: () => switchView(active),
  };
  dialog.addEventListener('click', event => {
    const action = event.target.closest('[data-do]')?.dataset.do;
    const view = event.target.closest('[data-view]');
    if (action || view) hint.hidden = true;
    if (action) actions[action]();
    if (view) switchView(buttons.indexOf(view));
    if (event.target === dialog) {
      const area = dialog.getBoundingClientRect();
      if (event.clientX<area.left || event.clientX>area.right || event.clientY<area.top || event.clientY>area.bottom) close();
    }
  });
  dialog.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const inNav = event.target.closest('.pano-rail');
    const keys = {
      ArrowLeft: inNav ? actions.prev : () => pan(62,0),
      ArrowRight: inNav ? actions.next : () => pan(-62,0),
      ArrowDown: () => pan(0,-52), ArrowUp: () => pan(0,52),
      '+': actions.plus, '=': actions.plus, '-': actions.minus, '0': reset,
      PageDown: actions.next, PageUp: actions.prev, Home: reset,
    };
    if (!Object.hasOwn(keys,event.key)) return;
    event.preventDefault();
    hint.hidden = true;
    keys[event.key]();
    if (inNav && event.target.hasAttribute('data-view')) buttons[active].focus({preventScroll:true});
  });
  new ResizeObserver(paint).observe(surface);

  function open(trigger) {
    if (dialog.open) return;
    opener = trigger || document.getElementById('visite-360');
    returnHash = location.hash === address ? '#appartement' : location.hash;
    if (location.hash !== address && location.protocol !== 'file:') {
      history.pushState({ tour360: true },'',address);
    }
    hint.hidden = false;
    surface.hidden = false;
    for (const img of strip.querySelectorAll('img:not([src])')) img.src = img.dataset.thumb;
    dialog.showModal();
    surface.focus({ preventScroll: true });
    switchView(0);
  }
  dialog.addEventListener('close', () => {
    ++revision;
    clearTimeout(notice);
    pointers.clear();
    renderer?.release();
    source = null;
    pins.replaceChildren();
    if (location.hash === address && location.protocol !== 'file:') {
      if (history.state?.tour360) history.back();
      else {
        history.replaceState(null,'',returnHash);
        window.dispatchEvent(new Event('hashchange'));
      }
    }
    opener?.focus({ preventScroll: true });
  });
  function sync() {
    if (location.hash === address) open();
    else if (dialog.open) close();
  }
  for (const link of document.querySelectorAll('a[href$="#visite-360"]')) {
    if (link.pathname !== location.pathname && !location.pathname.endsWith('/index.html')) continue;
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
      event.preventDefault();
      open(link);
    });
  }
  window.addEventListener('hashchange',sync);
  sync();
})();
