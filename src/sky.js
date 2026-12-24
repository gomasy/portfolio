// Sky background for <html data-time>. Without WebGL, the gradient in style.scss shows instead.

// light: position of the sun or the moon, from (0, 0) bottom left to (1, 1) top right
const SCENES = {
    dawn: {
        skyTop: [0.60, 0.70, 0.81],
        skyMiddle: [0.83, 0.80, 0.84],
        skyBottom: [0.95, 0.83, 0.76],
        cloudShade: [0.69, 0.68, 0.79],
        cloudLit: [1.00, 0.90, 0.83],
        glow: [0.22, 0.13, 0.04],
        light: [0.95, 0.25],
        cloudOpacity: [0.85],
        cloudCover: [0.06],
        starlight: [0],
    },
    day: {
        skyTop: [0.76, 0.84, 0.85],
        skyMiddle: [0.68, 0.79, 0.84],
        skyBottom: [0.58, 0.70, 0.78],
        cloudShade: [0.60, 0.69, 0.77],
        cloudLit: [0.99, 0.96, 0.89],
        glow: [0.42, 0.34, 0.16],
        light: [0.85, 1.05],
        cloudOpacity: [0.9],
        cloudCover: [0.1],
        starlight: [0],
    },
    dusk: {
        skyTop: [0.07, 0.10, 0.21],
        skyMiddle: [0.21, 0.18, 0.32],
        skyBottom: [0.43, 0.25, 0.29],
        cloudShade: [0.22, 0.18, 0.32],
        cloudLit: [0.66, 0.39, 0.36],
        glow: [0.24, 0.10, 0.03],
        light: [0.02, 0.2],
        cloudOpacity: [0.75],
        cloudCover: [0.04],
        starlight: [0.45],
    },
    night: {
        skyTop: [0.022, 0.050, 0.115],
        skyMiddle: [0.050, 0.120, 0.195],
        skyBottom: [0.115, 0.245, 0.310],
        cloudShade: [0.15, 0.27, 0.35],
        cloudLit: [0.42, 0.58, 0.63],
        glow: [0.10, 0.17, 0.19],
        light: [1.0, 1.05],
        cloudOpacity: [0.68],
        cloudCover: [0],
        starlight: [1],
    },
};
const SCENE_FADE = 4000; // same as the transition in style.scss
const FRAME_INTERVAL = 1000 / 30;
const MAX_PIXEL_RATIO = 1.5;

const VERTEX_SHADER = `
attribute vec2 position;
void main() {
    gl_Position = vec4(position, 0.0, 1.0);
}`;

