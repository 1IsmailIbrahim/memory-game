const logos = ["angular", "vuejs", "css3", "github", "gulpjs", "html5", "jest", "mongodb", "python", "react"];

// simple shapes drawn as svg, each with its own colour
const shapes = {
    circle: ['<circle cx="32" cy="32" r="20"/>', "#1d6fd8"],
    square: ['<rect x="14" y="14" width="36" height="36" rx="6"/>', "#ff6b57"],
    triangle: ['<path d="M32 12 54 50H10z" stroke-linejoin="round"/>', "#22a06b"],
    star: ['<path d="m32 10 6.5 14 15.5 1.7-11.6 10.4 3.3 15.2L32 43.6 18.3 51.3l3.3-15.2L10 25.7l15.5-1.7z"/>', "#f5a400"],
    hexagon: ['<path d="M32 10 51 21v22L32 54 13 43V21z"/>', "#0fb5c9"],
    diamond: ['<path d="M32 8 54 32 32 56 10 32z"/>', "#e8577e"],
    heart: ['<path d="M32 52S12 40 12 25a10 10 0 0 1 20-3 10 10 0 0 1 20 3c0 15-20 27-20 27z"/>', "#e0533d"],
    plus: ['<path d="M26 12h12v14h14v12H38v14H26V38H12V26h14z"/>', "#123b6d"],
    moon: ['<path d="M40 10a22 22 0 1 0 14 34A18 18 0 0 1 40 10z"/>', "#6aa84f"],
    bolt: ['<path d="M36 8 14 36h15l-4 20 23-29H33z"/>', "#2f8fbf"],
};

const levels = {
    easy: { cols: 4, rows: 3 },
    normal: { cols: 4, rows: 4 },
    hard: { cols: 5, rows: 4 },
};

const PEEK = 1200;
const MISS_DELAY = 850;

const $ = (s) => document.querySelector(s);
const blocksContainer = $(".memory-game-blocks");
const startScreen = $(".control-buttons");
const comboBox = $(".combo");
const winModal = new bootstrap.Modal(document.getElementById("win"));

const saved = JSON.parse(localStorage.getItem("memory-settings") || "{}");
let level = levels[saved.level] ? saved.level : "normal";
let theme = saved.theme === "shapes" ? "shapes" : "logos";
let muted = localStorage.getItem("memory-muted") === "1";
let player = localStorage.getItem("memory-name") || "";

// round state
let first = null;
let lock = true;
let moves = 0;
let misses = 0;
let matched = 0;
let combo = 0;
let bestCombo = 0;
let startedAt = 0;
let clock = 0;
let timers = [];
let playing = false;

const later = (fn, ms) => timers.push(setTimeout(fn, ms));
const pairsCount = () => (levels[level].cols * levels[level].rows) / 2;

/* sound */

const play = (id) => {
    if (muted) return;
    const a = document.getElementById(id);
    a.currentTime = 0;
    a.play().catch(() => {});
};

const setSound = () => {
    const btn = $(".sound");
    btn.setAttribute("aria-label", muted ? "Turn sounds on" : "Mute sounds");
    btn.innerHTML = `<i class="fa-solid ${muted ? "fa-volume-xmark" : "fa-volume-high"}"></i>`;
};

$(".sound").addEventListener("click", () => {
    muted = !muted;
    localStorage.setItem("memory-muted", muted ? "1" : "0");
    setSound();
});

/* board */

const face = (key) =>
    theme === "logos"
        ? `<img src="imgs/${key}.png" alt="${key}" draggable="false">`
        : `<svg viewBox="0 0 64 64" role="img" aria-label="${key}" fill="${shapes[key][1]}" stroke="${shapes[key][1]}" stroke-width="2">${shapes[key][0]}</svg>`;

const shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
};

function buildBoard() {
    const { cols } = levels[level];
    const pool = theme === "logos" ? logos : Object.keys(shapes);
    const keys = shuffle([...pool]).slice(0, pairsCount());
    const deck = shuffle([...keys, ...keys]);
    blocksContainer.style.setProperty("--cols", cols);
    blocksContainer.style.setProperty("--rows", levels[level].rows);
    blocksContainer.dataset.level = level;
    blocksContainer.innerHTML = deck
        .map(
            (key, i) => `
        <button type="button" class="game-block" data-technology="${key}" data-index="${i}" aria-label="Card ${i + 1}, hidden">
            <span class="face front" aria-hidden="true"></span>
            <span class="face back">${face(key)}</span>
        </button>`,
        )
        .join("");
}

/* hud */

