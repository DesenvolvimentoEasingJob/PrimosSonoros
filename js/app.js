const $ = (id) => document.getElementById(id);

const LANE_COUNT = 10;
const LANE_HEIGHT = 40;
const COLORS = ["#df800b", "#2563eb", "#198448"];
const SEMITONES = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16];
const LANE_DEFAULTS = SEMITONES.map((semitone) => Math.round(220 * 2 ** (semitone / 12)));
const WAVES = [
    ["sine", "Seno"],
    ["triangle", "Triângulo"],
    ["square", "Quadrada"],
    ["sawtooth", "Serra"],
];
const RESIDUE_LANES = [0, 2, 6, 8];

let total = 26000;
let columns = 2600;
let prime;
let previousPrime;
let column = 0;
let playing = false;
let timer = null;
let audioContext = null;
let master = null;
let nextTime = 0;
let nextColumn = 0;
let epoch = 0;
let paintId = 0;
const voices = new Set();
const active = Array(LANE_COUNT).fill(true);
let queue = [];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const readNumber = (id, fallback, min, max) => clamp(Number($(id).value) || fallback, min, max);
const speed = () => readNumber("speed", 8, 0.5, 60);
const cellSize = () => +$("zoom").value;

function buildMatrix() {
    stopPlayback();
    total = Math.round(readNumber("total", 26000, 10, 1000000));
    $("total").value = total;
    columns = Math.ceil(total / LANE_COUNT);

    prime = new Uint8Array(total + 1);
    prime.fill(1, 2);
    for (let p = 2; p * p <= total; p++) {
        if (!prime[p]) continue;
        for (let multiple = p * p; multiple <= total; multiple += p) prime[multiple] = 0;
    }

    previousPrime = new Uint32Array(total + 1);
    const lastInLane = Array(LANE_COUNT).fill(0);
    for (let n = 1; n <= total; n++) {
        if (!prime[n]) continue;
        const lane = (n - 1) % LANE_COUNT;
        previousPrime[n] = lastInLane[lane];
        lastInLane[lane] = n;
    }

    column = 0;
    $("seek").max = columns - 1;
    $("goto").max = total;
    $("view").scrollLeft = 0;
    resize();
    update();
}

function laneFrequency(lane) {
    return clamp(Number($("freq" + lane).value) || LANE_DEFAULTS[lane], 22, 2000);
}

function randomInt(min, max) {
    return min + Math.floor(Math.random() * (max - min + 1));
}

function activeLanes() {
    return active.flatMap((enabled, lane) => (enabled ? [lane] : []));
}

function randomizeFrequencies() {
    for (const lane of activeLanes()) $("freq" + lane).value = randomInt(22, 700);
}

function randomizeWaves() {
    for (const lane of activeLanes()) {
        $("wave" + lane).value = WAVES[randomInt(0, WAVES.length - 1)][0];
    }
}

function setLaneMuted(lane, muted) {
    $("lane" + lane).closest(".lane-head").classList.toggle("muted", muted);
}

function createLaneControls() {
    for (let lane = 0; lane < LANE_COUNT; lane++) {
        const row = document.createElement("div");
        row.className = "lane-head";
        row.style.height = LANE_HEIGHT + "px";

        const label = document.createElement("label");
        label.className = "lane-name";
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = true;
        checkbox.id = "lane" + lane;
        checkbox.setAttribute("aria-label", "Ouvir faixa " + (lane + 1));
        checkbox.onchange = () => {
            active[lane] = checkbox.checked;
            setLaneMuted(lane, !checkbox.checked);
            draw();
        };
        const name = document.createElement("span");
        name.textContent = "Faixa " + (lane + 1);
        label.append(checkbox, name);

        const frequency = document.createElement("input");
        frequency.type = "number";
        frequency.id = "freq" + lane;
        frequency.min = "22";
        frequency.max = "2000";
        frequency.step = "1";
        frequency.value = String(LANE_DEFAULTS[lane]);
        frequency.title = "Frequência base da faixa " + (lane + 1);
        frequency.setAttribute("aria-label", "Frequência base da faixa " + (lane + 1) + " em hertz");
        frequency.onchange = () => {
            frequency.value = laneFrequency(lane);
        };

        const unit = document.createElement("span");
        unit.className = "unit";
        unit.textContent = "Hz";

        const wave = document.createElement("select");
        wave.id = "wave" + lane;
        wave.title = "Timbre da faixa " + (lane + 1);
        wave.setAttribute("aria-label", "Timbre da faixa " + (lane + 1));
        for (const [value, text] of WAVES) {
            const option = document.createElement("option");
            option.value = value;
            option.textContent = text;
            wave.append(option);
        }

        row.append(label, frequency, unit, wave);
        $("labels").append(row);
    }
}

