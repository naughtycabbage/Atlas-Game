import { useState, useEffect, useRef } from 'react';
import { COUNTRIES, COUNTRY_DATA, getCluesForCountry } from './data/countries.js';

const ALL_COUNTRY_NAMES = Object.keys(COUNTRY_DATA);

const CONTINENT_COLORS = {
  "Asia": "#e8a87c",
  "Europe": "#82b3d4",
  "Africa": "#f0c040",
  "North America": "#98c99e",
  "South America": "#c899c8",
  "Oceania": "#f08080",
};

function formatPopulation(n) {
  if (n >= 1000000000) return (n / 1000000000).toFixed(1) + "B";
  if (n >= 1000000) return Math.round(n / 1000000) + "M";
  if (n >= 1000) return Math.round(n / 1000) + "K";
  return n.toString();
}

function formatArea(n) {
  if (!n || n <= 0) return null;
  if (n >= 1000000) return (n / 1000000).toFixed(1) + "M mi²";
  if (n >= 1000) return Math.round(n / 1000) + "K mi²";
  return Math.round(n) + " mi²";
}

function getAreaSquare(guessArea, targetArea) {
  if (!guessArea || !targetArea || guessArea <= 0 || targetArea <= 0) return '🟥';
  if (guessArea === targetArea) return '🟩';
  const pctDiff = Math.abs(guessArea - targetArea) / targetArea;
  return pctDiff <= 0.20 ? '🟨' : '🟥';
}