const FRAGMENT_SHADER = `
precision highp float;

uniform vec2 resolution; // CSS pixels
uniform float pixelRatio;
uniform float time; // seconds
uniform vec2 pointer; // -1 to 1, eased

uniform vec3 skyTop;
uniform vec3 skyMiddle;
uniform vec3 skyBottom;
uniform vec3 cloudShade;
uniform vec3 cloudLit;
uniform vec3 glow;
uniform vec2 light;
uniform float cloudOpacity;
uniform float cloudCover;
uniform float starlight;

float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
        u.y
    );
}

float fbm(vec2 p) {
    float sum = 0.0;
    float amplitude = 0.5;
    for (int i = 0; i < 5; i++) {
        sum += amplitude * noise(p);
        p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.0;
        amplitude *= 0.5;
    }
    return sum;
}

// one star per cell at most, away from the edges so that it is never cut off
float stars(vec2 p, float cell, float density, float size) {
    vec2 id = floor(p / cell);
    float seed = hash(id + cell);
    if (seed > density) {
        return 0.0;
    }
    vec2 center = 0.1 + 0.8 * vec2(hash(id + 3.7), hash(id + 9.2));
    float magnitude = hash(id + 21.4);
    float radius = size * (0.6 + 0.6 * magnitude);
    float d = distance(p, (id + center) * cell);
    float twinkle = 0.8 + 0.2 * sin(time * (0.5 + magnitude) + seed * 400.0);
    return (1.0 - smoothstep(radius - 0.5, radius + 0.7, d)) * (0.3 + 0.7 * magnitude * magnitude) * twinkle;
}

float meteor(vec2 p) {
    const float PERIOD = 9.0;
    float id = floor(time / PERIOD);
    float age = mod(time, PERIOD) - 1.5 - 5.0 * hash(vec2(id, 1.0));
    if (age < 0.0 || age > 1.3) {
        return 0.0;
    }
    float side = hash(vec2(id, 2.0)) < 0.5 ? -1.0 : 1.0;
    vec2 direction = normalize(vec2(-side, -0.35 - 0.3 * hash(vec2(id, 3.0))));
    vec2 start = resolution * vec2(0.5 + side * (0.1 + 0.4 * hash(vec2(id, 4.0))), 0.8 + 0.2 * hash(vec2(id, 5.0)));
    vec2 toHead = start + direction * 520.0 * age - p;
    float behind = dot(toHead, direction);
    float across = length(toHead - direction * behind);
    float tail = behind > 0.0 ? exp(-behind / 70.0) : 0.0;
    float width = 0.5 + 0.9 * tail;
    float head = exp(-dot(toHead, toHead) / 14.0);
    return (tail * (1.0 - smoothstep(width - 0.5, width + 0.8, across)) + head)
        * smoothstep(0.0, 0.2, age) * (1.0 - smoothstep(0.7, 1.3, age));
}

float clouds(vec2 q, float warp) {
    return smoothstep(0.42, 0.88, fbm(q + warp * 0.9) + cloudCover);
}

// adds the Milky Way to color and returns the brightness of the stars
float nightSky(vec2 p, float height, inout vec3 color) {
    // sways rather than rotates, to keep the Milky Way in view
    float angle = 0.12 * sin(time * 0.02);
    vec2 pivot = resolution * vec2(0.5, -0.3);
    vec2 sky = mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * (p - pivot) + pivot - pointer * 6.0;

    vec2 along = normalize(vec2(1.0, 0.62));
    vec2 centered = sky - resolution * vec2(0.5, 0.66);
    vec2 band = vec2(dot(centered, along), dot(centered, vec2(-along.y, along.x)));
    float haze = fbm(band / vec2(260.0, 150.0) + 7.0);
    float offset = (band.y + (haze - 0.5) * 170.0) / 125.0;
    float galaxy = exp(-offset * offset) * (0.35 + 1.1 * haze);
    float dust = 0.0;
    if (offset * offset < 1.5) { // invisible beyond
        dust = smoothstep(0.45, 0.72, fbm(band / vec2(170.0, 60.0) + 31.0)) * exp(-offset * offset * 2.5);
    }
    galaxy *= (1.0 - 0.75 * dust) * smoothstep(0.05, 0.6, height);
    // squared: the Milky Way only comes out when it is really dark
    color += mix(vec3(0.10, 0.23, 0.28), vec3(0.32, 0.31, 0.29), galaxy * 0.7) * galaxy * starlight * starlight;

    float star = stars(sky, 34.0, 0.22 + 0.25 * galaxy, 0.5)
        + stars(sky + 50.0, 17.0, 0.5 * galaxy, 0.4) * 0.7
        + stars(sky + 90.0, 110.0, 0.45, 1.15)
        + stars(sky + 130.0, 260.0, 0.5, 1.7);
    return (star * mix(0.3, 1.1, height) + meteor(p)) * starlight;
}

void main() {
    vec2 p = gl_FragCoord.xy / pixelRatio;
    float height = p.y / resolution.y;

    vec3 color = mix(skyBottom, skyMiddle, smoothstep(0.0, 0.55, height));
    color = mix(color, skyTop, smoothstep(0.45, 1.0, height));

    float star = starlight > 0.0 ? nightSky(p, height, color) : 0.0;

    color += glow * exp(-distance(p, light * resolution) / (0.45 * max(resolution.x, resolution.y)));

    vec2 q = (p - pointer * 18.0) / 620.0 * vec2(1.0, 2.1) - vec2(time * 0.022, 0.0);
    float warp = fbm(q + vec2(4.0, time * 0.012));
    float cloud = clouds(q, warp);
    float opacity = cloud * mix(1.0, 0.6, height);

    color += vec3(0.86, 0.95, 1.0) * star * (1.0 - 0.85 * opacity);
    if (cloud > 0.0) {
        // lit where the cloud gets thinner towards the light
        vec2 towardsLight = normalize(light - 0.5) * vec2(0.09, 0.14);
        float lit = clamp((cloud - clouds(q + towardsLight, warp)) * 1.8 + 0.35, 0.0, 1.0);
        color = mix(color, mix(cloudShade, cloudLit, lit), opacity * cloudOpacity);
    }

    // dither against banding
    color += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
    gl_FragColor = vec4(color, 1.0);
}`;

