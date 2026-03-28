const POKEAPI = "https://pokeapi.co/api/v2";
const BASE_STAT_CAP = 255;

const REG_I_HOME_SPECIES = new Set([
  "raichu","meowth","persian",
  "growlithe","arcanine","voltorb","electrode",
  "weezing",
  "articuno","zapdos","moltres",
  "mewtwo",
  "typhlosion","sneasel",
  "raikou","entei","suicune",
  "lugia","ho-oh",
  "regirock","regice","registeel",
  "latias","latios",
  "kyogre","groudon","rayquaza",
  "uxie","mesprit","azelf",
  "dialga","palkia","heatran","regigigas","giratina","cresselia",
  "samurott","lilligant","zorua","zoroark","braviary",
  "cobalion","terrakion","virizion",
  "tornadus","thundurus","reshiram","zekrom","landorus","kyurem",
  "sliggoo","goodra","avalugg","decidueye",
  "cosmog","cosmoem","solgaleo","lunala","necrozma",
  "perrserker",
  "zacian","zamazenta","eternatus",
  "kubfu","urshifu",
  "regieleki","regidrago","glastrier","spectrier","calyrex",
  "wyrdeer","ursaluna","sneasler","enamorus",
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
  abilityDesc: new Map(),
  isInSV: new Map(),
  pokemon: new Map(),
  species: new Map(),
};

function setError(msg) { el("error").textContent = msg || ""; }

function setLoading(on, text = "Loading…") {
  el("loadingText").textContent = text;
  el("loadingOverlay").classList.toggle("hidden", !on);
  el("nextBtn").disabled = on;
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

async function resolvePokedexName(preferred) {
  try {
    await fetchJson(`${POKEAPI}/pokedex/${preferred}`);
    return preferred;
  } catch {}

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
  const payload = { v: 2, ts: Date.now(), pool: arr };
  localStorage.setItem("regi_pool_cache", JSON.stringify(payload));
}

function loadPoolFromLocalStorage() {
  try {
    const raw = localStorage.getItem("regi_pool_cache");
    if (!raw) return null;
    const j = JSON.parse(raw);
    if (!j || j.v !== 2 || !Array.isArray(j.pool)) return null;

    const ageDays = (Date.now() - (j.ts || 0)) / (1000 * 60 * 60 * 24);
    if (ageDays > 30) return null;

    return j.pool;
  } catch {
    return null;
  }
}

async function buildRegIPool() {
  const cached = loadPoolFromLocalStorage();
  if (cached && cached.length) return cached;

  setLoading(true, "Building Regulation I pool…");

  const sets = await Promise.all(
    POKEDEX_KEYS.map(async (k) => {
      try {
        return await getPokedexSpeciesSet(k);
      } catch (e) {
        console.warn("Failed to load pokedex:", k, e);
        return new Set();
      }
    })
  );

  const union = new Set();
  for (const s of sets) for (const x of s) union.add(x);
  for (const x of REG_I_HOME_SPECIES) union.add(x);

  const arr = Array.from(union).sort();
  savePoolToLocalStorage(arr);
  return arr;
}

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
  const eligible = [];

  for (const v of vars) {
    const pkm = v?.pokemon?.name;
    if (pkm && (await isInSV(pkm))) eligible.push(pkm);
  }

  if (eligible.length) return eligible[Math.floor(Math.random() * eligible.length)];

  const def = vars.find((v) => v.is_default)?.pokemon?.name;
  return def || speciesName;
}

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
    span.dataset.tip = (a.desc || "No description found.").trim();
    span.tabIndex = 0;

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

    const hue = Math.round(120 * frac);
    fill.style.background = `hsl(${hue}, 70%, 45%)`;
    fill.style.width = `${Math.round(frac * 100)}%`;

    bar.appendChild(fill);
    row.appendChild(lab);
    row.appendChild(val);
    row.appendChild(bar);
    stats.appendChild(row);
  }

  el("hint").textContent = `Pool: Regulation I • Data: PokéAPI • Type icons: Pokémon Showdown`;
}

async function loadNext() {
  hideDetails();
  setLoading(true, "Loading Pokémon…");

  try {
    if (!pool.length) pool = await buildRegIPool();
    if (!pool.length) throw new Error("Reg I pool is empty.");

    let lastErr = null;
    for (let attempt = 0; attempt < 15; attempt++) {
      const species = pool[Math.floor(Math.random() * pool.length)];
      try {
        const pokemonName = await pickSVVarietyForSpecies(species);
        const p = await getPokemon(pokemonName);

        const typesSorted = (p.types || []).slice().sort((a,b) => (a.slot ?? 99) - (b.slot ?? 99));
        const types = typesSorted.map((t) => {
          const name = t?.type?.name || "unknown";
          return { name, icon: typeIconUrl(name) };
        });

        const abilitiesRaw = (p.abilities || []).slice().sort((a,b) => (a.slot ?? 99) - (b.slot ?? 99));
        const abilities = [];
        for (const a of abilitiesRaw) {
          const apiName = a?.ability?.name;
          if (!apiName) continue;
          let name = displayName(apiName);
          if (a.is_hidden) name += " (H)";
          const desc = await getAbilityDesc(apiName);
          abilities.push({ name, desc, hidden: !!a.is_hidden });
        }

        const base_stats = {};
        for (const st of p.stats || []) {
          const n = st?.stat?.name;
          const v = st?.base_stat;
          if (typeof n === "string" && typeof v === "number") base_stats[n] = v;
        }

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

(async () => {
  setLoading(true, "Preparing…");
  try {
    pool = await buildRegIPool();
    await loadNext();
  } finally {
    setLoading(false);
  }
})();
