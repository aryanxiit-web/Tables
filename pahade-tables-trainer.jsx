import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Play, Target, Flame, RotateCcw, Zap, ArrowLeft, Volume2, VolumeX } from 'lucide-react';
import * as Tone from 'tone';

/* ---------------------------------------------------------------- */
/* constants + pure helpers                                          */
/* ---------------------------------------------------------------- */
const TABLE_MIN = 2;
const TABLE_MAX = 30;
const MULT_MIN = 1;
const MULT_MAX = 10;
const FAST_MS = 3000;
const ALL_SESSION_LEN = 20;
const TABLE_SESSION_LEN = 15;
const WEAK_SESSION_LEN = 20;
const STORAGE_KEY = 'progress';

const ALL_TABLES = [];
for (let a = TABLE_MIN; a <= TABLE_MAX; a++) ALL_TABLES.push(a);

function factKey(a, b) { return a + 'x' + b; }
function keyParts(key) {
  const parts = key.split('x');
  return [Number(parts[0]), Number(parts[1])];
}

function buildInitialFacts() {
  const facts = {};
  for (let a = TABLE_MIN; a <= TABLE_MAX; a++) {
    for (let b = MULT_MIN; b <= MULT_MAX; b++) {
      facts[factKey(a, b)] = { level: 0 };
    }
  }
  return facts;
}

const ALL_KEYS = Object.keys(buildInitialFacts());
const TOTAL_FACTS = ALL_KEYS.length;

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}
function daysBetween(d1, d2) {
  return Math.round((new Date(d2) - new Date(d1)) / 86400000);
}
function weightFor(level) {
  const d = 5 - level;
  return d * d + 1;
}
function weightedSample(keys, facts, count, excludeWindow) {
  const queue = [];
  const recent = [];
  for (let i = 0; i < count; i++) {
    let candidates = keys.filter(k => !recent.includes(k));
    if (candidates.length === 0) candidates = keys;
    let total = 0;
    for (const k of candidates) total += weightFor(facts[k].level);
    let r = Math.random() * total;
    let chosen = candidates[candidates.length - 1];
    for (const k of candidates) {
      r -= weightFor(facts[k].level);
      if (r <= 0) { chosen = k; break; }
    }
    queue.push(chosen);
    recent.push(chosen);
    if (recent.length > excludeWindow) recent.shift();
  }
  return queue;
}
function formatSecs(ms) {
  return (ms / 1000).toFixed(1) + 's';
}
function tierColor(pct) {
  if (pct >= 90) return 'var(--green-bright)';
  if (pct >= 60) return 'var(--green)';
  if (pct >= 30) return 'var(--brass)';
  if (pct >= 10) return 'var(--brass-dim)';
  return 'var(--line)';
}

/* ---------------------------------------------------------------- */
/* flip-scoreboard number                                            */
/* ---------------------------------------------------------------- */
function FlipNumber({ value, size = 'md', delayStep = 40 }) {
  const str = String(value);
  return (
    <span className={`flip-num flip-${size}`}>
      {str.split('').map((c, i) => (
        <span
          key={value + '-' + i + '-' + c}
          className="flip-digit"
          style={{ animationDelay: (i * delayStep) + 'ms' }}
        >{c}</span>
      ))}
    </span>
  );
}

/* ---------------------------------------------------------------- */
/* screens                                                            */
/* ---------------------------------------------------------------- */
function HomeScreen({ overallPct, masteredCount, dayStreak, tableStats, onStart, onWeak, onTable, onResetRequest }) {
  return (
    <div className="screen home-screen">
      <div className="eyebrow">PAHADE // TABLES 2–30</div>
      <h1 className="title">Instant recall,<br />no working out.</h1>
      <p className="subtitle">Think 17 × 5. Know it the way you already know 2 × 3.</p>

      <div className="stat-row">
        <div className="stat">
          <span><FlipNumber value={overallPct} size="lg" /><span className="stat-unit">%</span></span>
          <div className="stat-label">mastery</div>
        </div>
        <div className="stat">
          <div className="stat-flame">
            <Flame size={18} className={dayStreak > 0 ? 'flame-on' : 'flame-off'} />
            <FlipNumber value={dayStreak} size="lg" />
          </div>
          <div className="stat-label">day streak</div>
        </div>
        <div className="stat">
          <span><FlipNumber value={masteredCount} size="lg" /><span className="stat-unit">/{TOTAL_FACTS}</span></span>
          <div className="stat-label">facts instant</div>
        </div>
      </div>

      <div className="cta-row">
        <button className="btn btn-primary" onClick={onStart}>
          <Play size={18} /> Start drill
        </button>
        <button className="btn btn-secondary" onClick={onWeak}>
          <Target size={18} /> Focus weak spots
        </button>
      </div>

      <div className="section-label">Your tables</div>
      <div className="table-grid">
        {ALL_TABLES.map((a, i) => {
          const pct = tableStats(a);
          return (
            <button
              key={a}
              className="table-cell"
              onClick={() => onTable(a)}
              style={{ '--pct': pct + '%', '--tier': tierColor(pct), animationDelay: (i * 12) + 'ms' }}
            >
              <span className="table-num">{a}</span>
              <span className="table-bar"><span className="table-bar-fill"></span></span>
            </button>
          );
        })}
      </div>

      <button className="reset-link" onClick={onResetRequest}>Reset progress</button>
    </div>
  );
}