function createProgram(gl) {
    const program = gl.createProgram();
    for (const [type, source] of [
        [gl.VERTEX_SHADER, VERTEX_SHADER],
        [gl.FRAGMENT_SHADER, FRAGMENT_SHADER],
    ]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

export default function sky() {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false });
    const program = gl && createProgram(gl);
    if (!program) {
        return;
    }

    canvas.width = 0; // so that the first resize() always applies
    canvas.className = 'sky';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(canvas);

    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    // a single triangle covers the viewport
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'position');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const uniform = (name) => gl.getUniformLocation(program, name);
    const resolution = uniform('resolution');
    const pixelRatio = uniform('pixelRatio');
    const time = uniform('time');
    const pointer = uniform('pointer');
    const sceneUniforms = Object.keys(SCENES.night).map((name) => [name, uniform(name)]);
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    let frame = 0;
    let elapsed = 0;
    let last = 0;
    const target = { x: 0, y: 0 };
    const eased = { x: 0, y: 0 };

    const currentScene = () => SCENES[document.documentElement.dataset.time];
    let scene = currentScene(); // as displayed, in between two scenes while fading
    let fadeFrom = scene;
    let fade = 1;

    const updateScene = () => {
        const to = currentScene();
        const t = fade * fade * (3 - 2 * fade);
        scene = {};
        for (const [name, location] of sceneUniforms) {
            scene[name] = fadeFrom[name].map((value, i) => value + (to[name][i] - value) * t);
            gl[`uniform${scene[name].length}fv`](location, scene[name]);
        }
    };

    const draw = () => {
        gl.uniform1f(time, elapsed / 1000);
        gl.uniform2f(pointer, eased.x, eased.y);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const resize = () => {
        const ratio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
        const { clientWidth, clientHeight } = canvas;
        const width = Math.round(clientWidth * ratio);
        const height = Math.round(clientHeight * ratio);
        // mobile browsers fire resize whenever the URL bar collapses
        if (canvas.width === width && canvas.height === height) {
            return;
        }
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
        gl.uniform2f(resolution, clientWidth, clientHeight);
        gl.uniform1f(pixelRatio, ratio);
        draw();
    };

    const tick = (now) => {
        frame = requestAnimationFrame(tick);
        const delta = now - last;
        // the slack keeps 60 Hz displays at 30 fps
        if (delta < FRAME_INTERVAL - 4) {
            return;
        }
        last = now;
        const step = Math.min(delta, 100); // no jump after the tab was in the background
        elapsed += step;
        if (fade < 1) {
            fade = Math.min(fade + step / SCENE_FADE, 1);
            updateScene();
        }
        const ease = 1 - Math.exp(-step / 600);
        eased.x += (target.x - eased.x) * ease;
        eased.y += (target.y - eased.y) * ease;
        draw();
    };

    const updateMotion = () => {
        cancelAnimationFrame(frame);
        if (!reduceMotion.matches) {
            frame = requestAnimationFrame(tick);
        } else if (fade < 1) {
            fade = 1;
            updateScene();
            draw();
        }
    };

    const sceneObserver = new MutationObserver(() => {
        fadeFrom = scene;
        fade = 0;
        updateMotion();
    });
    sceneObserver.observe(document.documentElement, { attributeFilter: ['data-time'] });

    const listeners = new AbortController();
    const { signal } = listeners;
    window.addEventListener('resize', resize, { signal });
    window.addEventListener('pointermove', (event) => {
        if (event.pointerType === 'mouse') {
            target.x = (event.clientX / window.innerWidth) * 2 - 1;
            target.y = 1 - (event.clientY / window.innerHeight) * 2;
        }
    }, { signal });
    reduceMotion.addEventListener('change', updateMotion, { signal });
    canvas.addEventListener('webglcontextlost', () => {
        cancelAnimationFrame(frame);
        sceneObserver.disconnect();
        listeners.abort();
        canvas.remove();
    });

    updateScene();
    resize();
    updateMotion();
}