function selectLanes(lanes) {
    for (let lane = 0; lane < LANE_COUNT; lane++) {
        active[lane] = lanes.includes(lane);
        $("lane" + lane).checked = active[lane];
        setLaneMuted(lane, !active[lane]);
    }
    draw();
}

function resize() {
    const view = $("view");
    const canvas = $("canvas");
    const width = cellSize();
    $("track").style.width = Math.max(view.clientWidth, columns * width) + "px";

    const visibleWidth = Math.min(view.clientWidth, columns * width);
    canvas.style.width = visibleWidth + "px";
    canvas.style.height = LANE_HEIGHT * LANE_COUNT + "px";

    const ratio = devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(visibleWidth * ratio));
    canvas.height = LANE_HEIGHT * LANE_COUNT * ratio;
    draw();
}

function draw() {
    if (!prime) return;

    const view = $("view");
    const canvas = $("canvas");
    const context = canvas.getContext("2d");
    const ratio = devicePixelRatio || 1;
    const width = cellSize();
    const scroll = view.scrollLeft;
    const visibleWidth = canvas.width / ratio;

    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, visibleWidth, LANE_HEIGHT * LANE_COUNT);

    const first = Math.floor(scroll / width);
    const end = Math.min(columns, Math.ceil((scroll + visibleWidth) / width) + 1);
    for (let col = first; col < end; col++) {
        const x = col * width - scroll;
        for (let lane = 0; lane < LANE_COUNT; lane++) {
            const n = col * LANE_COUNT + lane + 1;
            if (n > total) continue;
            context.globalAlpha = active[lane] ? 1 : 0.25;
            context.fillStyle = COLORS[prime[n] ? 2 : n % 2 === 0 ? 1 : 0];
            context.fillRect(x, lane * LANE_HEIGHT, width - 1, LANE_HEIGHT - 1);
            if (width >= 29) {
                context.fillStyle = "white";
                context.font = (width >= 48 ? 12 : 10) + "px system-ui";
                context.textAlign = "center";
                context.textBaseline = "middle";
                context.fillText(n, x + width / 2, lane * LANE_HEIGHT + LANE_HEIGHT / 2, width - 3);
            }
        }
    }

    context.globalAlpha = 1;
    context.strokeStyle = "white";
    context.lineWidth = 2;
    context.strokeRect(column * width - scroll + 1, 1, width - 2, LANE_HEIGHT * LANE_COUNT - 2);
}

function update() {
    $("seek").value = column;
    const firstNumber = column * LANE_COUNT + 1;
    const lastNumber = Math.min(total, column * LANE_COUNT + LANE_COUNT);
    $("status").textContent =
        `Coluna ${(column + 1).toLocaleString("pt-BR")} / ${columns.toLocaleString("pt-BR")} · números ${firstNumber}–${lastNumber} · ${playing ? "Reproduzindo" : "Parado"}`;
    $("duration").textContent = "Duração total: " + Math.round(columns / speed()) + " s";

    if ($("follow").checked) {
        const view = $("view");
        const x = column * cellSize();
        if (x < view.scrollLeft || x + cellSize() > view.scrollLeft + view.clientWidth * 0.9) {
            view.scrollLeft = Math.max(0, x - view.clientWidth * 0.2);
        }
    }
    draw();
}

function updateIfReady() {
    if (prime) update();
}

function playTone(frequency, wave, time, duration, amplitude) {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = wave;
    oscillator.frequency.value = clamp(frequency, 22, 6000);
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(amplitude, time + Math.min(0.008, duration * 0.2));
    gain.gain.setValueAtTime(amplitude, time + duration * 0.65);
    gain.gain.linearRampToValueAtTime(0, time + duration);
    oscillator.connect(gain);
    gain.connect(master);
    voices.add(oscillator);
    oscillator.onended = () => {
        voices.delete(oscillator);
        oscillator.disconnect();
        gain.disconnect();
    };
    oscillator.start(time);
    oscillator.stop(time + duration + 0.005);
}

