const POKEAPI = "https://pokeapi.co/api/v2";
const BASE_STAT_CAP = 255;

// Regulation F extras + banned (same as your backend version)
const REG_F_EXTRAS = new Set([
  "raikou","entei","suicune",
  "regirock","regice","registeel",
  "latias","latios",
  "regigigas",
  "cobalion","terrakion","virizion",
]);

const REG_F_BANNED_SPECIES = new Set([
  "mewtwo","mew","lugia","ho-oh","kyogre","groudon",
  "rayquaza","jirachi","deoxys",
  "dialga","palkia","giratina",
  "phione","manaphy","darkrai","shaymin","arceus",
  "reshiram","zekrom","kyurem",
  "keldeo","meloetta","diancie","hoopa","volcanion",
  "cosmog","cosmoem","solgaleo","lunala","necrozma",
  "magearna","zacian","zamazenta","eternatus",
  "zarude","calyrex",
  "koraidon","miraidon","terapagos",
]);

const POKEDEX_KEYS = ["paldea", "kitakami", "blueberry"];
const SV_VERSIONS = new Set(["scarlet", "violet"]);

const STAT_LABELS = {
  hp: "HP",
  attack: "Atk",
  defense: "Def",
  "special-attack": "SpA",
  "special-defense": "SpD",
  speed: "Spe",
};

const el = (id) => document.getElementById(id);

let pool = [];
let current = null;

const cache = {
  abilityDesc: new Map(),   // abilityName -> desc
  isInSV: new Map(),        // pokemonName -> true/false
  pokemon: new Map(),       // pokemonName -> json
  species: new Map(),       // speciesName -> json
};

function setError(msg) { el("error").textContent = msg || ""; }
function setLoading(on, text = "Loading…") {
  el("loadingText").textContent = text;
  el("loadingOverlay").classList.toggle("hidden", !on);
  el("nextBtn").disabled = on;
  // showBtn stays enabled only if we already have a current mon and not loading
  el("showBtn").disabled = on || !current;
}
function hideDetails() {
  el("details").classList.add("hidden");
  el("showBtn").disabled = false;
  setError("");
  closeAllAbilityTips();
}
function showDetails() {
  el("details").classList.remove("hidden");
  el("showBtn").disabled = true;
}

function closeAllAbilityTips() {
  document.querySelectorAll(".pill.tip.open").forEach((x) => x.classList.remove("open"));
}

document.addEventListener("click", (e) => {
  const t = e.target;
  if (!(t instanceof Element)) return;
  if (!t.classList.contains("tip")) closeAllAbilityTips();
});

async function fetchJson(url) {
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  return await r.json();
}

async function getPokemon(name) {
  if (cache.pokemon.has(name)) return cache.pokemon.get(name);
  const j = await fetchJson(`${POKEAPI}/pokemon/${name}`);
  cache.pokemon.set(name, j);
  return j;
}

async function getSpecies(name) {
  if (cache.species.has(name)) return cache.species.get(name);
  const j = await fetchJson(`${POKEAPI}/pokemon-species/${name}`);
  cache.species.set(name, j);
  return j;
}

async function getAbilityDesc(name) {
  if (cache.abilityDesc.has(name)) return cache.abilityDesc.get(name);

  const j = await fetchJson(`${POKEAPI}/ability/${name}`);

  let desc = "";
  if (Array.isArray(j.effect_entries)) {
    const en = j.effect_entries.find((x) => x?.language?.name === "en");
    if (en) desc = (en.short_effect || en.effect || "").replace(/\s+/g, " ").trim();
  }
  if (!desc && Array.isArray(j.flavor_text_entries)) {
    const en2 = j.flavor_text_entries.find((x) => x?.language?.name === "en");
    if (en2) desc = (en2.flavor_text || "").replace(/\s+/g, " ").trim();
  }
  if (!desc) desc = "No description found.";

  cache.abilityDesc.set(name, desc);
  return desc;
}

function typeIconUrl(typeName) {
  if (typeName === "unknown" || typeName === "shadow") {
    return "https://play.pokemonshowdown.com/sprites/types/???.png";
  }
  const t = typeName[0].toUpperCase() + typeName.slice(1);
  return `https://play.pokemonshowdown.com/sprites/types/${t}.png`;
}

