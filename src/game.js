// Fish swim behind the card. Catching one, or the fish button, starts a round.

const ROUND = 30; // seconds
const COOLDOWN = 1.5; // seconds in which a late tap does not start another round
const STORAGE_KEY = 'fish-best';
// chance: relative; speed: px/s; size: half the body length in px
const KINDS = {
    small: { points: 1, chance: 55, speed: 95, size: 24, color: 'cloth' },
    quick: { points: 3, chance: 22, speed: 190, size: 20, color: 'accent' },
    gold: { points: 5, chance: 6, speed: 270, size: 18, color: 'gold' },
    puffer: { points: -3, chance: 17, speed: 70, size: 27, color: 'puffer' },
};

const random = (min, max) => min + Math.random() * (max - min);

const pickKind = () => {
    const kinds = Object.values(KINDS);
    let rest = random(0, kinds.reduce((sum, { chance }) => sum + chance, 0));
    return kinds.find(({ chance }) => (rest -= chance) < 0);
};

// localStorage throws when storage is blocked
const loadBest = () => {
    try { return Number(localStorage.getItem(STORAGE_KEY)) || 0; } catch { return 0; }
};
const saveBest = (best) => {
    try { localStorage.setItem(STORAGE_KEY, best); } catch {}
};

export default function game() {
    const root = document.documentElement;
    const card = document.querySelector('.page');
    const playButton = document.querySelector('.play');
    const panel = document.querySelector('.game-panel');
    const status = panel.querySelector('p');
    const againButton = panel.querySelector('.game-again');
    const closeButton = panel.querySelector('.game-close');
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    canvas.className = 'game';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(canvas);

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const colors = { gold: '#ffc940' };
    let width = 0;
    let height = 0;
    let top = 0; // of the area where fish appear
    let fish = [];
    let effects = [];
    let playing = false;
    let score = 0;
    let best = loadBest();
    let left = 0;
    let cooldown = 0;
    let clock = 0;
    let last = 0;
    let frame = 0;

    const spawn = (anywhere) => {
        const kind = playing ? pickKind() : KINDS.small;
        const direction = Math.random() < .5 ? 1 : -1;
        const margin = kind.size * 2;
        fish.push({
            kind,
            direction,
            x: anywhere ? random(0, width) : (direction > 0 ? -margin : width + margin),
            y: random(top + 40, Math.max(top + 40, height - 40)),
            speed: kind.speed * random(.8, 1.25) * (playing ? 1 : .45),
            phase: random(0, 7),
        });
    };

    const fishCount = () => {
        const [min, max] = playing ? [7, 16] : [3, 8];
        return Math.min(Math.max(Math.round(width * (height - top) / 90000), min), max);
    };

    const refill = (anywhere) => {
        while (fish.length < fishCount()) spawn(anywhere);
    };

    const fishY = (one) => one.y + Math.sin(clock * 1.6 + one.phase) * 12;

    const drawFish = (one) => {
        const { size, color } = one.kind;
        context.save();
        context.translate(one.x, fishY(one));
        context.scale(one.direction, 1); // drawn facing right
        context.lineWidth = 3;
        context.lineJoin = 'round';
        context.strokeStyle = colors.ink;
        context.fillStyle = colors[color];

        const wag = Math.sin(clock * one.speed / 12 + one.phase) * size * .18;
        context.beginPath();
        context.moveTo(-size * .75, 0);
        context.lineTo(-size * 1.45, -size * .5 + wag);
        context.quadraticCurveTo(-size * 1.2, wag, -size * 1.45, size * .5 + wag);
        context.closePath();
        context.fill();
        context.stroke();

        context.beginPath();
        if (one.kind === KINDS.puffer) {
            const spikes = 14;
            for (let i = 0; i < spikes * 2; i++) {
                const angle = i / spikes * Math.PI;
                const radius = size * (i % 2 ? 1.12 : .86);
                context.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
            }
            context.closePath();
        } else {
            context.ellipse(0, 0, size, size * .6, 0, 0, Math.PI * 2);
        }
        context.fill();
        context.stroke();

        context.beginPath();
        context.arc(size * .15, 0, size * .32, -.9, .9);
        context.stroke();
        context.fillStyle = colors.ink;
        context.beginPath();
        context.arc(size * .65, -size * .12, 2.5, 0, Math.PI * 2);
        context.fill();
        context.restore();
    };

    // a paw print with the points above
    const drawEffect = ({ x, y, age, points }) => {
        context.save();
        context.globalAlpha = 1 - age;
        context.translate(x, y);
        context.fillStyle = colors.ink;
        context.beginPath();
        context.ellipse(0, 7, 12, 9, 0, 0, Math.PI * 2);
        for (const [toeX, toeY] of [[-14, -4], [-5, -11], [5, -11], [14, -4]]) {
            context.moveTo(toeX + 4.5, toeY);
            context.arc(toeX, toeY, 4.5, 0, Math.PI * 2);
        }
        context.fill();
        if (points) {
            context.font = "26px 'Mochiy Pop One', sans-serif";
            context.textAlign = 'center';
            context.fillText(points > 0 ? `+${points}` : `−${-points}`, 0, -26 - age * 24);
        }
        context.restore();
    };

    const draw = () => {
        context.clearRect(0, 0, width, height);
        fish.forEach(drawFish);
        effects.forEach(drawEffect);
    };

    const setStatus = (text) => {
        if (status.textContent !== text) status.textContent = text;
    };

    const showScore = () => setStatus(`Score ${score}\nTime ${Math.ceil(left)}`);

    const updateColors = () => {
        const style = getComputedStyle(root);
        for (const name of ['ink', 'cloth', 'accent', 'puffer']) {
            colors[name] = style.getPropertyValue(`--${name}`).trim();
        }
        draw();
    };

    const resize = () => {
        const ratio = Math.min(window.devicePixelRatio, 2);
        width = canvas.clientWidth;
        height = canvas.clientHeight;
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        // below the folded card
        const { bottom } = card.getBoundingClientRect();
        top = !panel.hidden && bottom < height * .6 ? bottom : 0;
        // replace the fish out of reach
        fish = fish.filter(({ kind, x, y }) => x <= width + kind.size * 2 && y > top && y < height);
        refill(true);
        draw();
    };

    const tick = (now) => {
        const step = Math.min((now - last) / 1000, .1); // no jump after a pause
        last = now;
        clock += step;
        cooldown -= step;

        for (const one of fish) one.x += one.speed * one.direction * step;
        fish = fish.filter((one) => {
            const margin = one.kind.size * 2.5;
            return one.direction > 0 ? one.x < width + margin : one.x > -margin;
        });
        refill(false);
        for (const effect of effects) effect.age += step * 1.4;
        effects = effects.filter(({ age }) => age < 1);

        if (playing) {
            left -= step;
            if (left <= 0) finish();
            else showScore();
        }
        draw();
        run();
    };

    // with reduced motion, only during a round and its cooldown
    const run = () => {
        cancelAnimationFrame(frame);
        if (playing || cooldown > 0 || !reduceMotion.matches) frame = requestAnimationFrame(tick);
    };

    const populate = () => {
        fish = [];
        effects = [];
        resize();
    };

    const start = () => {
        playing = true;
        score = 0;
        left = ROUND;
        root.classList.add('game-open');
        window.scrollTo(0, 0);
        status.setAttribute('aria-live', 'off'); // the countdown would be read out every second
        againButton.hidden = true;
        closeButton.textContent = 'Quit';
        panel.hidden = false;
        panel.focus({ preventScroll: true }); // not "Quit", which a held Enter key would press
        showScore();
        populate();
        run();
    };

    // The card stays folded until the panel is closed, or the last taps could land on its links.
    const finish = () => {
        const record = score > best;
        if (record) {
            best = score;
            saveBest(best);
        }
        playing = false;
        cooldown = COOLDOWN;
        status.setAttribute('aria-live', 'polite');
        setStatus(`Score ${score}\n${record ? 'New best!' : `Best ${best}`}`);
        againButton.hidden = false;
        closeButton.textContent = 'Close';
    };

    const close = () => {
        if (panel.hidden) return;
        playing = false;
        root.classList.remove('game-open');
        if (panel.contains(document.activeElement)) playButton.focus({ preventScroll: true });
        panel.hidden = true;
        populate();
    };

    const fishAt = (x, y) => fish
        .map((one) => ({ one, distance: Math.hypot(one.x - x, fishY(one) - y) - one.kind.size }))
        .filter(({ distance }) => distance < 12)
        .sort((a, b) => a.distance - b.distance)[0]?.one;

    const hit = (x, y) => {
        const one = fishAt(x, y);
        const points = one?.kind.points ?? 0;
        fish = fish.filter((other) => other !== one);
        score = Math.max(score + points, 0);
        effects.push({ x, y, points, age: 0 });
    };

    canvas.addEventListener('pointerdown', ({ clientX, clientY }) => {
        if (playing) hit(clientX, clientY);
    });
    // not pointerdown, which also fires when a touch scrolls the page
    canvas.addEventListener('click', ({ clientX, clientY }) => {
        if (!playing && cooldown <= 0 && fishAt(clientX, clientY)) start();
    });
    playButton.addEventListener('click', start);
    againButton.addEventListener('click', start);
    // ignores the second click of a double click on "Play again"
    closeButton.addEventListener('click', ({ detail }) => {
        if (detail < 2) close();
    });
    window.addEventListener('keydown', ({ key }) => {
        if (key === 'Escape') close();
    });
    window.addEventListener('resize', resize);
    reduceMotion.addEventListener('change', run);
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', updateColors);
    new MutationObserver(updateColors).observe(root, { attributeFilter: ['data-theme'] });

    updateColors();
    populate();
    playButton.hidden = false;
    run();
}