function getGameId(date) {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

function getCountryForDate(date) {
  const gameId = getGameId(date);
  return COUNTRIES[gameId % COUNTRIES.length];
}

function getTodayGameId() {
  return getGameId(new Date());
}

function formatDate(date) {
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// Local storage helpers
function loadGameState(gameId) {
  const key = `atlas_${gameId}`;
  const saved = localStorage.getItem(key);
  return saved ? JSON.parse(saved) : null;
}

function saveGameState(gameId, state) {
  const key = `atlas_${gameId}`;
  localStorage.setItem(key, JSON.stringify(state));
}

function loadStats() {
  const saved = localStorage.getItem('atlas_stats');
  return saved ? JSON.parse(saved) : {
    gamesPlayed: 0,
    gamesWon: 0,
    currentStreak: 0,
    maxStreak: 0,
    guessDistribution: [0, 0, 0, 0, 0, 0],
    lastPlayedGameId: null,
  };
}

function saveStats(stats) {
  localStorage.setItem('atlas_stats', JSON.stringify(stats));
}

function generateShareText(target, guesses, won, gameId) {
  const guessCount = won ? guesses.length : 'X';
  const targetData = COUNTRY_DATA[target.name];

  const rows = guesses.map(guessName => {
    const data = COUNTRY_DATA[guessName];

    // Square 1: Continent
    const continentSquare = data && data.continent === target.continent ? '🟩' : '🟥';

    // Square 2: Population (within 10M tolerance)
    let populationSquare = '🟥';
    if (data) {
      const diff = Math.abs(data.population - target.population);
      if (diff === 0) populationSquare = '🟩';
      else if (diff <= 10000000) populationSquare = '🟨';
    }

    // Square 3: Area (within 20% tolerance)
    const areaSquare = getAreaSquare(data?.area, targetData?.area);

    // Square 4: Country
    const countrySquare = guessName.toLowerCase() === target.name.toLowerCase() ? '🟩' : '🟥';

    return continentSquare + populationSquare + areaSquare + countrySquare;
  }).join('\n');

  return `ATLAS #${gameId % 1000}\n${guessCount}/6\n\n🌍👤📐🚩\n${rows}\n\natlas.game`;
}

function Atlas() {
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [gameId, setGameId] = useState(() => getGameId(new Date()));
  const [target, setTarget] = useState(() => getCountryForDate(new Date()));
  const [guesses, setGuesses] = useState([]);
  const [input, setInput] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [revealedClues, setRevealedClues] = useState(1);
  const [gameOver, setGameOver] = useState(false);
  const [won, setWon] = useState(false);
  const [shakeInput, setShakeInput] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [stats, setStats] = useState(loadStats);
  const [practiceMode, setPracticeMode] = useState(false);
  const [practiceCountry, setPracticeCountry] = useState(null);
  const [practiceContinent, setPracticeContinent] = useState(null);
  const inputRef = useRef(null);

  const maxGuesses = 6;
  const isToday = gameId === getTodayGameId();

  // Initialize practice country
  useEffect(() => {
    if (practiceMode && !practiceCountry) {
      const pool = practiceContinent
        ? COUNTRIES.filter(c => c.continent === practiceContinent)
        : COUNTRIES;
      const randomIndex = Math.floor(Math.random() * pool.length);
      setPracticeCountry(pool[randomIndex] || COUNTRIES[0]);
    }
  }, [practiceMode, practiceCountry, practiceContinent]);

  // Use practice country or daily country
  const activeTarget = practiceMode ? practiceCountry : target;

  // Load saved game state on mount or date change (only for daily mode)
  useEffect(() => {
    if (practiceMode) return; // Skip loading for practice mode

    const newGameId = getGameId(selectedDate);
    setGameId(newGameId);
    const newTarget = getCountryForDate(selectedDate);
    setTarget(newTarget);

    const savedState = loadGameState(newGameId);
    if (savedState) {
      setGuesses(savedState.guesses);
      setRevealedClues(savedState.revealedClues);
      setGameOver(savedState.gameOver);
      setWon(savedState.won);
    } else {
      setGuesses([]);
      setRevealedClues(1);
      setGameOver(false);
      setWon(false);
    }
  }, [selectedDate, practiceMode]);

  // Save game state whenever it changes (only for daily mode)
  useEffect(() => {
    if (practiceMode) return; // Don't save practice games
    if (guesses.length > 0 || gameOver) {
      saveGameState(gameId, { guesses, revealedClues, gameOver, won });
    }
  }, [guesses, revealedClues, gameOver, won, gameId, practiceMode]);

  // Update stats when game ends (only for daily mode)
  useEffect(() => {
    if (practiceMode) return; // Don't track stats for practice games
    if (gameOver && stats.lastPlayedGameId !== gameId) {
      const newStats = { ...stats };
      newStats.gamesPlayed += 1;
      newStats.lastPlayedGameId = gameId;
      
      if (won) {
        newStats.gamesWon += 1;
        newStats.guessDistribution[guesses.length - 1] += 1;
        
        // Update streak
        const yesterday = new Date(selectedDate);
        yesterday.setDate(yesterday.getDate() - 1);
        const yesterdayId = getGameId(yesterday);
        
        if (stats.lastPlayedGameId === yesterdayId) {
          newStats.currentStreak += 1;
        } else if (stats.lastPlayedGameId === null || isToday) {
          newStats.currentStreak = 1;
        }
        
        newStats.maxStreak = Math.max(newStats.maxStreak, newStats.currentStreak);
      } else {
        newStats.currentStreak = 0;
      }
      
      setStats(newStats);
      saveStats(newStats);
    }
  }, [gameOver, won, gameId, stats, guesses.length, selectedDate, isToday, practiceMode]);

  useEffect(() => {
    if (input.trim().length < 2) { setSuggestions([]); return; }
    const q = input.toLowerCase();
    setSuggestions(ALL_COUNTRY_NAMES.filter(c => c.toLowerCase().includes(q)).slice(0, 6));
  }, [input]);

  function handleGuess(countryName) {
    if (gameOver || !activeTarget) return;
    const name = countryName || input.trim();
    if (!name) return;
    if (!ALL_COUNTRY_NAMES.includes(name) && name !== activeTarget.name) {
      setShakeInput(true);
      setTimeout(() => setShakeInput(false), 500);
      return;
    }

    const newGuesses = [...guesses, name];
    setGuesses(newGuesses);
    setInput("");
    setSuggestions([]);

    if (name.toLowerCase() === activeTarget.name.toLowerCase()) {
      setWon(true);
      setGameOver(true);
      setShowShare(true);
      setRevealedClues(activeTarget.clues.length);
      return;
    }

    const newRevealed = Math.min(revealedClues + 1, activeTarget.clues.length);
    setRevealedClues(newRevealed);

    if (newGuesses.length >= maxGuesses) {
      setGameOver(true);
      setShowShare(true);
    }
  }

  function handleShare() {
    if (practiceMode) return; // Don't share practice games
    const text = generateShareText(activeTarget, guesses, won, gameId);
    if (navigator.share) {
      navigator.share({ text });
    } else {
      navigator.clipboard.writeText(text);
      // Visual feedback
      const button = document.activeElement;
      if (button) {
        const originalText = button.textContent;
        button.textContent = 'Copied! ✓';
        setTimeout(() => {
          button.textContent = originalText;
        }, 2000);
      }
    }
  }

  function startPracticeMode() {
    setPracticeMode(true);
    setGuesses([]);
    setRevealedClues(1);
    setGameOver(false);
    setWon(false);
    setShowShare(false);
    setPracticeCountry(null); // Will trigger random selection via useEffect
  }

  function startNewPractice(continent) {
    const activeContinent = continent !== undefined ? continent : practiceContinent;
    setGuesses([]);
    setRevealedClues(1);
    setGameOver(false);
    setWon(false);
    setShowShare(false);
    const pool = activeContinent
      ? COUNTRIES.filter(c => c.continent === activeContinent)
      : COUNTRIES;
    const randomIndex = Math.floor(Math.random() * pool.length);
    setPracticeCountry(pool[randomIndex] || COUNTRIES[0]);
  }

  function selectPracticeContinent(continent) {
    setPracticeContinent(continent);
    startNewPractice(continent);
  }

  function exitPracticeMode() {
    setPracticeMode(false);
    setPracticeCountry(null);
    setPracticeContinent(null);
    setGuesses([]);
    setRevealedClues(1);
    setGameOver(false);
    setWon(false);
    setShowShare(false);
    setSelectedDate(new Date()); // Reset to today
  }

  function getGuessData(guessName) {
    if (!activeTarget) return { continentMatch: false, data: null, popHint: "unknown", areaHint: "unknown", regionMatch: false };
    const data = COUNTRY_DATA[guessName];
    const targetData = COUNTRY_DATA[activeTarget.name];
    const continentMatch = data && data.continent === activeTarget.continent;
    const regionMatch = !!(data && targetData && data.region && targetData.region && data.region === targetData.region);

    let popHint = "unknown";
    if (data) {
      if (data.population < activeTarget.population) popHint = "higher";
      else if (data.population > activeTarget.population) popHint = "lower";
      else popHint = "same";
    }

    let areaHint = "unknown";
    if (data && data.area > 0 && targetData && targetData.area > 0) {
      if (data.area < targetData.area) areaHint = "larger";
      else if (data.area > targetData.area) areaHint = "smaller";
      else areaHint = "same";
    }

    return { continentMatch, data, popHint, areaHint, regionMatch };
  }

  if (!activeTarget) return null;

  const cluesVisible = Array.from({ length: revealedClues }, (_, i) => activeTarget.clues[i]);

  return (
    <div style={{
      minHeight: "100vh",
      background: "#1a2820",
      fontFamily: "'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif",
      color: "#f5f0e8",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      padding: "0 16px 20px",
      position: "relative",
      overflow: "hidden",
    }}>
      {/* Background texture */}
      <div style={{
        position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
        backgroundImage: `radial-gradient(ellipse at 20% 20%, rgba(139,101,59,0.12) 0%, transparent 60%),
          radial-gradient(ellipse at 80% 80%, rgba(59,101,139,0.12) 0%, transparent 60%)`,
        pointerEvents: "none", zIndex: 0,
      }} />

      {/* Header */}
      <div style={{
        width: "100%", maxWidth: 680, textAlign: "center",
        padding: "12px 0 10px", position: "relative", zIndex: 1,
        borderBottom: "1px solid rgba(255,255,255,0.2)",
        marginBottom: 12,
      }}>
        {/* 3-col grid so ATLAS is always perfectly centered */}
        <div style={{
          display: "grid", gridTemplateColumns: "1fr auto 1fr",
          alignItems: "center", paddingLeft: 8, paddingRight: 8,
        }}>
          <div>
            <button
              onClick={practiceMode ? exitPracticeMode : startPracticeMode}
              style={{
                background: practiceMode ? "#b8965e" : "rgba(184,150,94,0.2)",
                border: `1px solid ${practiceMode ? "#b8965e" : "rgba(184,150,94,0.5)"}`,
                borderRadius: 6,
                color: practiceMode ? "#1a2820" : "#b8965e",
                fontSize: 12,
                padding: "5px 10px",
                cursor: "pointer",
                fontFamily: "inherit",
                fontWeight: 600,
                letterSpacing: "0.05em",
                transition: "all 0.2s",
              }}
            >
              {practiceMode ? "Exit Practice" : "Practice"}
            </button>
          </div>
          <h1 style={{
            margin: 0, fontSize: "clamp(20px, 4vw, 28px)",
            fontWeight: 400, letterSpacing: "0.1em",
            color: "#f5f0e8",
            textShadow: "0 0 40px rgba(184,150,94,0.4)",
          }}>
            ATLAS
          </h1>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button
              onClick={() => setShowStats(true)}
              style={{
                background: "none", border: "none", color: "#b8965e",
                fontSize: 20, cursor: "pointer", padding: 4,
              }}
              title="Statistics"
            >
              📊
            </button>
          </div>
        </div>
        <div style={{
          fontSize: 10, letterSpacing: "0.15em", textTransform: "uppercase",
          color: practiceMode ? "#c8a66e" : "#8a9d82", marginTop: 3,
        }}>
          {practiceMode ? "Practice Mode · Stats not tracked" : (isToday ? "Daily Challenge" : formatDate(selectedDate))}
        </div>

        {/* Continent filter pills — practice mode only */}
        {practiceMode && (
          <div style={{
            display: "flex", flexWrap: "wrap", gap: 6,
            justifyContent: "center", marginTop: 10,
          }}>
            {[null, "Africa", "Asia", "Europe", "North America", "Oceania", "South America"].map(c => {
              const isActive = practiceContinent === c;
              return (
                <button
                  key={c ?? "all"}
                  onClick={() => selectPracticeContinent(c)}
                  style={{
                    background: isActive ? "#b8965e" : "rgba(184,150,94,0.12)",
                    border: `1px solid ${isActive ? "#b8965e" : "rgba(184,150,94,0.35)"}`,
                    borderRadius: 20,
                    color: isActive ? "#1a2820" : "#b8965e",
                    fontSize: 11,
                    padding: "3px 10px",
                    cursor: "pointer",
                    fontFamily: "inherit",
                    fontWeight: isActive ? 700 : 500,
                    letterSpacing: "0.04em",
                    transition: "all 0.15s",
                  }}
                >
                  {c ?? "All"}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div style={{ width: "100%", maxWidth: 680, position: "relative", zIndex: 1 }}>


        {/* Clues */}
        <div style={{ marginBottom: 12 }}>
          {cluesVisible.map((clue, i) => (
            <div key={i} style={{
              background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.18)",
              borderLeft: `3px solid ${i === 0 ? "#b8965e" : i < 3 ? "#7fa87a" : "#6a9bc0"}`,
              borderRadius: 6, padding: "9px 14px",
              marginBottom: 6,
              animation: "fadeSlideIn 0.4s ease forwards",
              animationDelay: `${i * 0.05}s`,
              opacity: 0,
            }}>
              <div style={{
                fontSize: 9, letterSpacing: "0.2em", textTransform: "uppercase",
                color: "#b8965e", marginBottom: 3, fontFamily: "Georgia, serif",
              }}>
                Clue {i + 1}
              </div>
              <div style={{ fontSize: 14, lineHeight: 1.5, color: "#e8dfd0" }}>
                {clue}
              </div>
            </div>
          ))}

          {/* Locked clues */}
          {Array.from({ length: Math.max(0, activeTarget.clues.length - revealedClues) }, (_, i) => (
            <div key={`locked-${i}`} style={{
              background: "rgba(255,255,255,0.03)",
              border: "1px solid rgba(255,255,255,0.1)",
              borderRadius: 6, padding: "8px 14px",
              marginBottom: 6, display: "flex", alignItems: "center", gap: 10,
            }}>
              <div style={{ fontSize: 14, opacity: 0.4 }}>🔒</div>
              <div style={{ fontSize: 12, color: "#708070", fontStyle: "italic" }}>
                Clue {revealedClues + i + 1} — revealed after next wrong guess
              </div>
            </div>
          ))}
        </div>

        {/* Wrong guess feedback */}
        {guesses.filter(g => g.toLowerCase() !== activeTarget.name.toLowerCase()).length > 0 && (
          <div style={{ marginBottom: 12 }}>
            <div style={{
              fontSize: 10, letterSpacing: "0.25em", textTransform: "uppercase",
              color: "#8a9d82", marginBottom: 6,
            }}>
              Previous Guesses
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              {guesses
                .filter(g => g.toLowerCase() !== activeTarget.name.toLowerCase())
                .map((g, i) => {
                  const { continentMatch, data, popHint, areaHint, regionMatch } = getGuessData(g);
                  return (
                    <div key={i} style={{
                      display: "grid",
                      gridTemplateColumns: "1fr auto auto auto auto",
                      gap: 6, alignItems: "center",
                      background: "rgba(255,255,255,0.05)",
                      border: "1px solid rgba(255,255,255,0.12)",
                      borderRadius: 6, padding: "7px 12px",
                    }}>
                      <div style={{ fontSize: 15, color: "#e0d0ba" }}>{g}</div>
                      <div style={{
                        fontSize: 12, padding: "3px 10px", borderRadius: 20,
                        background: continentMatch ? "rgba(127,168,122,0.3)" : "rgba(200,100,100,0.25)",
                        border: `1px solid ${continentMatch ? "rgba(127,168,122,0.6)" : "rgba(200,100,100,0.5)"}`,
                        color: continentMatch ? "#a0d098" : "#e89090",
                        whiteSpace: "nowrap",
                      }}>
                        {continentMatch ? "✓ " : "✗ "}
                        {data ? data.continent : "Unknown"}
                      </div>
                      <div style={{
                        fontSize: 12, padding: "3px 10px", borderRadius: 20,
                        background: regionMatch ? "rgba(127,168,122,0.3)" : "rgba(200,100,100,0.25)",
                        border: `1px solid ${regionMatch ? "rgba(127,168,122,0.6)" : "rgba(200,100,100,0.5)"}`,
                        color: regionMatch ? "#a0d098" : "#e89090",
                        whiteSpace: "nowrap",
                      }}>
                        {regionMatch ? "✓ " : "✗ "}
                        {data?.region || "Unknown"}
                      </div>
                      <div style={{
                        fontSize: 12, padding: "3px 10px", borderRadius: 20,
                        background: "rgba(255,255,255,0.08)",
                        border: "1px solid rgba(255,255,255,0.2)",
                        color: "#c8b8a0",
                        whiteSpace: "nowrap",
                      }}>
                        {popHint === "higher" && "↑ Pop. higher"}
                        {popHint === "lower" && "↓ Pop. lower"}
                        {popHint === "same" && "= Pop. same"}
                        {popHint === "unknown" && "Pop. unknown"}
                      </div>
                      <div style={{
                        fontSize: 12, padding: "3px 10px", borderRadius: 20,
                        background: "rgba(255,255,255,0.08)",
                        border: "1px solid rgba(255,255,255,0.2)",
                        color: "#c8b8a0",
                        whiteSpace: "nowrap",
                      }}>
                        {areaHint === "larger" && "↑ Area larger"}
                        {areaHint === "smaller" && "↓ Area smaller"}
                        {areaHint === "same" && "= Area same"}
                        {areaHint === "unknown" && "Area unknown"}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {/* Game over */}
        {gameOver && (
          <div style={{
            textAlign: "center",
            background: won ? "rgba(127,168,122,0.15)" : "rgba(200,100,100,0.15)",
            border: `1px solid ${won ? "rgba(127,168,122,0.4)" : "rgba(200,100,100,0.4)"}`,
            borderRadius: 10, padding: "14px 20px", marginBottom: 12,
            animation: "fadeSlideIn 0.5s ease forwards",
          }}>
            <div style={{ fontSize: 24, marginBottom: 4 }}>
              {won ? "🌍" : "🗺️"}
            </div>
            <div style={{
              fontSize: won ? 20 : 16,
              color: won ? "#a0d098" : "#e89090",
              fontWeight: won ? 600 : 400,
              marginBottom: 4,
            }}>
              {won
                ? `${guesses.length === 1 ? "Perfect!" : guesses.length <= 2 ? "Brilliant!" : guesses.length <= 4 ? "Well done!" : "Got it!"}`
                : "Better luck next time"}
            </div>
            <div style={{ fontSize: 22, letterSpacing: "0.05em", color: "#f5f0e8", marginBottom: 4 }}>
              {activeTarget.name}
            </div>
            <div style={{ fontSize: 12, color: "#b0c4a8" }}>
              {activeTarget.continent} · Pop. {formatPopulation(activeTarget.population)}
              {formatArea(COUNTRY_DATA[activeTarget.name]?.area) && ` · ${formatArea(COUNTRY_DATA[activeTarget.name]?.area)}`}
            </div>
            {won && !practiceMode && (
              <div style={{ fontSize: 13, color: "#b8965e", marginTop: 6 }}>
                Solved in {guesses.length} {guesses.length === 1 ? "guess" : "guesses"}
              </div>
            )}
            
            {/* Share Preview - only for daily mode */}
            {!practiceMode && (
              <>
                <div style={{
                  marginTop: 10,
                  background: "rgba(0,0,0,0.2)",
                  borderRadius: 6,
                  padding: 10,
                  fontSize: 13,
                  fontFamily: "monospace",
                  color: "#e8dfd0",
                  textAlign: "left",
                  border: "1px solid rgba(255,255,255,0.1)",
                }}>
                  <div style={{ marginBottom: 2, fontSize: 12 }}>
                    ATLAS #{gameId % 1000}
                  </div>
                  <div style={{ marginBottom: 6, fontSize: 12 }}>
                    {won ? guesses.length : 'X'}/6
                  </div>
                  <div style={{ marginBottom: 4, fontSize: 13, letterSpacing: "0.05em" }}>
                    🌍👤📐🚩
                  </div>
                  {guesses.map((guessName, idx) => {
                    const data = COUNTRY_DATA[guessName];
                    const targetData = COUNTRY_DATA[activeTarget.name];
                    const continentSquare = data && data.continent === activeTarget.continent ? '🟩' : '🟥';
                    let populationSquare = '🟥';
                    if (data) {
                      const diff = Math.abs(data.population - activeTarget.population);
                      if (diff === 0) populationSquare = '🟩';
                      else if (diff <= 10000000) populationSquare = '🟨';
                    }
                    const areaSquare = getAreaSquare(data?.area, targetData?.area);
                    const countrySquare = guessName.toLowerCase() === activeTarget.name.toLowerCase() ? '🟩' : '🟥';
                    return (
                      <div key={idx} style={{ marginBottom: 2 }}>
                        {continentSquare}{populationSquare}{areaSquare}{countrySquare}
                      </div>
                    );
                  })}
                </div>
                <div style={{
                  fontSize: 11,
                  color: "#8a9d82",
                  marginTop: 8,
                  letterSpacing: "0.03em",
                }}>
                  🌍 Continent · 👤 Population · 📐 Area · 🚩 Country
                </div>
            
                <button
                  onClick={handleShare}
                  style={{
                    marginTop: 10,
                    background: "#b8965e",
                    border: "none",
                    borderRadius: 6,
                    color: "#1a2820",
                    fontSize: 15,
                    padding: "12px 32px",
                    cursor: "pointer",
                    fontFamily: "inherit",
                    letterSpacing: "0.05em",
                    fontWeight: 600,
                    transition: "background 0.2s",
                  }}
                  onMouseEnter={e => e.target.style.background = "#c8a66e"}
                  onMouseLeave={e => e.target.style.background = "#b8965e"}
                >
                  Share Results 📋
                </button>
              </>
            )}

            {/* Practice mode controls */}
            {practiceMode && (
              <button
                onClick={startNewPractice}
                style={{
                  marginTop: 16,
                  background: "#b8965e",
                  border: "none",
                  borderRadius: 6,
                  color: "#1a2820",
                  fontSize: 15,
                  padding: "12px 32px",
                  cursor: "pointer",
                  fontFamily: "inherit",
                  letterSpacing: "0.05em",
                  fontWeight: 600,
                  transition: "background 0.2s",
                }}
                onMouseEnter={e => e.target.style.background = "#c8a66e"}
                onMouseLeave={e => e.target.style.background = "#b8965e"}
              >
                New Practice Game 🔄
              </button>
            )}
            <a
              href={`https://en.wikipedia.org/wiki/${activeTarget.name.replace(/ /g, '_')}`}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: "block",
                marginTop: 14,
                fontSize: 13,
                color: "#b8965e",
                textDecoration: "none",
                borderBottom: "1px solid rgba(184,150,94,0.4)",
                width: "fit-content",
                margin: "14px auto 0",
              }}
            >
              Learn More →
            </a>
          </div>
        )}

        {/* Input */}
        {!gameOver && (
          <div style={{ position: "relative" }}>
            <div style={{
              display: "flex", gap: 10, marginBottom: 6,
              animation: shakeInput ? "shake 0.4s ease" : "none",
            }}>
              <input
                ref={inputRef}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter") {
                    if (suggestions.length > 0 && !ALL_COUNTRY_NAMES.find(c => c.toLowerCase() === input.toLowerCase())) {
                      handleGuess(suggestions[0]);
                    } else {
                      handleGuess();
                    }
                  }
                  if (e.key === "Escape") setSuggestions([]);
                }}
                placeholder="Enter a country name…"
                style={{
                  flex: 1,
                  background: "rgba(255,255,255,0.08)",
                  border: "1px solid rgba(255,255,255,0.25)",
                  borderRadius: 6,
                  color: "#f5f0e8",
                  fontSize: 16,
                  padding: "13px 18px",
                  outline: "none",
                  fontFamily: "inherit",
                  transition: "border-color 0.2s",
                }}
                onFocus={e => e.target.style.borderColor = "rgba(184,150,94,0.7)"}
                onBlur={e => e.target.style.borderColor = "rgba(255,255,255,0.25)"}
              />
              <button
                onClick={() => handleGuess()}
                style={{
                  background: "#b8965e",
                  border: "none", borderRadius: 6,
                  color: "#1a2820", fontSize: 15,
                  padding: "13px 24px",
                  cursor: "pointer",
                  fontFamily: "inherit",
                  letterSpacing: "0.05em",
                  fontWeight: 600,
                  transition: "background 0.2s, transform 0.1s",
                }}
                onMouseEnter={e => e.target.style.background = "#c8a66e"}
                onMouseLeave={e => e.target.style.background = "#b8965e"}
                onMouseDown={e => e.target.style.transform = "scale(0.97)"}
                onMouseUp={e => e.target.style.transform = "scale(1)"}
              >
                Guess
              </button>
            </div>

            {/* Suggestions */}
            {suggestions.length > 0 && (
              <div style={{
                position: "absolute", top: "100%", left: 0,
                right: 80, // leave room for button
                background: "#243830",
                border: "1px solid rgba(255,255,255,0.2)",
                borderRadius: 6, zIndex: 10,
                boxShadow: "0 8px 24px rgba(0,0,0,0.5)",
                overflow: "hidden",
                maxHeight: 300,
                overflowY: "auto",
                overflowX: "hidden",
              }}>
                {suggestions.map((s, i) => (
                  <div
                    key={i}
                    onClick={() => handleGuess(s)}
                    style={{
                      padding: "11px 18px",
                      fontSize: 15,
                      cursor: "pointer",
                      borderBottom: i < suggestions.length - 1 ? "1px solid rgba(255,255,255,0.1)" : "none",
                      transition: "background 0.15s",
                      color: "#e8dfd0",
                    }}
                    onMouseEnter={e => e.currentTarget.style.background = "rgba(184,150,94,0.25)"}
                    onMouseLeave={e => e.currentTarget.style.background = "transparent"}
                  >
                    {s}
                  </div>
                ))}
              </div>
            )}

            {/* Guess counter */}
            <div style={{
              display: "flex", gap: 6, justifyContent: "center", marginTop: 14,
            }}>
              {Array.from({ length: maxGuesses }, (_, i) => (
                <div key={i} style={{
                  width: 10, height: 10, borderRadius: "50%",
                  background: i < guesses.length
                    ? "rgba(200,100,100,0.8)"
                    : "rgba(255,255,255,0.15)",
                  border: `1px solid ${i < guesses.length ? "rgba(200,100,100,0.7)" : "rgba(255,255,255,0.25)"}`,
                  transition: "all 0.3s",
                }} />
              ))}
            </div>
            <div style={{
              textAlign: "center", fontSize: 12,
              color: "#708070", marginTop: 6, letterSpacing: "0.05em",
            }}>
              {maxGuesses - guesses.length} guess{maxGuesses - guesses.length !== 1 ? "es" : ""} remaining
            </div>
          </div>
        )}
      </div>

      {/* Stats Modal */}
      {showStats && (
        <div style={{
          position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
          background: "rgba(0,0,0,0.8)", display: "flex",
          alignItems: "center", justifyContent: "center",
          zIndex: 1000, padding: 16,
          animation: "fadeIn 0.2s ease",
        }} onClick={() => setShowStats(false)}>
          <div style={{
            background: "#243830", borderRadius: 12,
            padding: 32, maxWidth: 500, width: "100%",
            border: "1px solid rgba(255,255,255,0.2)",
          }} onClick={e => e.stopPropagation()}>
            <div style={{
              display: "flex", justifyContent: "space-between",
              alignItems: "center", marginBottom: 24,
            }}>
              <h2 style={{
                margin: 0, fontSize: 24, color: "#f5f0e8",
                letterSpacing: "0.05em",
              }}>
                Statistics
              </h2>
              <button
                onClick={() => setShowStats(false)}
                style={{
                  background: "none", border: "none",
                  color: "#b8965e", fontSize: 28,
                  cursor: "pointer", padding: 0,
                }}
              >
                ×
              </button>
            </div>

            <div style={{
              fontSize: 11, color: "#8a9d82", marginBottom: 16,
              textAlign: "center", fontStyle: "italic",
            }}>
              Daily games only · Practice mode not tracked
            </div>

            {/* Stats Grid */}
            <div style={{
              display: "grid", gridTemplateColumns: "repeat(4, 1fr)",
              gap: 16, marginBottom: 32,
            }}>
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: 32, fontWeight: 600, color: "#f5f0e8" }}>
                  {stats.gamesPlayed}
                </div>
                <div style={{ fontSize: 11, color: "#8a9d82", textTransform: "uppercase", letterSpacing: "0.1em" }}>
                  Played
                </div>
              </div>
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: 32, fontWeight: 600, color: "#f5f0e8" }}>
                  {stats.gamesPlayed > 0 ? Math.round((stats.gamesWon / stats.gamesPlayed) * 100) : 0}
                </div>
                <div style={{ fontSize: 11, color: "#8a9d82", textTransform: "uppercase", letterSpacing: "0.1em" }}>
                  Win %
                </div>
              </div>
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: 32, fontWeight: 600, color: "#f5f0e8" }}>
                  {stats.currentStreak}
                </div>
                <div style={{ fontSize: 11, color: "#8a9d82", textTransform: "uppercase", letterSpacing: "0.1em" }}>
                  Current
                </div>
              </div>
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: 32, fontWeight: 600, color: "#f5f0e8" }}>
                  {stats.maxStreak}
                </div>
                <div style={{ fontSize: 11, color: "#8a9d82", textTransform: "uppercase", letterSpacing: "0.1em" }}>
                  Max Streak
                </div>
              </div>
            </div>

            {/* Guess Distribution */}
            <div style={{ marginBottom: 24 }}>
              <div style={{
                fontSize: 13, color: "#b8965e", marginBottom: 16,
                textTransform: "uppercase", letterSpacing: "0.15em",
              }}>
                Guess Distribution
              </div>
              {stats.guessDistribution.map((count, i) => {
                const maxCount = Math.max(...stats.guessDistribution, 1);
                const percentage = (count / maxCount) * 100;
                return (
                  <div key={i} style={{
                    display: "flex", alignItems: "center", gap: 8, marginBottom: 6,
                  }}>
                    <div style={{ fontSize: 14, color: "#8a9d82", width: 12 }}>
                      {i + 1}
                    </div>
                    <div style={{
                      flex: 1, height: 24, background: "rgba(127,168,122,0.3)",
                      borderRadius: 4, position: "relative", overflow: "hidden",
                      border: "1px solid rgba(127,168,122,0.5)",
                    }}>
                      <div style={{
                        position: "absolute", left: 0, top: 0, bottom: 0,
                        background: "rgba(127,168,122,0.6)",
                        width: `${Math.max(percentage, 8)}%`,
                        transition: "width 0.3s",
                        display: "flex", alignItems: "center", justifyContent: "flex-end",
                        paddingRight: 8,
                      }}>
                        <span style={{ fontSize: 12, color: "#f5f0e8", fontWeight: 600 }}>
                          {count}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Share Legend */}
            <div style={{
              background: "rgba(255,255,255,0.05)",
              border: "1px solid rgba(255,255,255,0.15)",
              borderRadius: 8,
              padding: 16,
            }}>
              <div style={{
                fontSize: 11, color: "#b8965e", marginBottom: 12,
                textTransform: "uppercase", letterSpacing: "0.15em",
              }}>
                Share Format Guide
              </div>
              <div style={{ fontSize: 13, color: "#e8dfd0", lineHeight: 1.6 }}>
                <div style={{ marginBottom: 8 }}>Each guess shows 4 squares:</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6, marginLeft: 8 }}>
                  <div>🌍 🟩🟥 — Continent (correct / wrong)</div>
                  <div>👤 🟩🟨🟥 — Population (exact / ±10M / off)</div>
                  <div>📐 🟩🟨🟥 — Area (exact / ±20% / off)</div>
                  <div>🚩 🟩🟥 — Country (correct / wrong)</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <style>{`
        @keyframes fadeSlideIn {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          20% { transform: translateX(-8px); }
          40% { transform: translateX(8px); }
          60% { transform: translateX(-6px); }
          80% { transform: translateX(6px); }
        }
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        input::placeholder { color: rgba(255,255,255,0.35); }
        * { box-sizing: border-box; }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: rgba(184,150,94,0.5); border-radius: 2px; }
      `}</style>
    </div>
  );
}
export default Atlas;