function displayName(name) {
  return (name || "").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

// ---- Regulation F pool building ----

async function resolvePokedexName(preferred) {
  // Try direct first
  try {
    await fetchJson(`${POKEAPI}/pokedex/${preferred}`);
    return preferred;
  } catch {}

  // Fallback: list all pokedex names and find best match
  const all = await fetchJson(`${POKEAPI}/pokedex?limit=5000&offset=0`);
  const names = (all.results || []).map((x) => x.name).filter(Boolean);

  if (names.includes(preferred)) return preferred;
  const contains = names.find((n) => n.includes(preferred));
  if (contains) return contains;

  throw new Error(`Could not find PokeAPI pokedex matching "${preferred}".`);
}

async function getPokedexSpeciesSet(key) {
  const resolved = await resolvePokedexName(key);
  const pdx = await fetchJson(`${POKEAPI}/pokedex/${resolved}`);
  const out = new Set();
  for (const entry of pdx.pokemon_entries || []) {
    const sp = entry?.pokemon_species?.name;
    if (sp) out.add(sp);
  }
  return out;
}

function savePoolToLocalStorage(arr) {
  const payload = { v: 1, ts: Date.now(), pool: arr };
  localStorage.setItem("regf_pool_cache", JSON.stringify(payload));
}

function loadPoolFromLocalStorage() {
  try {
    const raw = localStorage.getItem("regf_pool_cache");
    if (!raw) return null;
    const j = JSON.parse(raw);
    if (!j || j.v !== 1 || !Array.isArray(j.pool)) return null;

    // Keep cache for 30 days
    const ageDays = (Date.now() - (j.ts || 0)) / (1000 * 60 * 60 * 24);
    if (ageDays > 30) return null;

    return j.pool;
  } catch {
    return null;
  }
}

async function buildRegFPool() {
  const cached = loadPoolFromLocalStorage();
  if (cached && cached.length) return cached;

  setLoading(true, "Building Regulation F pool…");

  const sets = await Promise.all(
    POKEDEX_KEYS.map(async (k) => {
      try {
        return await getPokedexSpeciesSet(k);
      } catch (e) {
        // If one pokedex key fails, continue but warn.
        console.warn("Failed to load pokedex:", k, e);
        return new Set();
      }
    })
  );

  const union = new Set();
  for (const s of sets) for (const x of s) union.add(x);
  for (const x of REG_F_EXTRAS) union.add(x);

  for (const b of REG_F_BANNED_SPECIES) union.delete(b);

  const arr = Array.from(union).sort();
  savePoolToLocalStorage(arr);
  return arr;
}

// ---- Picking a valid SV variety for a species ----

async function isInSV(pokemonName) {
  if (cache.isInSV.has(pokemonName)) return cache.isInSV.get(pokemonName);

  try {
    const p = await getPokemon(pokemonName);
    const ok = (p.game_indices || []).some((gi) => SV_VERSIONS.has(gi?.version?.name));
    cache.isInSV.set(pokemonName, ok);
    return ok;
  } catch {
    cache.isInSV.set(pokemonName, false);
    return false;
  }
}

async function pickSVVarietyForSpecies(speciesName) {
  const s = await getSpecies(speciesName);
  const vars = s.varieties || [];

  // Prefer a variety that appears in Scarlet/Violet
  for (const v of vars) {
    const pkm = v?.pokemon?.name;
    if (pkm && (await isInSV(pkm))) return pkm;
  }

  // Fallback to default variety
  const def = vars.find((v) => v.is_default)?.pokemon?.name;
  return def || speciesName;
}

// ---- Render ----

function renderPokemon(payload) {
  el("sprite").src = payload.image || "";
  el("pokeName").textContent = payload.name || "";
  el("pokeId").textContent = payload.id ? `#${payload.id}` : "";

  const types = el("types");
  types.innerHTML = "";
  for (const t of payload.types || []) {
    const img = document.createElement("img");
    img.src = t.icon;
    img.alt = t.name;
    img.title = t.name;
    types.appendChild(img);
  }

  const abilities = el("abilities");
  abilities.innerHTML = "";
  for (const a of payload.abilities || []) {
    const span = document.createElement("span");
    span.className = "pill tip";
    span.textContent = a.name || "";
    span.dataset.tip = a.desc || "No description found.";
    span.tabIndex = 0;

    // Tap/click toggles tooltip (mobile)
    span.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const isOpen = span.classList.contains("open");
      closeAllAbilityTips();
      if (!isOpen) span.classList.add("open");
    });

    span.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") span.classList.remove("open");
    });

    abilities.appendChild(span);
  }

  const stats = el("stats");
  stats.innerHTML = "";
  const s = payload.base_stats || {};
  const cap = BASE_STAT_CAP;

  for (const k of Object.keys(STAT_LABELS)) {
    const row = document.createElement("div");
    row.className = "statRow";

    const lab = document.createElement("div");
    lab.className = "statLabel";
    lab.textContent = STAT_LABELS[k];

    const val = document.createElement("div");
    val.className = "statVal";
    val.textContent = (s[k] ?? "—");

    const bar = document.createElement("div");
    bar.className = "bar";

    const fill = document.createElement("div");
    const v = Math.max(0, Number(s[k] || 0));
    const frac = Math.min(v / cap, 1);

    // Low red -> high green
    const hue = Math.round(120 * frac);
    fill.style.background = `hsl(${hue}, 70%, 45%)`;
    fill.style.width = `${Math.round(frac * 100)}%`;

    bar.appendChild(fill);
    row.appendChild(lab);
    row.appendChild(val);
    row.appendChild(bar);
    stats.appendChild(row);
  }

  el("hint").textContent = `Pool: Regulation F • Data: PokéAPI • Type icons: Pokémon Showdown`;
}

