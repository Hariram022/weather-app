// SkyCast Plus: multi-page interactive weather dashboard.
const GEO_API = "https://geocoding-api.open-meteo.com/v1/search";
const WEATHER_API = "https://api.open-meteo.com/v1/forecast";
const $ = id => document.getElementById(id);

let isCelsius = true;
let currentData = null;
let currentPlace = { name: "Chennai", country: "India", latitude: 13.0827, longitude: 80.2707, timezone: "Asia/Kolkata" };
let requestToken = 0;
let savedPlaces = [];
try { savedPlaces = JSON.parse(localStorage.getItem("skycastSavedPlaces") || "[]"); } catch { savedPlaces = []; }
let activeForecast = [];

const pageNames = { overview: "Overview", forecast: "Forecast", places: "Saved places", insights: "Weather insights", settings: "Settings" };

function showNotice(text = "") { $("notice").textContent = text; }

function navigate(page) {
  if (!pageNames[page]) return;
  document.querySelectorAll(".page").forEach(section => section.classList.toggle("active", section.id === `page-${page}`));
  document.querySelectorAll("[data-page-link]").forEach(button => button.classList.toggle("active", button.dataset.pageLink === page));
  $("page-label").textContent = pageNames[page];
  if (page === "places") renderSavedPlaces();
  if (page === "forecast") renderFullForecast();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
document.querySelectorAll("[data-page-link]").forEach(button => button.addEventListener("click", event => {
  event.preventDefault();
  navigate(button.dataset.pageLink);
}));

function weatherInfo(code, isDay = true) {
  if (code === 0) return { description: "Clear sky", icon: isDay ? "☀️" : "🌙" };
  if (code === 1) return { description: "Mainly clear", icon: isDay ? "🌤️" : "🌙" };
  if (code === 2) return { description: "Partly cloudy", icon: "⛅" };
  if (code === 3) return { description: "Overcast", icon: "☁️" };
  if ([45,48].includes(code)) return { description: "Foggy", icon: "🌫️" };
  if ([51,53,55,56,57].includes(code)) return { description: "Drizzle", icon: "🌦️" };
  if ([61,63,65,66,67,80,81,82].includes(code)) return { description: "Rain", icon: "🌧️" };
  if ([71,73,75,77,85,86].includes(code)) return { description: "Snow", icon: "❄️" };
  if ([95,96,99].includes(code)) return { description: "Thunderstorm", icon: "⛈️" };
  return { description: "Mixed conditions", icon: "🌍" };
}

function temp(value) {
  if (!Number.isFinite(Number(value))) return "--°";
  const n = isCelsius ? Number(value) : Number(value) * 9 / 5 + 32;
  return `${Math.round(n)}°`;
}
function dateLabel(date, options = { weekday: "short", day: "numeric", month: "short" }) {
  // Forecast dates are parsed in UTC to avoid shifting the calendar day.
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", { ...options, timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, day, 12)));
}
function localDateTime(time, timezone) {
  return new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: timezone || "UTC" }).format(new Date(time));
}
function setMetric(id, value, suffix = "") { $(id).innerHTML = `${value}<small>${suffix}</small>`; }

async function findCity(name) {
  const token = ++requestToken;
  showNotice(`Searching for ${name}...`);
  try {
    const params = new URLSearchParams({ name, count: "10", language: "en", format: "json" });
    const response = await fetch(`${GEO_API}?${params}`);
    if (!response.ok) throw new Error("City search service is unavailable.");
    const data = await response.json();
    if (token !== requestToken) return;
    if (!data.results?.length) throw new Error(`No city found for "${name}". Try another spelling.`);
    const wanted = name.trim().toLowerCase();
    const result = data.results.find(item => item.name.toLowerCase() === wanted) || data.results[0];
    await loadWeather({
      name: result.name, country: result.country || "", latitude: result.latitude,
      longitude: result.longitude, timezone: result.timezone || "auto"
    }, token);
  } catch (error) {
    if (token === requestToken) showNotice(error.message || "Could not search for that city.");
  }
}