const fmt = (ms) => {
    const s = Math.floor(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

const bests = () => JSON.parse(localStorage.getItem("memory-best") || "{}");

const hud = () => {
    $(".moves").textContent = moves;
    $(".tries").textContent = misses;
    $(".pairs").textContent = `${matched}/${pairsCount()}`;
    const b = bests()[level];
    $(".best-value").textContent = b ? `${b.moves} · ${fmt(b.time)}` : "–";
};

const tick = () => ($(".time").textContent = fmt(startedAt ? Date.now() - startedAt : 0));

/* settings */

const markSettings = () => {
    document.querySelectorAll("[data-level]").forEach((b) => b.setAttribute("aria-checked", b.dataset.level === level));
    document.querySelectorAll("[data-theme]").forEach((b) => b.setAttribute("aria-checked", b.dataset.theme === theme));
};

const saveSettings = () => localStorage.setItem("memory-settings", JSON.stringify({ level, theme }));

document.querySelectorAll("[data-level]").forEach((b) =>
    b.addEventListener("click", () => {
        level = b.dataset.level;
        saveSettings();
        reset(startScreen.hidden);
    }),
);

document.querySelectorAll("[data-theme]").forEach((b) =>
    b.addEventListener("click", () => {
        theme = b.dataset.theme;
        saveSettings();
        reset(startScreen.hidden);
    }),
);

/* round flow */

// clears every pending timer so nothing from an old round fires later
function reset(autostart = false) {
    timers.forEach(clearTimeout);
    timers = [];
    clearInterval(clock);
    winModal.hide();
    first = null;
    lock = true;
    moves = misses = matched = combo = bestCombo = 0;
    startedAt = 0;
    playing = false;
    comboBox.classList.remove("show");
    markSettings();
    buildBoard();
    hud();
    tick();
    if (autostart) start();
    else startScreen.hidden = false;
}

function start() {
    const name = $(".name-input").value.trim();
    if (name) {
        player = name;
        localStorage.setItem("memory-name", name);
    }
    $(".name span").textContent = player || "friend";
    startScreen.hidden = true;
    playing = true;
    // a short peek at every card, like the original game
    const cards = [...blocksContainer.children];
    cards.forEach((c) => c.classList.add("is-flipped"));
    later(() => {
        cards.forEach((c) => c.classList.remove("is-flipped"));
        lock = false;
        cards[0]?.focus({ preventScroll: true });
    }, PEEK);
}

function flip(card) {
    if (lock || !playing || card === first || card.classList.contains("has-match") || card.classList.contains("is-flipped")) return;

    if (!startedAt) {
        startedAt = Date.now();
        clock = setInterval(tick, 250);
    }

    card.classList.add("is-flipped");
    card.setAttribute("aria-label", `Card ${+card.dataset.index + 1}, ${card.dataset.technology}`);

    if (!first) {
        first = card;
        return;
    }

    const second = card;
    moves++;
    lock = true;

    if (first.dataset.technology === second.dataset.technology) {
        const pair = [first, second];
        first = null;
        later(() => {
            pair.forEach((c) => c.classList.add("has-match"));
            matched++;
            combo++;
            bestCombo = Math.max(bestCombo, combo);
            if (combo > 1) showCombo(combo);
            play("success");
            hud();
            lock = false;
            if (matched === pairsCount()) win();
        }, 260);
    } else {
        const pair = [first, second];
        first = null;
        misses++;
        combo = 0;
        play("fail");
        pair.forEach((c) => c.classList.add("is-wrong"));
        later(() => {
            pair.forEach((c) => {
                c.classList.remove("is-flipped", "is-wrong");
                c.setAttribute("aria-label", `Card ${+c.dataset.index + 1}, hidden`);
            });
            lock = false;
        }, MISS_DELAY);
    }
    hud();
}

const showCombo = (n) => {
    comboBox.textContent = `${n} in a row!`;
    comboBox.classList.remove("show");
    void comboBox.offsetWidth;
    comboBox.classList.add("show");
};

const starsFor = () => {
    const p = pairsCount();
    return moves <= Math.ceil(p * 1.4) ? 3 : moves <= Math.ceil(p * 2) ? 2 : 1;
};

function win() {
    playing = false;
    lock = true;
    clearInterval(clock);
    const time = Date.now() - startedAt;
    tick();

    const all = bests();
    const prev = all[level];
    const isBest = !prev || moves < prev.moves || (moves === prev.moves && time < prev.time);
    if (isBest) {
        all[level] = { moves, time };
        localStorage.setItem("memory-best", JSON.stringify(all));
    }
    hud();

    const stars = starsFor();
    $(".stars").innerHTML = [1, 2, 3].map((i) => `<i class="fa-${i <= stars ? "solid" : "regular"} fa-star"></i>`).join("");
    $(".stars").setAttribute("aria-label", `${stars} out of 3 stars`);
    $(".win-text").textContent = `Well played, ${player || "friend"}. ${["", "Try fewer moves for more stars.", "Close to perfect.", "That's a three-star memory."][stars]}`;
    $(".w-time").textContent = fmt(time);
    $(".w-moves").textContent = moves;
    $(".w-combo").textContent = bestCombo;
    $(".win-best").textContent = isBest ? "New best for this grid!" : `Best on this grid: ${prev.moves} moves in ${fmt(prev.time)}`;
    $(".win-best").classList.toggle("is-new", isBest);
    later(() => winModal.show(), 500);
}

/* input */

blocksContainer.addEventListener("click", (e) => {
    const card = e.target.closest(".game-block");
    if (card) flip(card);
});

// arrow keys move between cards
blocksContainer.addEventListener("keydown", (e) => {
    const card = e.target.closest(".game-block");
    if (!card) return;
    const cards = [...blocksContainer.children];
    const i = cards.indexOf(card);
    const cols = levels[level].cols;
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
    if (step && cards[i + step]) {
        e.preventDefault();
        cards[i + step].focus();
    }
});

$(".start").addEventListener("click", start);
$(".name-input").addEventListener("keydown", (e) => e.key === "Enter" && start());
$(".again").addEventListener("click", () => reset(true));
$(".restart").addEventListener("click", () => reset(startScreen.hidden));

$(".name-input").value = player;
$(".name span").textContent = player || "friend";
setSound();
reset();