// ---- Main flow ----

async function loadNext() {
  hideDetails();
  setLoading(true, "Loading Pokémon…");

  try {
    if (!pool.length) {
      pool = await buildRegFPool();
    }
    if (!pool.length) throw new Error("Reg F pool is empty.");

    // Try several times in case a species/variety fails to resolve
    let lastErr = null;
    for (let attempt = 0; attempt < 15; attempt++) {
      const species = pool[Math.floor(Math.random() * pool.length)];
      if (REG_F_BANNED_SPECIES.has(species)) continue;

      try {
        const pokemonName = await pickSVVarietyForSpecies(species);
        const p = await getPokemon(pokemonName);

        // Types
        const typesSorted = (p.types || []).slice().sort((a,b) => (a.slot ?? 99) - (b.slot ?? 99));
        const types = typesSorted.map((t) => {
          const name = t?.type?.name || "unknown";
          return { name, icon: typeIconUrl(name) };
        });

        // Abilities with descriptions
        const abilitiesRaw = (p.abilities || []).slice()
          .sort((a,b) => (a.slot ?? 99) - (b.slot ?? 99));

        const abilities = [];
        for (const a of abilitiesRaw) {
          const apiName = a?.ability?.name;
          if (!apiName) continue;
          let name = displayName(apiName);
          if (a.is_hidden) name += " (H)";
          const desc = await getAbilityDesc(apiName);
          abilities.push({ name, desc, hidden: !!a.is_hidden });
        }

        // Base stats
        const base_stats = {};
        for (const st of p.stats || []) {
          const n = st?.stat?.name;
          const v = st?.base_stat;
          if (typeof n === "string" && typeof v === "number") base_stats[n] = v;
        }

        // Sprite (prefer official artwork)
        const sprites = p.sprites || {};
        const other = sprites.other || {};
        const image =
          other?.["official-artwork"]?.front_default ||
          other?.home?.front_default ||
          sprites.front_default ||
          "";

        current = {
          id: p.id,
          name: displayName(p.name || pokemonName),
          raw_name: p.name || pokemonName,
          image,
          types,
          abilities,
          base_stats,
        };

        renderPokemon(current);
        setLoading(false);
        el("showBtn").disabled = false;
        return;
      } catch (e) {
        lastErr = e;
      }
    }

    throw lastErr || new Error("Failed to load Pokémon after several attempts.");
  } catch (e) {
    setLoading(false);
    setError("Failed to load a Pokémon.\n" + e);
  }
}

el("showBtn").addEventListener("click", () => { if (current) showDetails(); });
el("nextBtn").addEventListener("click", loadNext);

// Initial
(async () => {
  setLoading(true, "Preparing…");
  try {
    pool = await buildRegFPool();
    await loadNext();
  } finally {
    setLoading(false);
  }
})();