async function loadWeather(place, token = ++requestToken) {
  showNotice("Fetching weather data...");
  try {
    const params = new URLSearchParams({
      latitude: place.latitude, longitude: place.longitude,
      current: "temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,cloud_cover,is_day",
      daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
      forecast_days: "7", timezone: place.timezone || "auto"
    });
    const response = await fetch(`${WEATHER_API}?${params}`);
    if (!response.ok) throw new Error("Weather API is unavailable. Check your internet and try again.");
    const data = await response.json();
    if (token !== requestToken) return;
    if (!data.current || !data.daily) throw new Error("The weather service returned incomplete data.");
    currentPlace = { ...place, timezone: data.timezone || place.timezone || "UTC" };
    currentData = data;
    activeForecast = data.daily.time.map((date, i) => ({
      date, code: data.daily.weather_code[i], high: data.daily.temperature_2m_max[i],
      low: data.daily.temperature_2m_min[i], rain: data.daily.precipitation_probability_max[i]
    }));
    renderCurrent();
    renderForecastStrip();
    renderFullForecast();
    renderSavedPlaces();
    showNotice("");
  } catch (error) {
    if (token === requestToken) showNotice(error.message || "Unable to load weather.");
  }
}

function renderCurrent() {
  if (!currentData) return;
  const c = currentData.current;
  const today = currentData.daily;
  const info = weatherInfo(c.weather_code, c.is_day === 1);
  $("city-name").textContent = currentPlace.country ? `${currentPlace.name}, ${currentPlace.country}` : currentPlace.name;
  $("local-time").textContent = `Local time · ${localDateTime(c.time, currentData.timezone)}`;
  $("today-date").textContent = dateLabel(today.time[0], { day: "numeric", month: "short", year: "numeric" });
  $("temperature").textContent = temp(c.temperature_2m);
  $("feels-like").textContent = temp(c.apparent_temperature);
  $("weather-description").textContent = info.description;
  $("weather-icon").textContent = info.icon;
  $("high-low").textContent = `H: ${temp(today.temperature_2m_max[0])}  L: ${temp(today.temperature_2m_min[0])}`;
  setMetric("humidity", c.relative_humidity_2m, "%");
  setMetric("wind-speed", Math.round(c.wind_speed_10m), " km/h");
  setMetric("precipitation", Number(c.precipitation).toFixed(1), " mm");
  setMetric("cloud-cover", c.cloud_cover, "%");
  $("humidity-meter").style.width = `${Math.max(0, Math.min(100, c.relative_humidity_2m))}%`;
  $("cloud-meter").style.width = `${Math.max(0, Math.min(100, c.cloud_cover))}%`;
  $("humidity-note").textContent = c.relative_humidity_2m >= 70 ? "Humid conditions" : c.relative_humidity_2m <= 35 ? "Dryer air" : "Moderate moisture";
  $("wind-note").textContent = c.wind_speed_10m >= 30 ? "Breezy conditions" : c.wind_speed_10m >= 15 ? "Noticeable breeze" : "Gentle breeze";
  $("outlook").textContent = `${info.description} expected today`;
  const rain = today.precipitation_probability_max[0];
  $("rain-chance").textContent = `Rain chance ${rain == null ? "—" : `${rain}%`}`;
  $("daily-tip").textContent = buildTip(c, rain);
  $("weather-tip").textContent = buildShortTip(c, rain);
  $("insight-feels").textContent = `Feels like ${temp(c.apparent_temperature)} while the air temperature is ${temp(c.temperature_2m)}.`;
  $("insight-humidity").textContent = c.relative_humidity_2m >= 70 ? `Humidity is ${c.relative_humidity_2m}%, so the air may feel muggy.` : `Humidity is ${c.relative_humidity_2m}%, which is not especially high right now.`;
  $("insight-wind").textContent = c.wind_speed_10m >= 30 ? `Wind is around ${Math.round(c.wind_speed_10m)} km/h. Take care in exposed areas.` : `Wind is around ${Math.round(c.wind_speed_10m)} km/h.`;
  $("insight-rain").textContent = rain == null ? "Rain probability is not available." : rain >= 50 ? `There is a ${rain}% chance of rain in today's forecast. Consider carrying an umbrella.` : `Rain chance is ${rain}%. Check the forecast again before longer outdoor plans.`;
  document.querySelectorAll(".insight-rule i")[0].style.width = `${Math.min(100, Math.max(8, Number(c.apparent_temperature) + 20))}%`;
  document.querySelectorAll(".insight-rule i")[1].style.width = `${c.relative_humidity_2m}%`;
  document.querySelectorAll(".insight-rule i")[2].style.width = `${Math.min(100, c.wind_speed_10m * 2)}%`;
  document.querySelectorAll(".insight-rule i")[3].style.width = `${rain ?? 0}%`;
}
function buildTip(c, rain) {
  if (rain != null && rain >= 55) return "Rain is fairly likely in today's forecast. Keep an umbrella handy and allow a little extra time for travel.";
  if (c.temperature_2m >= 32) return "It is warm right now. Drink water regularly, seek shade when possible, and consider outdoor activities during cooler hours.";
  if (c.relative_humidity_2m >= 75) return "Humidity is high. Light, breathable clothing may feel more comfortable outdoors.";
  if (c.wind_speed_10m >= 25) return "It is breezy outside. Secure lightweight items on balconies and take care when cycling.";
  return "Conditions can change through the day. Check the forecast before making outdoor plans and stay comfortable.";
}
function buildShortTip(c, rain) {
  if (rain != null && rain >= 55) return "Rain may be on the way. An umbrella could be useful.";
  if (c.temperature_2m >= 32) return "Warm conditions: stay hydrated and seek shade.";
  if (c.relative_humidity_2m >= 75) return "High humidity: breathable clothing may help.";
  return "Check changing conditions before heading outdoors.";
}