function DrillScreen({ poolMode, sessionKeys, qIndex, typed, feedback, inSessionStreak, musicOn, onToggleMusic, onDigit, onBackspace, onAdvance, onExit }) {
  const key = sessionKeys[qIndex];
  if (!key) return null;
  const [a, b] = keyParts(key);
  const total = sessionKeys.length;
  const title = typeof poolMode === 'number' ? `Table of ${poolMode}` : poolMode === 'weak' ? 'Weak spots' : 'All tables';

  return (
    <div className="screen drill-screen">
      <div className="drill-top">
        <button className="icon-btn" onClick={onExit} aria-label="Exit drill"><ArrowLeft size={20} /></button>
        <div className="drill-progress">{title} · {qIndex + 1}/{total}</div>
        <div className="drill-top-right">
          <button
            className="icon-btn icon-btn-sm"
            onClick={onToggleMusic}
            aria-label={musicOn ? 'Mute background music' : 'Unmute background music'}
          >
            {musicOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>
          <div className={`drill-streak ${inSessionStreak >= 3 ? 'streak-hot' : ''}`}>
            <Zap size={16} /> {inSessionStreak}
          </div>
        </div>
      </div>

      <div className="equation" key={qIndex}>
        <FlipNumber value={a} size="xl" delayStep={50} />
        <span className="op">×</span>
        <FlipNumber value={b} size="xl" delayStep={50} />
      </div>

      <div
        className={`answer-box ${feedback ? (feedback.correct ? 'answer-correct' : 'answer-wrong') : ''}`}
        onClick={() => feedback && onAdvance()}
      >
        {!feedback && (typed ? <FlipNumber value={typed} size="lg" /> : <span className="answer-placeholder">—</span>)}
        {feedback && (
          <>
            <FlipNumber value={feedback.correctAnswer} size="lg" />
            <div className="answer-caption">
              {feedback.correct
                ? (feedback.elapsed < FAST_MS ? `⚡ instant · ${formatSecs(feedback.elapsed)}` : `correct · ${formatSecs(feedback.elapsed)}`)
                : `you typed ${typed || '—'}`}
            </div>
          </>
        )}
      </div>

      <div className="numpad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(d => (
          <button key={d} className="num-key" onClick={() => onDigit(d)}>{d}</button>
        ))}
        <span className="num-spacer" aria-hidden="true"></span>
        <button className="num-key" onClick={() => onDigit('0')}>0</button>
        <button className="num-key num-key-alt" onClick={onBackspace} aria-label="Backspace">⌫</button>
      </div>
      {feedback && <div className="continue-hint">tap anywhere to continue</div>}
    </div>
  );
}

