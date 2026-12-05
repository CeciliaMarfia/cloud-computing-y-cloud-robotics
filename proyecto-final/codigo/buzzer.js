// buzzer.js — Melodías con buzzer pasivo usando PWM por hardware (sysfs)
// Funciona en Pi 3/4/5 sin librerías nativas.
//
// 1) En /boot/firmware/config.txt (o /boot/config.txt en sistemas antiguos) añade:
//      dtoverlay=pwm-gpio,gpio=22
//    y reinicia. (Este robot usa el buzzer en GPIO22, pin físico 15.)
// 2) Ejecuta:  node buzzer.js
//    (el usuario pi está en el grupo "gpio", no hace falta sudo)

const fs = require('fs');
const path = require('path');

// --- Localizar el pwmchip (en Pi 5 puede no ser pwmchip0) -------------------
function findPwmChip() {
  const base = '/sys/class/pwm';
  if (process.env.PWM_CHIP) return path.join(base, process.env.PWM_CHIP); // p. ej. PWM_CHIP=pwmchip1
  const chips = fs.readdirSync(base).filter(n => n.startsWith('pwmchip'));
  if (!chips.length) throw new Error('No hay pwmchip. ¿Añadiste el dtoverlay y reiniciaste?');
  // Si hay varios, toma el que tenga más canales (en Pi 5 el del RP1 tiene 4)
  chips.sort((a, b) =>
    +fs.readFileSync(path.join(base, b, 'npwm')) - +fs.readFileSync(path.join(base, a, 'npwm')));
  return path.join(base, chips[0]);
}

// En Pi 5 GPIO18 = canal 2 del RP1; en Pi 3/4 GPIO18 = canal 0
const CHIP = findPwmChip();
const NPWM = +fs.readFileSync(path.join(CHIP, 'npwm'));
const CHANNEL = process.env.PWM_CHANNEL ?? (NPWM >= 4 ? 2 : 0);
const PWM = path.join(CHIP, `pwm${CHANNEL}`);

const w = (f, v) => fs.writeFileSync(path.join(PWM, f), String(v));

function setup() {
  if (!fs.existsSync(PWM)) fs.writeFileSync(path.join(CHIP, 'export'), String(CHANNEL));
  // Pequeña espera para que udev cree los ficheros y les dé permisos al grupo gpio
  const writable = f => { try { fs.accessSync(path.join(PWM, f), fs.constants.W_OK); return true; } catch { return false; } };
  const t = Date.now(); while (!(writable('period') && writable('duty_cycle') && writable('enable')) && Date.now() - t < 2000);
  w('duty_cycle', 0);
  w('period', 1_000_000);
  w('enable', 1);
}

function tone(freq) {
  if (!freq) { w('duty_cycle', 0); return; }        // silencio
  const period = Math.round(1e9 / freq);             // nanosegundos
  w('duty_cycle', 0);                                // duty nunca > period
  w('period', period);
  w('duty_cycle', Math.round(period / 2));           // 50 % = volumen máximo
}

function cleanup() {
  try { w('duty_cycle', 0); w('enable', 0);
        fs.writeFileSync(path.join(CHIP, 'unexport'), String(CHANNEL)); } catch {}
}

// --- Notas ------------------------------------------------------------------
const NAMES = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
function noteFreq(n) {                 // "A4", "C#5", "R" (silencio)
  if (n === 'R') return 0;
  const m = n.match(/^([A-G]#?)(\d)$/);
  const midi = NAMES.indexOf(m[1]) + (+m[2] + 1) * 12;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

// melody: [[nota, duración], ...]  duración: 4 = negra, 8 = corchea, etc.
async function play(melody, bpm = 120) {
  const whole = (60000 / bpm) * 4;
  for (const [n, d] of melody) {
    const ms = whole / d;
    tone(noteFreq(n));
    await sleep(ms * 0.9);
    tone(0);                           // pequeño corte entre notas
    await sleep(ms * 0.1);
  }
}

// --- Efectos de sonido (barridos de frecuencia) ----------------------------
async function sweep(from, to, ms, steps = 40) {
  for (let i = 0; i <= steps; i++) {
    tone(from + (to - from) * (i / steps));
    await sleep(ms / steps);
  }
  tone(0);
}

// --- RTTTL (formato de tonos de móvil: "nombre:d=4,o=5,b=120:8e,8e,...") ----
function parseRTTTL(str) {
  const [name, defs, notes] = str.trim().split(':');
  const def = { d: 4, o: 5, b: 63 };
  for (const kv of defs.split(',')) {
    const [k, v] = kv.trim().split('=');
    if (k) def[k.toLowerCase()] = +v;
  }
  const melody = [];
  for (const raw of notes.split(',')) {
    const m = raw.trim().toLowerCase().match(/^(\d+)?([a-gp])(#?)(\.?)(\d)?(\.?)$/);
    if (!m) continue;
    let dur = m[1] ? +m[1] : def.d;
    if (m[4] || m[6]) dur = dur / 1.5;           // nota con puntillo
    const note = m[2] === 'p' ? 'R' : m[2].toUpperCase() + m[3] + (m[5] ?? def.o);
    melody.push([note, dur]);
  }
  return { name, bpm: def.b, melody };
}

async function playRTTTL(str) {
  const { name, bpm, melody } = parseRTTTL(str);
  console.log(`♪ ${name} (${bpm} bpm, ${melody.length} notas)`);
  await play(melody, bpm);
}

// --- Canción por defecto: "Himno de la alegría" (dominio público) ---------
const ODE_TO_JOY =
  'Himno:d=4,o=5,b=140:e,e,f,g,g,f,e,d,c,c,d,e,e.,8d,2d,' +
  'e,e,f,g,g,f,e,d,c,c,d,e,d.,8c,2c';

// SIGTERM es la señal que usa Node-RED para cortar el proceso
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { cleanup(); process.exit(); });

// Uso:
//   node buzzer.js                       -> canción de ejemplo
//   node buzzer.js "nombre:d=4,o=5,b=120:..."  -> canción RTTTL pegada
//   node buzzer.js cancion.txt           -> RTTTL desde un archivo
if (require.main === module) {
  (async () => {
    let song = process.argv[2] ?? ODE_TO_JOY;
    if (fs.existsSync(song)) song = fs.readFileSync(song, 'utf8');
    setup();
    try {
      await playRTTTL(song);
    } finally {
      cleanup();
    }
  })();
}

module.exports = { setup, tone, play, sweep, cleanup, noteFreq, parseRTTTL, playRTTTL };