function makeForecastCard(item, index, full = false) {
  const info = weatherInfo(item.code);
  const card = document.createElement("article");
  card.className = full ? "panel full-forecast-card" : "forecast-card";
  const main = document.createElement("div");
  main.className = "forecast-main";
  const icon = document.createElement("span");
  icon.className = "forecast-icon";
  icon.textContent = info.icon;
  const details = document.createElement("div");
  const title = document.createElement("h3");
  title.textContent = index === 0 ? "Today" : dateLabel(item.date, { weekday: "long" });
  const desc = document.createElement("p");
  desc.textContent = info.description;
  details.append(title, desc);
  main.append(icon, details);

  if (full) {
    const range = document.createElement("div");
    range.className = "big-range";
    range.textContent = `${temp(item.high)} / ${temp(item.low)}`;
    const rain = document.createElement("div");
    rain.className = "rainline";
    rain.textContent = `☂ Rain probability: ${item.rain == null ? "Not available" : `${item.rain}%`}`;
    card.append(main, range, rain);
  } else {
    const day = document.createElement("p");
    day.className = "forecast-day";
    day.textContent = index === 0 ? "TODAY" : dateLabel(item.date).toUpperCase();
    const iconSmall = document.createElement("div");
    iconSmall.className = "forecast-icon";
    iconSmall.textContent = info.icon;
    const description = document.createElement("p");
    description.className = "forecast-desc";
    description.textContent = info.description;
    const range = document.createElement("p");
    range.className = "forecast-highlow";
    const high = document.createElement("span");
    high.textContent = temp(item.high);
    const low = document.createElement("span");
    low.className = "forecast-low";
    low.textContent = temp(item.low);
    range.append(high, low);
    const rain = document.createElement("p");
    rain.className = "forecast-rain";
    rain.textContent = item.rain == null ? "Rain —" : `☂ ${item.rain}%`;
    card.append(day, iconSmall, description, range, rain);
  }
  return card;
}
function renderForecastStrip() {
  const strip = $("overview-forecast");
  strip.replaceChildren();
  activeForecast.forEach((item, index) => strip.appendChild(makeForecastCard(item, index)));
}
function renderFullForecast() {
  const grid = $("full-forecast");
  if (!activeForecast.length) return;
  const mode = $("forecast-view").value;
  const filtered = activeForecast.filter(item => {
    if (mode === "rain") return item.rain != null && item.rain > 30;
    if (mode === "hot") return isCelsius ? item.high > 30 : item.high * 9 / 5 + 32 > 86;
    if (mode === "cool") return isCelsius ? item.high < 20 : item.high * 9 / 5 + 32 < 68;
    return true;
  });
  grid.replaceChildren();
  if (!filtered.length) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No days match this filter. Try another forecast view.";
    grid.appendChild(empty);
    return;
  }
  filtered.forEach(item => grid.appendChild(makeForecastCard(item, activeForecast.indexOf(item), true)));
}
$("forecast-view").addEventListener("change", renderFullForecast);