function SummaryScreen({ sessionKeys, sessionStats, dayStreak, onAgain, onHome }) {
  const total = sessionKeys.length;
  const accuracy = total ? Math.round((sessionStats.correct / total) * 100) : 0;
  const avgMs = sessionStats.times.length
    ? sessionStats.times.reduce((s, v) => s + v, 0) / sessionStats.times.length
    : 0;

  return (
    <div className="screen summary-screen">
      <div className="eyebrow">SESSION DONE</div>
      <h2 className="summary-title">{sessionStats.correct}/{total} correct</h2>

      <div className="summary-stats">
        <div className="summary-stat">
          <span><FlipNumber value={accuracy} size="lg" /><span className="stat-unit">%</span></span>
          <div className="stat-label">accuracy</div>
        </div>
        <div className="summary-stat">
          <span className="big-mono">{(avgMs / 1000).toFixed(1)}s</span>
          <div className="stat-label">avg speed</div>
        </div>
        <div className="summary-stat">
          <FlipNumber value={sessionStats.mastered} size="lg" />
          <div className="stat-label">newly instant</div>
        </div>
      </div>

      <div className="streak-line"><Flame size={16} className="flame-on" /> {dayStreak} day streak</div>

      <div className="cta-row">
        <button className="btn btn-primary" onClick={onAgain}><RotateCcw size={18} /> Drill again</button>
        <button className="btn btn-ghost" onClick={onHome}>Home</button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* styling                                                            */
/* ---------------------------------------------------------------- */
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&display=swap');

:root{
  --ink:#12181B;
  --ink-2:#1B2327;
  --ink-3:#212B2F;
  --chalk:#EDEAE0;
  --chalk-dim:#93A19D;
  --brass:#C89B3C;
  --brass-dim:#8A712E;
  --green:#3E7C5A;
  --green-bright:#5FAE7E;
  --red:#B84A3E;
  --line:#2A3438;
}
*{ box-sizing:border-box; }
.app{
  min-height:100vh;
  background:var(--ink);
  color:var(--chalk);
  font-family:'Space Grotesk', system-ui, sans-serif;
  display:flex;
  justify-content:center;
  padding:24px 16px 48px;
}
.loading{
  font-family:'JetBrains Mono', monospace;
  color:var(--chalk-dim);
  padding-top:120px;
  font-size:14px;
  letter-spacing:0.05em;
}
.screen{ width:100%; max-width:480px; display:flex; flex-direction:column; animation: screenIn 0.45s cubic-bezier(.2,.8,.2,1) both; }
.eyebrow{
  font-family:'JetBrains Mono', monospace;
  font-size:12px;
  letter-spacing:0.12em;
  color:var(--brass);
  margin-bottom:12px;
  animation: riseIn 0.5s cubic-bezier(.2,.8,.2,1) both;
}
.title{ font-size:32px; line-height:1.15; font-weight:700; margin:0 0 8px; letter-spacing:-0.01em; animation: riseIn 0.5s cubic-bezier(.2,.8,.2,1) both 0.05s; }
.subtitle{ color:var(--chalk-dim); font-size:15px; margin:0 0 28px; line-height:1.5; animation: riseIn 0.5s cubic-bezier(.2,.8,.2,1) both 0.1s; }

.stat-row{ display:flex; gap:12px; margin-bottom:24px; animation: riseIn 0.5s cubic-bezier(.2,.8,.2,1) both 0.15s; }
.stat{ flex:1; background:var(--ink-2); border:1px solid var(--line); border-radius:10px; padding:14px 8px; text-align:center; box-shadow:0 6px 16px rgba(0,0,0,0.22); }
.stat-unit{ font-family:'JetBrains Mono', monospace; color:var(--chalk-dim); font-size:14px; }
.stat-label{ font-size:11px; color:var(--chalk-dim); margin-top:6px; text-transform:uppercase; letter-spacing:0.06em; }
.stat-flame{ display:flex; align-items:center; justify-content:center; gap:4px; }
.flame-on{ color:var(--brass); }
.flame-off{ color:var(--line); }

.cta-row{ display:flex; gap:10px; margin-bottom:32px; flex-wrap:wrap; animation: riseIn 0.5s cubic-bezier(.2,.8,.2,1) both 0.2s; }
.btn{
  font-family:'Space Grotesk', sans-serif;
  font-weight:600; font-size:14px; border-radius:10px; padding:13px 18px;
  border:1px solid transparent; cursor:pointer;
  display:inline-flex; align-items:center; gap:8px; justify-content:center;
  box-shadow:0 3px 0 rgba(0,0,0,0.3), 0 6px 14px rgba(0,0,0,0.2);
  transform: perspective(400px) translateY(0);
  transition:transform 0.1s ease, box-shadow 0.1s ease, background 0.15s ease;
}
.btn:hover{ transform: perspective(400px) translateY(-1px); }
.btn:active{ transform: perspective(400px) rotateX(6deg) translateY(2px); box-shadow:0 1px 0 rgba(0,0,0,0.3), 0 2px 6px rgba(0,0,0,0.2); }
.btn-primary{ background:var(--brass); color:var(--ink); flex:1; }
.btn-secondary{ background:transparent; border-color:var(--line); color:var(--chalk); flex:1; }
.btn-ghost{ background:transparent; color:var(--chalk-dim); border-color:var(--line); }
.btn-danger{ background:var(--red); color:var(--chalk); }

.section-label{
  font-family:'JetBrains Mono', monospace; font-size:11px; letter-spacing:0.1em;
  text-transform:uppercase; color:var(--chalk-dim); margin-bottom:12px;
  animation: riseIn 0.5s cubic-bezier(.2,.8,.2,1) both 0.25s;
}
.table-grid{ display:grid; grid-template-columns:repeat(auto-fill, minmax(58px, 1fr)); gap:8px; margin-bottom:28px; }
.table-cell{
  background:var(--ink-2); border:1px solid var(--line); border-radius:8px;
  padding:10px 6px 8px; cursor:pointer; color:var(--chalk);
  font-family:'JetBrains Mono', monospace;
  display:flex; flex-direction:column; align-items:center; gap:6px;
  box-shadow:0 2px 0 rgba(0,0,0,0.25), 0 4px 10px rgba(0,0,0,0.18);
  transform: translateY(0);
  transition:transform 0.1s ease, box-shadow 0.1s ease;
  animation: riseIn 0.4s cubic-bezier(.2,.8,.2,1) both;
}
.table-cell:hover{ transform:translateY(-2px); }
.table-cell:active{ transform:translateY(1px) scale(0.97); box-shadow:0 1px 0 rgba(0,0,0,0.25), 0 2px 5px rgba(0,0,0,0.18); }
.table-num{ font-size:15px; font-weight:600; }
.table-bar{ width:100%; height:3px; background:var(--line); border-radius:2px; overflow:hidden; }
.table-bar-fill{ display:block; height:100%; width:var(--pct); background:var(--tier); }

.reset-link{
  background:none; border:none; color:var(--chalk-dim); font-size:12px;
  text-decoration:underline; cursor:pointer; align-self:center; padding:8px;
}

/* drill */
.drill-top{ display:flex; align-items:center; justify-content:space-between; margin-bottom:32px; }
.icon-btn{ background:var(--ink-2); border:1px solid var(--line); color:var(--chalk); border-radius:8px; padding:8px; cursor:pointer; display:flex; }
.icon-btn-sm{ padding:6px; color:var(--chalk-dim); }
.drill-top-right{ display:flex; align-items:center; gap:10px; }
.drill-progress{ font-family:'JetBrains Mono', monospace; font-size:12px; color:var(--chalk-dim); letter-spacing:0.04em; }
.drill-streak{ font-family:'JetBrains Mono', monospace; font-size:13px; display:flex; align-items:center; gap:4px; color:var(--chalk-dim); }
.streak-hot{ color:var(--brass); animation: pulseZap 0.6s ease infinite; }

.equation{ display:flex; align-items:center; justify-content:center; gap:16px; margin:24px 0 28px; perspective:600px; animation: questionIn 0.35s cubic-bezier(.2,.8,.2,1) both; }
.op{ font-family:'JetBrains Mono', monospace; font-size:32px; color:var(--brass-dim); }

.answer-box{
  min-height:96px; background:var(--ink-2); border:1px solid var(--line); border-radius:14px;
  display:flex; flex-direction:column; align-items:center; justify-content:center;
  margin-bottom:20px; padding:12px;
  box-shadow:0 6px 16px rgba(0,0,0,0.22);
  transition:background 0.2s ease, border-color 0.2s ease;
}
.answer-placeholder{ font-family:'JetBrains Mono', monospace; font-size:36px; color:var(--line); }
.answer-correct{ background:rgba(62,124,90,0.18); border-color:var(--green); cursor:pointer; animation: popCorrect 0.35s ease; }
.answer-wrong{ background:rgba(184,74,62,0.18); border-color:var(--red); cursor:pointer; animation: shakeWrong 0.4s ease; }
.answer-caption{ font-family:'JetBrains Mono', monospace; font-size:12px; color:var(--chalk-dim); margin-top:8px; }

.numpad{ display:grid; grid-template-columns:repeat(3, 1fr); gap:10px; }
.num-key{
  font-family:'JetBrains Mono', monospace; font-size:20px; background:var(--ink-2);
  border:1px solid var(--line); color:var(--chalk); border-radius:10px; padding:16px 0;
  cursor:pointer;
  box-shadow:0 4px 0 rgba(0,0,0,0.35), 0 8px 16px rgba(0,0,0,0.25);
  transform: perspective(400px) rotateX(0deg) translateY(0);
  transition:transform 0.09s ease, box-shadow 0.09s ease, background 0.15s ease;
}
.num-key:active{
  transform: perspective(400px) rotateX(14deg) translateY(3px);
  box-shadow:0 1px 0 rgba(0,0,0,0.35), 0 2px 6px rgba(0,0,0,0.25);
  background:var(--ink-3);
}
.num-key-alt{ color:var(--chalk-dim); font-size:16px; }
.num-spacer{ visibility:hidden; }
.continue-hint{
  text-align:center; font-family:'JetBrains Mono', monospace; font-size:11px;
  color:var(--chalk-dim); margin-top:14px; letter-spacing:0.04em;
}

/* summary */
.summary-title{ font-size:26px; margin:0 0 20px; }
.summary-stats{ display:flex; gap:12px; margin-bottom:20px; }
.summary-stat{ flex:1; background:var(--ink-2); border:1px solid var(--line); border-radius:10px; padding:16px 8px; text-align:center; box-shadow:0 6px 16px rgba(0,0,0,0.22); }
.streak-line{ display:flex; align-items:center; gap:6px; font-family:'JetBrains Mono', monospace; font-size:13px; color:var(--chalk-dim); margin-bottom:28px; }
.big-mono{ font-family:'JetBrains Mono', monospace; font-size:26px; font-weight:600; display:block; }

/* flip numbers */
.flip-num{ display:inline-flex; font-family:'JetBrains Mono', monospace; font-weight:600; perspective:500px; }
.flip-md{ font-size:22px; }
.flip-lg{ font-size:30px; }
.flip-xl{ font-size:56px; }
.flip-digit{ display:inline-block; animation:flipIn 0.4s cubic-bezier(.2,.8,.2,1) both; transform-origin:50% 50%; }
@keyframes flipIn{
  0%{ transform:rotateX(85deg); opacity:0; }
  55%{ transform:rotateX(-8deg); opacity:1; }
  100%{ transform:rotateX(0deg); }
}
@keyframes screenIn{
  0%{ opacity:0; transform:translateY(10px) scale(0.99); }
  100%{ opacity:1; transform:translateY(0) scale(1); }
}
@keyframes questionIn{
  0%{ opacity:0; transform:translateY(6px) rotateX(12deg) scale(0.97); }
  100%{ opacity:1; transform:translateY(0) rotateX(0deg) scale(1); }
}
@keyframes riseIn{
  0%{ opacity:0; transform:translateY(14px); }
  100%{ opacity:1; transform:translateY(0); }
}
@keyframes popCorrect{
  0%{ transform:scale(0.94); }
  55%{ transform:scale(1.04); }
  100%{ transform:scale(1); }
}
@keyframes shakeWrong{
  0%, 100%{ transform:translateX(0); }
  20%{ transform:translateX(-6px); }
  40%{ transform:translateX(6px); }
  60%{ transform:translateX(-4px); }
  80%{ transform:translateX(4px); }
}
@keyframes pulseZap{
  0%, 100%{ transform:scale(1); }
  50%{ transform:scale(1.18); }
}
@media (prefers-reduced-motion: reduce){
  .flip-digit, .screen, .equation, .answer-correct, .answer-wrong, .table-cell, .streak-hot,
  .eyebrow, .title, .subtitle, .stat-row, .cta-row, .section-label{ animation:none; }
  .btn, .num-key, .table-cell{ transition:none; }
  .num-key, .num-key:active, .btn:active, .btn:hover{ transform:none; box-shadow:none; }
}

/* overlay */
.overlay{ position:fixed; inset:0; background:rgba(0,0,0,0.6); display:flex; align-items:center; justify-content:center; padding:24px; z-index:10; }
.modal{ background:var(--ink-2); border:1px solid var(--line); border-radius:14px; padding:22px; max-width:340px; box-shadow:0 20px 40px rgba(0,0,0,0.4); }
.modal-text{ margin:0 0 18px; font-size:14px; color:var(--chalk); line-height:1.5; }
.modal-actions{ display:flex; gap:10px; justify-content:flex-end; }

:focus-visible{ outline:2px solid var(--brass); outline-offset:2px; }

@media (max-width:380px){
  .flip-xl{ font-size:44px; }
  .title{ font-size:26px; }
}
`;

/* ---------------------------------------------------------------- */
/* app                                                                */
/* ---------------------------------------------------------------- */
export default function App() {
  const [loaded, setLoaded] = useState(false);
  const [facts, setFacts] = useState(buildInitialFacts());
  const [dayStreak, setDayStreak] = useState(0);
  const [lastPracticeDate, setLastPracticeDate] = useState(null);
  const [totalSessions, setTotalSessions] = useState(0);

  const [screen, setScreen] = useState('home'); // home | drill | summary
  const [poolMode, setPoolMode] = useState('all'); // 'all' | 'weak' | number
  const [sessionKeys, setSessionKeys] = useState([]);
  const [qIndex, setQIndex] = useState(0);
  const [typed, setTyped] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [questionStart, setQuestionStart] = useState(0);
  const [sessionStats, setSessionStats] = useState({ correct: 0, times: [], mastered: 0 });
  const [inSessionStreak, setInSessionStreak] = useState(0);
  const [confirmReset, setConfirmReset] = useState(false);
  const [musicOn, setMusicOn] = useState(true);

  const advanceTimer = useRef(null);
  const musicEngine = useRef(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await window.storage.get(STORAGE_KEY, false);
        if (res && res.value && !cancelled) {
          const data = JSON.parse(res.value);
          const merged = buildInitialFacts();
          if (data.facts) {
            for (const k of Object.keys(data.facts)) {
              if (merged[k]) merged[k] = data.facts[k];
            }
          }
          setFacts(merged);
          setDayStreak(data.dayStreak || 0);
          setLastPracticeDate(data.lastPracticeDate || null);
          setTotalSessions(data.totalSessions || 0);
          setMusicOn(typeof data.musicOn === 'boolean' ? data.musicOn : true);
        }
      } catch (e) {
        // no saved progress yet, start fresh
      }
      if (!cancelled) setLoaded(true);
    })();
    return () => { cancelled = true; };
  }, []);

  const persist = useCallback((nextFacts, nextStreak, nextDate, nextSessions, nextMusicOn) => {
    const payload = {
      facts: nextFacts,
      dayStreak: nextStreak,
      lastPracticeDate: nextDate,
      totalSessions: nextSessions,
      musicOn: nextMusicOn,
    };
    window.storage.set(STORAGE_KEY, JSON.stringify(payload), false).catch(() => {});
  }, []);

  const overallLevelSum = ALL_KEYS.reduce((s, k) => s + facts[k].level, 0);
  const overallPct = Math.round((overallLevelSum / (TOTAL_FACTS * 5)) * 100);
  const masteredCount = ALL_KEYS.filter(k => facts[k].level >= 5).length;

  function tableStats(a) {
    let sum = 0;
    for (let b = MULT_MIN; b <= MULT_MAX; b++) sum += facts[factKey(a, b)].level;
    return Math.round((sum / ((MULT_MAX - MULT_MIN + 1) * 5)) * 100);
  }

  function getPool(mode) {
    if (typeof mode === 'number') {
      const keys = [];
      for (let b = MULT_MIN; b <= MULT_MAX; b++) keys.push(factKey(mode, b));
      return { keys, len: TABLE_SESSION_LEN, excludeWindow: 2 };
    }
    if (mode === 'weak') {
      let keys = ALL_KEYS.filter(k => facts[k].level <= 2);
      if (keys.length === 0) keys = ALL_KEYS.filter(k => facts[k].level <= 3);
      if (keys.length === 0) keys = ALL_KEYS;
      return { keys, len: WEAK_SESSION_LEN, excludeWindow: 4 };
    }
    return { keys: ALL_KEYS, len: ALL_SESSION_LEN, excludeWindow: 4 };
  }

  function ensureMusicEngine() {
    if (musicEngine.current) return musicEngine.current;
    try {
      const reverb = new Tone.Reverb({ decay: 6, wet: 0.5 }).toDestination();
      const masterVol = new Tone.Volume(-10).connect(reverb);
      const delay = new Tone.FeedbackDelay('8n', 0.32);
      delay.wet.value = 0.28;
      delay.connect(masterVol);

      // slow evolving minor-key drone — the "mystical" wash
      const pad = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'sine' },
        envelope: { attack: 2.2, decay: 1, sustain: 0.85, release: 4 },
      }).connect(masterVol);
      pad.volume.value = -8;

      // steady low pulse — the "competitive tension" heartbeat under the clock
      const pulse = new Tone.MembraneSynth({
        pitchDecay: 0.06,
        octaves: 3.5,
        envelope: { attack: 0.001, decay: 0.35, sustain: 0.01, release: 0.3 },
      }).connect(masterVol);
      pulse.volume.value = -6;

      // sparse high sparkle for a touch of mystery
      const sparkle = new Tone.Synth({
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.01, decay: 0.35, sustain: 0, release: 0.6 },
      }).connect(delay);
      sparkle.volume.value = -16;

      const chords = [
        ['E3', 'G3', 'B3', 'D4'],
        ['C3', 'E3', 'G3', 'B3'],
        ['A2', 'C3', 'E3', 'G3'],
        ['E3', 'G3', 'B3', 'D4'],
      ];
      let chordIdx = 0;
      const padLoop = new Tone.Loop((time) => {
        pad.triggerAttackRelease(chords[chordIdx % chords.length], '7m', time);
        chordIdx++;
      }, '8m');

      const pulseLoop = new Tone.Loop((time) => {
        pulse.triggerAttackRelease('E1', '8n', time);
      }, '2n');

      const scaleNotes = ['E3', 'F3', 'G#3', 'A3', 'B3', 'C4', 'D4', 'E4'];
      const sparkleLoop = new Tone.Loop((time) => {
        if (Math.random() < 0.3) {
          const note = scaleNotes[Math.floor(Math.random() * scaleNotes.length)];
          sparkle.triggerAttackRelease(note, '16n', time);
        }
      }, '4n');

      Tone.Transport.bpm.value = 98;
      musicEngine.current = { reverb, masterVol, delay, pad, pulse, sparkle, padLoop, pulseLoop, sparkleLoop };
    } catch (e) {
      musicEngine.current = null;
    }
    return musicEngine.current;
  }

  async function playMusic() {
    if (!musicOn) return;
    try {
      await Tone.start();
      const engine = ensureMusicEngine();
      if (!engine) return;
      engine.masterVol.mute = false;
      if (engine.padLoop.state !== 'started') {
        engine.padLoop.start(0);
        engine.pulseLoop.start(0);
        engine.sparkleLoop.start(0);
      }
      if (Tone.Transport.state !== 'started') Tone.Transport.start();
    } catch (e) {
      // audio unavailable in this environment — practice continues silently
    }
  }

  function stopMusic() {
    try {
      if (Tone.Transport.state === 'started') Tone.Transport.stop();
    } catch (e) {}
  }

  function toggleMusic() {
    const next = !musicOn;
    setMusicOn(next);
    try {
      if (musicEngine.current) musicEngine.current.masterVol.mute = !next;
      if (next && screen === 'drill') playMusic();
    } catch (e) {}
    persist(facts, dayStreak, lastPracticeDate, totalSessions, next);
  }

  useEffect(() => {
    return () => {
      try {
        stopMusic();
        if (musicEngine.current) {
          Object.keys(musicEngine.current).forEach(k => {
            const node = musicEngine.current[k];
            if (node && typeof node.dispose === 'function') node.dispose();
          });
        }
      } catch (e) {}
    };
  }, []);

  function startDrill(mode) {
    const { keys, len, excludeWindow } = getPool(mode);
    const queue = weightedSample(keys, facts, len, excludeWindow);
    setPoolMode(mode);
    setSessionKeys(queue);
    setQIndex(0);
    setTyped('');
    setFeedback(null);
    setInSessionStreak(0);
    setSessionStats({ correct: 0, times: [], mastered: 0 });
    setQuestionStart(Date.now());
    setScreen('drill');
    playMusic();
  }

  function submitAnswer() {
    if (typed === '' || feedback) return;
    const key = sessionKeys[qIndex];
    const [a, b] = keyParts(key);
    const correctAnswer = a * b;
    const userVal = parseInt(typed, 10);
    const elapsed = Date.now() - questionStart;
    const correct = userVal === correctAnswer;

    const prevLevel = facts[key].level;
    let newLevel = prevLevel;
    if (correct && elapsed < FAST_MS) newLevel = Math.min(5, prevLevel + 1);
    else if (!correct) newLevel = Math.max(0, prevLevel - 2);

    const nextFacts = { ...facts, [key]: { level: newLevel } };
    setFacts(nextFacts);

    const justMastered = newLevel === 5 && prevLevel < 5;
    setSessionStats(s => ({
      correct: s.correct + (correct ? 1 : 0),
      times: [...s.times, elapsed],
      mastered: s.mastered + (justMastered ? 1 : 0),
    }));
    setInSessionStreak(s => (correct ? s + 1 : 0));
    setFeedback({ correct, correctAnswer, elapsed });
    persist(nextFacts, dayStreak, lastPracticeDate, totalSessions, musicOn);

    advanceTimer.current = setTimeout(() => {
      advanceQuestion();
    }, correct ? 900 : 1700);
  }

  function advanceQuestion() {
    if (advanceTimer.current) { clearTimeout(advanceTimer.current); advanceTimer.current = null; }
    if (qIndex + 1 >= sessionKeys.length) {
      finishSession();
    } else {
      setQIndex(i => i + 1);
      setTyped('');
      setFeedback(null);
      setQuestionStart(Date.now());
    }
  }

  function finishSession() {
    const today = todayStr();
    let nextStreak;
    if (lastPracticeDate === today) nextStreak = dayStreak;
    else if (lastPracticeDate && daysBetween(lastPracticeDate, today) === 1) nextStreak = dayStreak + 1;
    else nextStreak = 1;
    const nextSessions = totalSessions + 1;
    setDayStreak(nextStreak);
    setLastPracticeDate(today);
    setTotalSessions(nextSessions);
    persist(facts, nextStreak, today, nextSessions, musicOn);
    stopMusic();
    setScreen('summary');
  }

  function exitDrill() {
    if (advanceTimer.current) { clearTimeout(advanceTimer.current); advanceTimer.current = null; }
    stopMusic();
    setScreen('home');
  }

  useEffect(() => {
    if (screen !== 'drill') return;
    function onKey(e) {
      if (e.key >= '0' && e.key <= '9') {
        if (!feedback) {
          const maxLen = currentAnswerLen();
          setTyped(t => (t.length < maxLen ? t + e.key : t));
        }
      } else if (e.key === 'Backspace') {
        if (!feedback) setTyped(t => t.slice(0, -1));
      } else if (e.key === 'Enter') {
        if (feedback) advanceQuestion(); else submitAnswer();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, feedback, typed, qIndex, sessionKeys, questionStart, facts, dayStreak, lastPracticeDate, totalSessions]);

  // Auto-submit the moment enough digits are in — no submit button needed.
  useEffect(() => {
    if (screen !== 'drill' || feedback) return;
    const key = sessionKeys[qIndex];
    if (!key) return;
    const [a, b] = keyParts(key);
    const maxLen = String(a * b).length;
    if (typed.length === maxLen && typed.length > 0) {
      submitAnswer();
    }
  }, [typed, qIndex, screen, feedback, sessionKeys]);

  useEffect(() => () => { if (advanceTimer.current) clearTimeout(advanceTimer.current); }, []);

  function currentAnswerLen() {
    const key = sessionKeys[qIndex];
    if (!key) return 3;
    const [a, b] = keyParts(key);
    return String(a * b).length;
  }
  function tapDigit(d) {
    if (feedback) { advanceQuestion(); return; }
    const maxLen = currentAnswerLen();
    setTyped(t => (t.length < maxLen ? t + d : t));
  }
  function tapBackspace() {
    if (feedback) return;
    setTyped(t => t.slice(0, -1));
  }

  function doReset() {
    const fresh = buildInitialFacts();
    setFacts(fresh);
    setDayStreak(0);
    setLastPracticeDate(null);
    setTotalSessions(0);
    persist(fresh, 0, null, 0, musicOn);
    setConfirmReset(false);
  }

  if (!loaded) {
    return (
      <div className="app">
        <style>{CSS}</style>
        <div className="loading">loading progress…</div>
      </div>
    );
  }

  return (
    <div className="app">
      <style>{CSS}</style>
      {screen === 'home' && (
        <HomeScreen
          overallPct={overallPct}
          masteredCount={masteredCount}
          dayStreak={dayStreak}
          tableStats={tableStats}
          onStart={() => startDrill('all')}
          onWeak={() => startDrill('weak')}
          onTable={(a) => startDrill(a)}
          onResetRequest={() => setConfirmReset(true)}
        />
      )}
      {screen === 'drill' && (
        <DrillScreen
          poolMode={poolMode}
          sessionKeys={sessionKeys}
          qIndex={qIndex}
          typed={typed}
          feedback={feedback}
          inSessionStreak={inSessionStreak}
          musicOn={musicOn}
          onToggleMusic={toggleMusic}
          onDigit={tapDigit}
          onBackspace={tapBackspace}
          onAdvance={advanceQuestion}
          onExit={exitDrill}
        />
      )}
      {screen === 'summary' && (
        <SummaryScreen
          sessionKeys={sessionKeys}
          sessionStats={sessionStats}
          dayStreak={dayStreak}
          onAgain={() => startDrill(poolMode)}
          onHome={() => setScreen('home')}
        />
      )}
      {confirmReset && (
        <div className="overlay">
          <div className="modal">
            <p className="modal-text">Reset all progress? Every table goes back to zero.</p>
            <div className="modal-actions">
              <button className="btn btn-ghost" onClick={() => setConfirmReset(false)}>Cancel</button>
              <button className="btn btn-danger" onClick={doReset}>Reset</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