function soundColumn(col, time) {
    const step = 1 / speed();
    const mode = $("mode").value;
    const sounding =
        active.filter((enabled, lane) => {
            const n = col * LANE_COUNT + lane + 1;
            return enabled && n <= total && (mode === "all" || prime[n]);
        }).length || 1;

    for (let lane = 0; lane < LANE_COUNT; lane++) {
        const n = col * LANE_COUNT + lane + 1;
        if (n > total || !active[lane]) continue;

        const isPrime = prime[n];
        if (!isPrime && mode !== "all") continue;
        let frequency = laneFrequency(lane);
        if (isPrime && mode === "gap" && previousPrime[n]) {
            const gap = Math.min(24, (n - previousPrime[n]) / LANE_COUNT);
            frequency *= 2 ** (gap / 12);
        }
        playTone(
            frequency,
            $("wave" + lane).value,
            time,
            Math.min(0.6, step * 0.83),
            (isPrime ? 0.65 : 0.32) / Math.sqrt(sounding)
        );
    }
}

function stopVoices() {
    for (const oscillator of voices) {
        try {
            oscillator.stop();
        } catch {
            /* already stopped */
        }
    }
    voices.clear();
}

function stopPlayback() {
    epoch++;
    playing = false;
    clearInterval(timer);
    timer = null;
    cancelAnimationFrame(paintId);
    stopVoices();
    updateIfReady();
}

function schedule() {
    if (!playing) return;
    while (nextTime < audioContext.currentTime + 0.12 && nextColumn < columns) {
        soundColumn(nextColumn, nextTime);
        queue.push([nextTime, nextColumn]);
        nextColumn++;
        nextTime += 1 / speed();
    }
    if (nextColumn >= columns && audioContext.currentTime >= nextTime) {
        if ($("loop").checked) {
            nextColumn = 0;
            nextTime = audioContext.currentTime + 0.035;
        } else {
            column = columns - 1;
            stopPlayback();
        }
    }
}

function animate() {
    if (!playing) return;
    let changed = false;
    while (queue.length && queue[0][0] <= audioContext.currentTime) {
        column = queue.shift()[1];
        changed = true;
    }
    if (changed) update();
    paintId = requestAnimationFrame(animate);
}

async function play() {
    if (playing) return;
    const token = ++epoch;
    try {
        if (!audioContext) {
            audioContext = new (window.AudioContext || window.webkitAudioContext)();
            master = audioContext.createGain();
            const compressor = audioContext.createDynamicsCompressor();
            compressor.threshold.value = -12;
            compressor.knee.value = 8;
            compressor.ratio.value = 12;
            compressor.attack.value = 0.003;
            compressor.release.value = 0.12;
            master.connect(compressor);
            compressor.connect(audioContext.destination);
        }
        await audioContext.resume();
        if (token !== epoch) return;
        master.gain.value = +$("volume").value / 100;
        playing = true;
        queue = [];
        nextColumn = column;
        nextTime = audioContext.currentTime + 0.05;
        timer = setInterval(schedule, 25);
        schedule();
        animate();
        update();
    } catch (error) {
        $("status").textContent = "Não foi possível iniciar o áudio: " + error.message;
    }
}

function seek(target) {
    const wasPlaying = playing;
    stopPlayback();
    column = clamp(Math.floor(target), 0, columns - 1);
    update();
    if (wasPlaying) play();
}

function bindControls() {
    $("play").onclick = play;
    $("pause").onclick = stopPlayback;
    $("stop").onclick = () => {
        stopPlayback();
        column = 0;
        update();
    };
    $("apply").onclick = buildMatrix;
    $("all").onclick = () => selectLanes([...Array(LANE_COUNT).keys()]);
    $("odd").onclick = () => selectLanes(RESIDUE_LANES);
    $("none").onclick = () => selectLanes([]);
    $("seek").oninput = (event) => seek(+event.target.value);
    $("jump").onclick = () => seek((readNumber("goto", 1, 1, total) - 1) / LANE_COUNT);
    $("random-freq").onclick = randomizeFrequencies;
    $("random-wave").onclick = randomizeWaves;
    $("random-both").onclick = () => {
        randomizeFrequencies();
        randomizeWaves();
    };
    $("volume").oninput = () => {
        if (master) master.gain.setTargetAtTime(+$("volume").value / 100, audioContext.currentTime, 0.015);
    };
    $("speed").onchange = () => {
        const wasPlaying = playing;
        stopPlayback();
        update();
        if (wasPlaying) play();
    };
    $("zoom").oninput = () => {
        resize();
        update();
    };
    $("view").onscroll = draw;
    $("canvas").onclick = (event) => {
        const left = $("view").scrollLeft + event.clientX - $("canvas").getBoundingClientRect().left;
        seek(left / cellSize());
    };
    window.addEventListener("resize", resize);
}

createLaneControls();
bindControls();
buildMatrix();