function persistPlaces() {
  try { localStorage.setItem("skycastSavedPlaces", JSON.stringify(savedPlaces)); } catch {}
  $("saved-count").textContent = savedPlaces.length;
  renderQuickPlaces();
}
function renderQuickPlaces() {
  const wrap = $("quick-places");
  wrap.replaceChildren();
  if (!savedPlaces.length) {
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent = "Save cities to access them quickly.";
    wrap.appendChild(p);
    return;
  }
  savedPlaces.slice(0, 4).forEach(place => {
    const button = document.createElement("button");
    button.className = "place-chip";
    button.type = "button";
    button.textContent = `⌖ ${place.name}`;
    button.addEventListener("click", () => loadWeather(place));
    wrap.appendChild(button);
  });
}
function renderSavedPlaces() {
  const grid = $("saved-places-grid");
  if (!grid) return;
  grid.replaceChildren();
  $("saved-count").textContent = savedPlaces.length;
  if (!savedPlaces.length) {
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent = "No saved places yet. Add a city using the form above.";
    grid.appendChild(p);
    return;
  }
  savedPlaces.forEach((place, index) => {
    const card = document.createElement("article");
    card.className = "panel saved-place-card";
    const top = document.createElement("div");
    top.className = "saved-place-top";
    const name = document.createElement("h3");
    name.textContent = place.country ? `${place.name}, ${place.country}` : place.name;
    const icon = document.createElement("span");
    icon.textContent = "🌐";
    top.append(name, icon);
    const tempLine = document.createElement("p");
    tempLine.className = "saved-place-temp";
    tempLine.textContent = place.name === currentPlace.name && currentData ? temp(currentData.current.temperature_2m) : "—°";
    const desc = document.createElement("p");
    desc.className = "saved-place-desc";
    desc.textContent = place.name === currentPlace.name && currentData ? weatherInfo(currentData.current.weather_code, currentData.current.is_day === 1).description : "Tap view to load latest weather";
    const actions = document.createElement("div");
    actions.className = "saved-place-actions";
    const view = document.createElement("button");
    view.type = "button";
    view.textContent = "View weather";
    view.addEventListener("click", () => { loadWeather(place); navigate("overview"); });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Remove";
    remove.addEventListener("click", () => {
      savedPlaces.splice(index, 1);
      persistPlaces();
      renderSavedPlaces();
    });
    actions.append(view, remove);
    card.append(top, tempLine, desc, actions);
    grid.appendChild(card);
  });
}
$("save-city-form").addEventListener("submit", async event => {
  event.preventDefault();
  const city = $("save-city-input").value.trim();
  if (!city) return;
  const button = event.submitter;
  if (button) button.disabled = true;
  try {
    const params = new URLSearchParams({ name: city, count: "1", language: "en", format: "json" });
    const response = await fetch(`${GEO_API}?${params}`);
    if (!response.ok) throw new Error("Could not search for this city.");
    const data = await response.json();
    if (!data.results?.length) throw new Error(`No city found for "${city}".`);
    const result = data.results[0];
    if (savedPlaces.some(p => p.name.toLowerCase() === result.name.toLowerCase() && p.country === (result.country || ""))) {
      showNotice(`${result.name} is already saved.`);
      return;
    }
    savedPlaces.push({ name: result.name, country: result.country || "", latitude: result.latitude, longitude: result.longitude, timezone: result.timezone || "auto" });
    persistPlaces();
    renderSavedPlaces();
    $("save-city-input").value = "";
    showNotice(`${result.name} added to saved places.`);
    setTimeout(() => { if ($("notice").textContent.includes("added to saved places")) showNotice(""); }, 3000);
  } catch (error) {
    showNotice(error.message || "Could not save this city.");
  } finally {
    if (button) button.disabled = false;
  }
});

