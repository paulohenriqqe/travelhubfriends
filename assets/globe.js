/* The Earth seen from space, for the videos: a sphere painted with the satellite pictures of NASA (Blue Marble, public domain,
   served for free by NASA GIBS). A shader finds which point of the sphere each pixel sees; the pieces of map near the route come
   in finer detail. "project" says where a place falls on the picture, so the lines and names are drawn over it. */
const Globe = (() => {
  const RAD = Math.PI / 180, TILE = 256, FOC = 2700, PIECES = 4;
  const address = (z, x, y) => `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/${z}/${y}/${x}.jpeg`;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], unit = a => { const size = Math.hypot(...a); return a.map(value => value / size); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const point = ({ lat, lng }) => [Math.cos(lat * RAD) * Math.cos(lng * RAD), Math.cos(lat * RAD) * Math.sin(lng * RAD), Math.sin(lat * RAD)];
  const place = p => ({ lat: Math.asin(Math.max(-1, Math.min(1, p[2] / Math.hypot(...p)))) / RAD, lng: Math.atan2(p[1], p[0]) / RAD });
  /* Along the shortest line over the sphere. */
  function between(a, b, t) { const p = point(a), q = point(b), angle = Math.acos(Math.max(-1, Math.min(1, dot(p, q)))); if (angle < 1e-6) return p; const s = Math.sin(angle); return add(p.map(value => value * Math.sin((1 - t) * angle) / s), q, Math.sin(t * angle) / s); }
  const toMap = ({ lat, lng }) => { const s = Math.sin(Math.max(-85, Math.min(85, lat)) * RAD); return [(lng + 180) / 360, .5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)]; };
  /* ---- The camera: over a place, at a height (1 is the radius of the Earth), a little tilted when it is near ---- */
  function lens({ lat, lng, high }, width, height) {
    const target = point({ lat, lng }), east = [-Math.sin(lng * RAD), Math.cos(lng * RAD), 0], north = cross(target, east), tilt = .46 * Math.max(0, 1 - high / 2.2);
    const from = add(add(target, target, high * Math.cos(tilt)), north, -high * Math.sin(tilt)), ahead = unit(add(target, from, -1)), up = cross(east, ahead);
    const cx = width / 2, cy = height * .47;
    return {
      from, ahead, east, up, cx, cy,
      project(p) { const v = add(p, from, -1), z = dot(v, ahead), near = Math.min(1, -dot(from, v) / dot(v, v)), pass = add(from, v, near); return { x: cx + FOC * dot(v, east) / z, y: cy - FOC * dot(v, up) / z, seen: z > 0 && (near >= 1 || dot(pass, pass) >= 1), size: high / z }; },
      ground(x, y) { const ray = unit(add(add(ahead.map(value => value * FOC), east, x - cx), up, cy - y)), b = dot(from, ray), q = dot(from, from) - b * b; return q < 1 && b < 0 ? place(add(from, ray, -b - Math.sqrt(1 - q))) : null; }
    };
  }
  /* The height from which all the points fit in the middle of the picture. */
  function frame(points, width, height, least = .075) {
    const middle = place(points.reduce((sum, p) => add(sum, p), [0, 0, 0])), view = { ...middle, high: least };
    for (let turn = 0; turn < 26; turn++) {
      const eye = lens(view, width, height), seen = points.map(eye.project), xs = seen.map(p => p.x), ys = seen.map(p => p.y);
      const need = seen.some(p => !p.seen) ? 1.35 : Math.max((Math.max(...xs) - Math.min(...xs)) / (width * .6), (Math.max(...ys) - Math.min(...ys)) / (height * .36));
      view.high = Math.max(least, Math.min(5.2, view.high * Math.max(.6, Math.min(1.6, need || 1))));
      if (view.high > least) { const shift = eye.ground((Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2); if (shift && turn < 20) { view.lat += (shift.lat - view.lat) * .6; view.lng += (((shift.lng - view.lng + 540) % 360) - 180) * .6; } }
    }
    return view;
  }
  /* ---- The pieces of the satellite map ---- */
  const tiles = new Map(); let running = 0; const queue = [];
  function next() { while (running < 24 && queue.length) { running += 1; queue.shift()(); } }
  function tile(z, x, y) {
    const n = 2 ** z, id = `${z}/${((x % n) + n) % n}/${y}`;
    if (y < 0 || y >= n) return Promise.resolve(null);
    if (!tiles.has(id)) tiles.set(id, new Promise(resolve => {
      const fetchIt = (again = 1) => { const image = new Image(); image.crossOrigin = 'anonymous'; image.onload = () => { running -= 1; next(); resolve(image); }; image.onerror = () => { if (again) { setTimeout(() => fetchIt(again - 1), 500); return; } running -= 1; next(); tiles.delete(id); resolve(null); }; image.src = address(z, ((x % n) + n) % n, y); };
      queue.push(fetchIt); next();
    }));
    return tiles.get(id);
  }
  /* Which tiles a view needs: { z, x0, y0, x1, y1 }. */
  function pieceOf(view, width, height) {
    const eye = lens(view, width, height), scale = FOC / view.high, z = Math.max(3, Math.min(8, Math.round(.2 + Math.log2(scale * .62 * 2 * Math.PI * Math.cos(view.lat * RAD) / TILE))));
    if (z <= 3) return null;
    const [cu, cv] = toMap(view), n = 2 ** z, us = [], vs = [];
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 6; j++) { const seen = eye.ground(width * (-.08 + i * .29), height * (-.05 + j * .183)); if (!seen) continue; const [u, v] = toMap(seen); us.push(cu + ((u - cu + 1.5) % 1) - .5); vs.push(v); }
    const x0 = Math.max(Math.floor(Math.min(...us) * n), Math.floor(cu * n) - 4), x1 = Math.min(Math.ceil(Math.max(...us) * n), x0 + 8), y0 = Math.max(0, Math.floor(Math.min(...vs) * n), Math.floor(cv * n) - 6), y1 = Math.min(n, Math.ceil(Math.max(...vs) * n), y0 + 10);
    return { z, x0, y0, x1, y1 };
  }
  const holds = (a, b) => a.z === b.z && a.x0 <= b.x0 && a.y0 <= b.y0 && a.x1 >= b.x1 && a.y1 >= b.y1;
  const listOf = piece => { const list = []; for (let y = piece.y0; y < piece.y1; y++) for (let x = piece.x0; x < piece.x1; x++) list.push([piece.z, x, y]); return list; };
  const WORLD = { z: 3, x0: 0, y0: 0, x1: 8, y1: 8 };
  /* ---- Drawing ---- */
  const VERTEX = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';
  const FRAGMENT = `precision highp float;
    uniform vec3 C, F, E, U; uniform vec2 mid; uniform float foc; uniform sampler2D world; ${Array.from({ length: PIECES }, (_, i) => `uniform sampler2D t${i}; uniform vec4 b${i}; uniform float on${i};`).join(' ')}
    const float PI = 3.14159265;
    float hash(vec3 v) { return fract(sin(dot(v, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
    vec3 over(vec3 low, sampler2D map, vec4 box, float on, vec2 uv) { uv.x += floor(box.x - uv.x + 1.); vec2 at = (uv - box.xy) / (box.zw - box.xy); vec2 rim = min(at, 1. - at); float w = smoothstep(0., .07, min(rim.x, rim.y)) * on; if (w <= 0.) return low; vec4 high = texture2D(map, at); return mix(low, high.rgb, w * high.a); }
    void main() {
      vec2 px = gl_FragCoord.xy - mid; vec3 ray = normalize(F * foc + E * px.x + U * px.y); float b = dot(C, ray), q = dot(C, C) - b * b;
      vec3 sky = vec3(.012, .024, .05); vec3 cell = floor(ray * 260.); float star = step(.9988, hash(cell)); sky += star * .5 * hash(cell + 3.);
      float away = sqrt(max(q, 0.)) - 1.; vec3 glow = vec3(.22, .5, .95);
      if (q >= 1. || b >= 0.) { sky += glow * (exp(-away * 26.) * .85 + exp(-away * 7.) * .16); gl_FragColor = vec4(sky, 1.); return; }
      vec3 P = C + ray * (-b - sqrt(1. - q)); vec2 uv = vec2(atan(P.y, P.x) / (2. * PI) + .5, .5 - log((1. + P.z) / (1. - P.z)) / (4. * PI));
      vec3 c = texture2D(world, vec2(uv.x, clamp(uv.y, .002, .998))).rgb;
      ${Array.from({ length: PIECES }, (_, i) => `c = over(c, t${i}, b${i}, on${i}, uv);`).join(' ')}
      float grey = dot(c, vec3(.3, .59, .11)); c = mix(vec3(grey), c, 1.28); c = pow(max(c, 0.), vec3(1.12)) * 1.04;
      float edge = 1. - max(dot(P, -ray), 0.); c = mix(c, glow * .95, pow(edge, 3.2) * .85); c *= 1. - .18 * pow(edge, 1.4);
      gl_FragColor = vec4(c, 1.);
    }`;
  function create(width, height, borders) {
    const canvas = Object.assign(document.createElement('canvas'), { width, height }), gl = canvas.getContext('webgl', { antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!gl) return null;
    const shader = (kind, text) => { const one = gl.createShader(kind); gl.shaderSource(one, text); gl.compileShader(one); if (!gl.getShaderParameter(one, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(one)); return one; };
    const program = gl.createProgram(); gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX)); gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT)); gl.linkProgram(program); gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(program, 0, 'p'); const slotOf = gl.getAttribLocation(program, 'p'); gl.enableVertexAttribArray(slotOf); gl.vertexAttribPointer(slotOf, 2, gl.FLOAT, false, 0, 0);
    const at = {}, uniform = name => at[name] ??= gl.getUniformLocation(program, name);
    const texture = unitOf => { const one = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unitOf); gl.bindTexture(gl.TEXTURE_2D, one); [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]].forEach(([key, value]) => gl.texParameteri(gl.TEXTURE_2D, key, value)); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); return one; };
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    for (let i = 0; i <= PIECES; i++) texture(i);
    gl.uniform1i(uniform('world'), 0);
    gl.uniform1f(uniform('foc'), FOC); gl.uniform2f(uniform('mid'), width / 2, height * .53);
    const ready = new Map(), slots = Array(PIECES).fill(null);
    /* One picture with the tiles of a piece and the borders over them. */
    function join(piece) {
      const board = Object.assign(document.createElement('canvas'), { width: (piece.x1 - piece.x0) * TILE, height: (piece.y1 - piece.y0) * TILE }), pen = board.getContext('2d');
      listOf(piece).forEach(([z, x, y], i) => { const image = piece.images[i]; if (image) pen.drawImage(image, (x - piece.x0) * TILE, (y - piece.y0) * TILE); });
      borders(pen, piece, TILE);
      return board;
    }
    const name = piece => `${piece.z}/${piece.x0}/${piece.y0}/${piece.x1}/${piece.y1}`;
    function send(unitOf, board) { gl.activeTexture(gl.TEXTURE0 + unitOf); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, board); }
    return {
      canvas,
      /* Brings the tiles of these pieces; "tell" says how much is ready, from 0 to 1. */
      async load(pieces, tell = () => {}) {
        const all = [WORLD, ...pieces], total = new Set(all.flatMap(piece => listOf(piece).map(String))).size, seen = new Set(); let missing = 0;
        await Promise.all(all.map(async piece => { piece.images = await Promise.all(listOf(piece).map(async one => { const image = await tile(...one), id = String(one); if (!seen.has(id)) { seen.add(id); if (!image) missing += 1; tell(seen.size / total); } return image; })); }));
        // The pictures are put together before the recording, as many as the memory of a common device takes; the others on the way.
        let room = matchMedia('(max-width: 768px)').matches ? 36e6 : 75e6;
        for (const piece of pieces) { const size = (piece.x1 - piece.x0) * (piece.y1 - piece.y0) * TILE * TILE; if (piece.board || size > room) continue; room -= size; piece.board = join(piece); await new Promise(resolve => setTimeout(resolve)); }
        if (!ready.has('world')) { send(0, join(WORLD)); ready.set('world', true); }
        return missing < total * .2;
      },
      /* "near" are the pieces of this moment of the video, from the farthest view to the nearest. */
      draw(view, near) {
        const eye = lens(view, width, height), wanted = near.filter((piece, i) => piece?.images && near.indexOf(piece) === i).slice(-PIECES);
        slots.forEach((slot, i) => { if (slot && !wanted.includes(slot)) slots[i] = null; });
        wanted.forEach(piece => { if (slots.includes(piece)) return; const free = slots.indexOf(null); slots[free] = piece; send(free + 1, piece.board || join(piece)); });
        gl.uniform3fv(uniform('C'), eye.from); gl.uniform3fv(uniform('F'), eye.ahead); gl.uniform3fv(uniform('E'), eye.east); gl.uniform3fv(uniform('U'), eye.up);
        // The finer ones go over the coarser ones.
        [...slots.keys()].sort((a, b) => (slots[a]?.z || 0) - (slots[b]?.z || 0)).forEach((slot, i) => { const piece = slots[slot]; gl.uniform1i(uniform(`t${i}`), slot + 1); gl.uniform1f(uniform(`on${i}`), piece ? 1 : 0); if (piece) { const n = 2 ** piece.z; gl.uniform4f(uniform(`b${i}`), piece.x0 / n, piece.y0 / n, piece.x1 / n, piece.y1 / n); } });
        gl.viewport(0, 0, width, height); gl.drawArrays(gl.TRIANGLES, 0, 3);
        return eye;
      },
      close() { gl.getExtension('WEBGL_lose_context')?.loseContext(); }
    };
  }
  return { create, lens, frame, point, place, between, pieceOf, holds, toMap };
})();
if (typeof module !== 'undefined') module.exports = { Globe };