function applyTheme(theme) {
  const valid = ["midnight", "sunset", "ocean", "forest", "light"];
  if (!valid.includes(theme)) theme = "midnight";
  document.body.dataset.theme = theme;
  try { localStorage.setItem("skycastTheme", theme); } catch {}
  document.querySelectorAll("[data-theme-choice]").forEach(button => button.classList.toggle("selected", button.dataset.themeChoice === theme));
}
document.querySelectorAll("[data-theme-choice]").forEach(button => button.addEventListener("click", () => applyTheme(button.dataset.themeChoice)));
$("theme-cycle").addEventListener("click", () => {
  const themes = ["midnight", "sunset", "ocean", "forest", "light"];
  const current = document.body.dataset.theme || "midnight";
  applyTheme(themes[(themes.indexOf(current) + 1) % themes.length]);
});
try { applyTheme(localStorage.getItem("skycastTheme") || "midnight"); } catch { applyTheme("midnight"); }

function setUnits(celsius) {
  isCelsius = celsius;
  document.querySelectorAll('input[name="unit-setting"]').forEach(input => input.checked = (input.value === (isCelsius ? "celsius" : "fahrenheit")));
  $("unit-toggle").innerHTML = isCelsius ? '°C <span>↔</span> °F' : '°F <span>↔</span> °C';
  if (currentData) renderCurrent();
  renderForecastStrip();
  renderFullForecast();
  renderSavedPlaces();
}
$("unit-toggle").addEventListener("click", () => setUnits(!isCelsius));
document.querySelectorAll('input[name="unit-setting"]').forEach(input => input.addEventListener("change", () => setUnits(input.value === "celsius")));

$("city-input").addEventListener("keydown", event => {
  if (event.key === "Enter") {
    event.preventDefault();
    const city = $("city-input").value.trim();
    if (city) { findCity(city); $("city-input").blur(); }
  }
});
$("city-input").addEventListener("search", () => {
  const city = $("city-input").value.trim();
  if (city) findCity(city);
});
$("location-btn").addEventListener("click", () => {
  if (!navigator.geolocation) { showNotice("Your browser does not support location access. Search for a city instead."); return; }
  showNotice("Finding your location...");
  $("location-btn").disabled = true;
  navigator.geolocation.getCurrentPosition(async position => {
    const token = ++requestToken;
    try {
      await loadWeather({ name: "Your Location", country: "", latitude: position.coords.latitude, longitude: position.coords.longitude, timezone: "auto" }, token);
      navigate("overview");
    } finally { $("location-btn").disabled = false; }
  }, error => {
    $("location-btn").disabled = false;
    showNotice(error.code === 1 ? "Location permission denied. Search for a city instead." : "Could not detect your location. Please try again.");
  }, { timeout: 10000, maximumAge: 300000 });
});
$("refresh-weather").addEventListener("click", () => loadWeather(currentPlace));
$("clear-places").addEventListener("click", () => {
  if (!savedPlaces.length) { showNotice("There are no saved places to clear."); return; }
  if (confirm("Remove all saved cities from this browser?")) {
    savedPlaces = [];
    persistPlaces();
    renderSavedPlaces();
    showNotice("Saved places cleared.");
    setTimeout(() => showNotice(""), 2500);
  }
});

persistPlaces();
loadWeather(currentPlace);

// Specular highlight: the soft light follows the pointer on every button,
// including buttons created later (such as saved-place actions).
document.addEventListener("pointermove", event => {
  const button = event.target.closest("button");
  if (!button) return;
  const rect = button.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  button.style.setProperty("--sb-x", `${((event.clientX - rect.left) / rect.width) * 100}%`);
  button.style.setProperty("--sb-y", `${((event.clientY - rect.top) / rect.height) * 100}%`);
}, { passive: true });

document.addEventListener("pointerover", event => {
  const button = event.target.closest("button");
  if (button && !button.disabled) button.style.setProperty("--sb-glow", "1");
});
document.addEventListener("pointerout", event => {
  const button = event.target.closest("button");
  if (button && !button.contains(event.relatedTarget)) button.style.setProperty("--sb-glow", "0");
});


// Ultra-interactive layer: tactile ripples, subtle card tilt, shortcuts and live clock.
(() => {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button.disabled || reduceMotion) return;
    const rect = button.getBoundingClientRect();
    const ripple = document.createElement('span');
    ripple.className = 'interaction-ripple';
    ripple.style.left = `${event.clientX ? event.clientX - rect.left : rect.width / 2}px`;
    ripple.style.top = `${event.clientY ? event.clientY - rect.top : rect.height / 2}px`;
    button.appendChild(ripple);
    window.setTimeout(() => ripple.remove(), 650);
  });

  // Tilt only on precise pointer devices; cards return smoothly to neutral.
  if (!reduceMotion && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    document.addEventListener('pointermove', event => {
      const card = event.target.closest('.metric-card, .forecast-card, .saved-place-card, .insight-card');
      if (!card) return;
      const r = card.getBoundingClientRect();
      const x = (event.clientX - r.left) / r.width;
      const y = (event.clientY - r.top) / r.height;
      card.style.setProperty('--tilt-x', `${(0.5 - y) * 3}deg`);
      card.style.setProperty('--tilt-y', `${(x - 0.5) * 4}deg`);
      card.classList.add('is-tilting');
    }, { passive: true });
    document.addEventListener('pointerout', event => {
      const card = event.target.closest('.metric-card, .forecast-card, .saved-place-card, .insight-card');
      if (card && !card.contains(event.relatedTarget)) {
        card.style.setProperty('--tilt-x', '0deg');
        card.style.setProperty('--tilt-y', '0deg');
        card.classList.remove('is-tilting');
      }
    });
  }

  // Keyboard shortcuts: / focuses city search, R refreshes weather, 1–5 opens pages.
  document.addEventListener('keydown', event => {
    const target = event.target;
    const editing = target && (target.matches('input, textarea, select') || target.isContentEditable);
    if (editing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === '/') {
      event.preventDefault();
      const search = document.getElementById('city-input');
      if (search) { search.focus(); search.select(); }
    } else if (event.key.toLowerCase() === 'r') {
      const refresh = document.getElementById('refresh-weather');
      if (refresh) refresh.click();
    } else {
      const pages = { '1':'overview', '2':'forecast', '3':'places', '4':'insights', '5':'settings' };
      if (pages[event.key] && typeof navigate === 'function') navigate(pages[event.key]);
    }
  });

  // Add an accessible keyboard-hint badge to the search field.
  const search = document.getElementById('city-input');
  if (search) {
    search.setAttribute('aria-describedby', 'keyboard-hint');
    const hint = document.createElement('span');
    hint.id = 'keyboard-hint';
    hint.className = 'keyboard-hint';
    hint.textContent = 'Press / to search';
    search.insertAdjacentElement('afterend', hint);
  }
})();
