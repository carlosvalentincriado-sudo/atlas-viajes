/* ==========================================================================
   ATLAS — HERRAMIENTAS DE VIAJE:
   1. Conversor de divisas rápido y actualizable (online + caché offline)
   2. Previsión del tiempo por ciudad (Open-Meteo + caché offline)
   3. Mapa unificado del viaje (itinerario por días, alojamiento, transporte,
      ocio y sincronización en vivo con Restaurantes)
   ========================================================================== */

(function () {
  'use strict';

  if (window.__ATLAS_TRIP_TOOLS_LOADED__) return;
  window.__ATLAS_TRIP_TOOLS_LOADED__ = true;

  var FX_CACHE_KEY = 'atlas_fx_rates_v1';
  var WEATHER_CACHE_KEY = 'atlas_weather_cache_v1';

  /* ======================================================================
     UTILIDADES GENERALES
     ====================================================================== */
  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(el._toolsToastTimer);
    el._toolsToastTimer = setTimeout(function () {
      el.classList.remove('show');
    }, 2500);
  }

  function getTripId() {
    return (document.body && document.body.dataset && document.body.dataset.tripId) || 'trip';
  }

  function formatTimeAgo(ts) {
    if (!ts) return 'Sin actualizar aún';
    try {
      var d = new Date(ts);
      var today = new Date();
      var sameDay =
        d.getFullYear() === today.getFullYear() &&
        d.getMonth() === today.getMonth() &&
        d.getDate() === today.getDate();
      var hm = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
      if (sameDay) return 'Hoy ' + hm;
      return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) + ' ' + hm;
    } catch (e) {
      return '';
    }
  }

  function buildExternalMapsUrl(lat, lng, label) {
    var isApple = /iPhone|iPad|iPod|Macintosh/i.test(navigator.userAgent);
    if (isApple) {
      return 'https://maps.apple.com/?ll=' + lat + ',' + lng + '&q=' + encodeURIComponent(label || 'Destino');
    }
    return 'https://www.google.com/maps/search/?api=1&query=' + lat + ',' + lng;
  }

  /* ======================================================================
     CATÁLOGO DE VIAJES (COORDENADAS, CIUDADES, DÍAS Y DIVISAS POR DEFECTO)
     ====================================================================== */
  var TRIP_PRESETS = {
    'viena-budapest': {
      defaultFx: { from: 'HUF', to: 'EUR', amount: 5000 },
      cities: [
        {
          id: 'vienna',
          name: 'Viena',
          country: 'Austria',
          lat: 48.2082,
          lon: 16.3738,
          zoom: 13,
          stayLabel: '30 ene – 3 feb',
          startDate: '2027-01-30',
          endDate: '2027-02-03'
        },
        {
          id: 'bratislava',
          name: 'Bratislava',
          country: 'Eslovaquia',
          lat: 48.1486,
          lon: 17.1077,
          zoom: 14,
          stayLabel: '1 feb · Excursión',
          startDate: '2027-02-01',
          endDate: '2027-02-01'
        },
        {
          id: 'budapest',
          name: 'Budapest',
          country: 'Hungría',
          lat: 47.4979,
          lon: 19.0402,
          zoom: 13,
          stayLabel: '3 – 7 feb',
          startDate: '2027-02-03',
          endDate: '2027-02-07'
        }
      ],
      days: [
        { id: 1, label: 'Día 1 · 30 ene (Viena)', city: 'vienna' },
        { id: 2, label: 'Día 2 · 31 ene (Viena)', city: 'vienna' },
        { id: 3, label: 'Día 3 · 1 feb (Bratislava)', city: 'bratislava' },
        { id: 4, label: 'Día 4 · 2 feb (Viena)', city: 'vienna' },
        { id: 5, label: 'Día 5 · 3 feb (Budapest)', city: 'budapest' },
        { id: 6, label: 'Día 6 · 4 feb (Budapest)', city: 'budapest' },
        { id: 7, label: 'Día 7 · 5 feb (Budapest)', city: 'budapest' },
        { id: 8, label: 'Día 8 · 6 feb (Budapest)', city: 'budapest' },
        { id: 9, label: 'Día 9 · 7 feb (Regreso)', city: 'budapest' }
      ],
      pois: [
        // Alojamientos
        { id: 'stay-vienna', name: 'Alojamiento Viena', category: 'stay', city: 'vienna', lat: 48.1986, lng: 16.3324, note: 'Goldschlagstraße / Pelzgasse (junto a Westbahnhof y U3 Schweglerstraße)' },
        { id: 'stay-budapest', name: 'Alojamiento Budapest', category: 'stay', city: 'budapest', lat: 47.4968, lng: 19.0558, note: 'Károly körút con Dob utca (a 3 min de Deák Ferenc tér)' },

        // Transporte
        { id: 'tr-vie', name: 'Aeropuerto de Viena (VIE)', category: 'transport', city: 'vienna', day: 1, order: 0, lat: 48.1103, lng: 16.5697, time: '12:45', note: 'Llegada vuelo Ryanair FR690' },
        { id: 'tr-west', name: 'Wien Westbahnhof', category: 'transport', city: 'vienna', lat: 48.1967, lng: 16.3378, note: 'Nodo U3 / U6 / Tranvías 52 y 60 hacia Schönbrunn' },
        { id: 'tr-mostsnp', name: 'Estación Most SNP (Bratislava)', category: 'transport', city: 'bratislava', day: 3, order: 0, lat: 48.1404, lng: 17.1049, time: '10:30 / 19:50', note: 'Llegada y regreso en bus a Viena' },
        { id: 'tr-nepliget', name: 'Estación FlixBus Népliget', category: 'transport', city: 'budapest', day: 5, order: 0, lat: 47.4751, lng: 19.0994, time: '13:25', note: 'Llegada desde Viena · Metro M3 directo a Deák Ferenc tér' },
        { id: 'tr-deak', name: 'Deák Ferenc tér (Hub + Bus 100E)', category: 'transport', city: 'budapest', day: 9, order: 1, lat: 47.4979, lng: 19.0540, time: '10:30', note: 'Metro M1/M2/M3 y salida del bus exprés 100E al aeropuerto' },
        { id: 'tr-bud', name: 'Aeropuerto de Budapest T2 (BUD)', category: 'transport', city: 'budapest', day: 9, order: 2, lat: 47.4369, lng: 19.2556, time: '14:00', note: 'Vuelo de regreso Wizz Air W62371 a Madrid' },

        // Día 1 — Viena
        { id: 'd1-stephansdom', name: 'Catedral de San Esteban', category: 'itinerary', city: 'vienna', day: 1, order: 1, lat: 48.2085, lng: 16.3731, time: '15:15', note: 'Nave principal gratuita · Torre Sur opcional (8 €)' },
        { id: 'd1-graben', name: 'Graben, Columna de la Peste y Peterskirche', category: 'itinerary', city: 'vienna', day: 1, order: 2, lat: 48.2092, lng: 16.3701, time: '15:45', note: 'Interior barroco gratuito de la Iglesia de San Pedro' },
        { id: 'd1-hofburg', name: 'Palacio de Hofburg y Heldenplatz', category: 'itinerary', city: 'vienna', day: 1, order: 3, lat: 48.2065, lng: 16.3655, time: '16:30', note: 'Michaelerplatz y complejo imperial al anochecer' },
        { id: 'd1-rathaus', name: 'Rathausplatz y Wiener Eistraum', category: 'itinerary', city: 'vienna', day: 1, order: 4, lat: 48.2108, lng: 16.3574, time: '17:30', note: 'Ayuntamiento iluminado y pista de patinaje sobre hielo' },
        { id: 'd1-deewan', name: 'Der Wiener Deewan', category: 'itinerary', city: 'vienna', day: 1, order: 5, lat: 48.2179, lng: 16.3627, time: '20:00', note: 'Bufé pakistaní «paga lo que consideres justo»' },

        // Día 2 — Viena
        { id: 'd2-schonbrunn', name: 'Palacio de Schönbrunn', category: 'itinerary', city: 'vienna', day: 2, order: 1, lat: 48.1845, lng: 16.3122, time: '08:30', note: 'Patio de Honor y jardines gratuitos' },
        { id: 'd2-gloriette', name: 'Colina de la Gloriette', category: 'itinerary', city: 'vienna', day: 2, order: 2, lat: 48.1778, lng: 16.3075, time: '10:30', note: 'Mirador panorámico de Viena desde los jardines' },
        { id: 'd2-karlskirche', name: 'Karlskirche', category: 'itinerary', city: 'vienna', day: 2, order: 3, lat: 48.1983, lng: 16.3719, time: '14:00', note: 'Iglesia barroca · estudiantes 6 €' },
        { id: 'd2-belvedere', name: 'Palacio Belvedere', category: 'itinerary', city: 'vienna', day: 2, order: 4, lat: 48.1915, lng: 16.3809, time: '15:00', note: 'Jardines gratuitos · El Beso de Klimt en el Alto Belvedere' },
        { id: 'd2-opera', name: 'Ópera Estatal de Viena (Staatsoper)', category: 'itinerary', city: 'vienna', day: 2, order: 5, lat: 48.2033, lng: 16.3691, time: '17:00', note: 'Fachada iluminada, terraza Albertina y opción Stehplatz' },
        { id: 'd2-mq', name: 'MuseumsQuartier (MQ)', category: 'itinerary', city: 'vienna', day: 2, order: 6, lat: 48.2031, lng: 16.3586, time: '18:00', note: 'Patios culturales y punto de reunión juvenil' },

        // Día 3 — Bratislava
        { id: 'd3-castle', name: 'Castillo de Bratislava', category: 'itinerary', city: 'bratislava', day: 3, order: 1, lat: 48.1421, lng: 17.1001, time: '10:30', note: 'Murallas, vistas del Danubio y Jardín Barroco gratis' },
        { id: 'd3-martin', name: 'Catedral de San Martín', category: 'itinerary', city: 'bratislava', day: 3, order: 2, lat: 48.1420, lng: 17.1048, time: '12:15', note: 'Inicio del paseo por Kapitulská y Staré Mesto' },
        { id: 'd3-michael', name: 'Puerta de San Miguel', category: 'itinerary', city: 'bratislava', day: 3, order: 3, lat: 48.1452, lng: 17.1066, time: '12:45', note: 'Única puerta medieval conservada de la ciudad' },
        { id: 'd3-cumil', name: 'Plaza Principal y estatua Čumil', category: 'itinerary', city: 'bratislava', day: 3, order: 4, lat: 48.1434, lng: 17.1083, time: '13:15', note: 'Hlavné námestie, Palacio Primacial y estatuas de bronce' },
        { id: 'd3-slovakpub', name: 'Slovak Pub', category: 'itinerary', city: 'bratislava', day: 3, order: 5, lat: 48.1476, lng: 17.1105, time: '13:45', note: 'Comida tradicional eslovaca para el grupo' },
        { id: 'd3-bluechurch', name: 'Iglesia Azul (Modrý kostolík)', category: 'itinerary', city: 'bratislava', day: 3, order: 6, lat: 48.1434, lng: 17.1169, time: '15:15', note: 'Joya modernista azul pastel + paseo del Danubio' },
        { id: 'd3-ufo', name: 'Puente Most SNP y Mirador UFO', category: 'itinerary', city: 'bratislava', day: 3, order: 7, lat: 48.1381, lng: 17.1046, time: '16:30', note: 'Atardecer desde Sad Janka Kráľa o mirador UFO (95 m)' },

        // Día 4 — Viena
        { id: 'd4-hundert', name: 'Hundertwasserhaus y Village', category: 'itinerary', city: 'vienna', day: 4, order: 1, lat: 48.2073, lng: 16.3941, time: '09:00', note: 'Arquitectura colorista y orgánica de Hundertwasser' },
        { id: 'd4-prater', name: 'Parque Prater y Noria Riesenrad', category: 'itinerary', city: 'vienna', day: 4, order: 2, lat: 48.2166, lng: 16.3959, time: '10:45', note: 'Alameda principal y noria histórica' },
        { id: 'd4-wu', name: 'Campus WU Wien (Zaha Hadid)', category: 'itinerary', city: 'vienna', day: 4, order: 3, lat: 48.2136, lng: 16.4086, time: '11:30', note: 'Arquitectura universitaria futurista junto al Prater' },
        { id: 'd4-naschmarkt', name: 'Naschmarkt y Pabellón de la Secesión', category: 'itinerary', city: 'vienna', day: 4, order: 4, lat: 48.1987, lng: 16.3636, time: '12:45', note: 'Mercado al aire libre ideal para comer barato en grupo' },
        { id: 'd4-prunksaal', name: 'Biblioteca Nacional (Prunksaal)', category: 'itinerary', city: 'vienna', day: 4, order: 5, lat: 48.2062, lng: 16.3665, time: '14:45', note: 'Sala Imperial barroca (10 € reducida) o barrio Spittelberg' },
        { id: 'd4-ikea', name: 'Azotea panorámica IKEA Westbahnhof', category: 'itinerary', city: 'vienna', day: 4, order: 6, lat: 48.1965, lng: 16.3389, time: '16:45', note: 'Vistas 360° gratuitas al atardecer a 6 min de casa' },
        { id: 'd4-schnitzel', name: 'Schnitzelwirt', category: 'itinerary', city: 'vienna', day: 4, order: 7, lat: 48.2020, lng: 16.3490, time: '19:30', note: 'Cena de despedida vienesa (reservar para 7)' },

        // Día 5 — Budapest
        { id: 'd5-bors', name: 'Bors Gastro Bar', category: 'itinerary', city: 'budapest', day: 5, order: 1, lat: 47.4979, lng: 19.0628, time: '14:30', note: 'Sopas calientes y baguettes cerca del alojamiento' },
        { id: 'd5-basilica', name: 'Basílica de San Esteban', category: 'itinerary', city: 'budapest', day: 5, order: 2, lat: 47.5009, lng: 19.0540, time: '15:30', note: 'Plaza peatonal y fachada neoclásica' },
        { id: 'd5-szabadsag', name: 'Plaza de la Libertad (Szabadság tér)', category: 'itinerary', city: 'budapest', day: 5, order: 3, lat: 47.5046, lng: 19.0505, time: '16:15', note: 'Monumento soviético y memorial histórico' },
        { id: 'd5-parlament', name: 'Parlamento de Hungría (Kossuth tér)', category: 'itinerary', city: 'budapest', day: 5, order: 4, lat: 47.5071, lng: 19.0457, time: '16:45', note: 'Encendido nocturno al atardecer (~16:50)' },
        { id: 'd5-shoes', name: 'Zapatos en el Danubio', category: 'itinerary', city: 'budapest', day: 5, order: 5, lat: 47.5039, lng: 19.0448, time: '17:25', note: 'Memorial en la orilla de Pest' },
        { id: 'd5-chain', name: 'Puente de las Cadenas', category: 'itinerary', city: 'budapest', day: 5, order: 6, lat: 47.4990, lng: 19.0437, time: '17:50', note: 'Paseo nocturno iluminado sobre el río' },
        { id: 'd5-frici', name: 'Frici Papa', category: 'itinerary', city: 'budapest', day: 5, order: 7, lat: 47.5022, lng: 19.0623, time: '19:00', note: 'Cantina húngara económica para los 7' },

        // Día 6 — Budapest
        { id: 'd6-market', name: 'Gran Mercado Central', category: 'itinerary', city: 'budapest', day: 6, order: 1, lat: 47.4870, lng: 19.0585, time: '09:15', note: 'Nagy Vásárcsarnok · pimentón, embutidos y lángos' },
        { id: 'd6-liberty', name: 'Puente de la Libertad', category: 'itinerary', city: 'budapest', day: 6, order: 2, lat: 47.4858, lng: 19.0550, time: '10:30', note: 'Cruce a pie hacia el lado de Buda' },
        { id: 'd6-citadella', name: 'Colina Gellért y Citadella', category: 'itinerary', city: 'budapest', day: 6, order: 3, lat: 47.4867, lng: 19.0468, time: '11:15', note: 'Estatua de la Libertad y miradores renovados gratuitos' },
        { id: 'd6-castle', name: 'Castillo de Buda (Várkert Bazár)', category: 'itinerary', city: 'budapest', day: 6, order: 4, lat: 47.4962, lng: 19.0396, time: '14:00', note: 'Subida gratis por escaleras mecánicas/ascensores' },
        { id: 'd6-bastion', name: 'Bastión de los Pescadores e Iglesia de Matías', category: 'itinerary', city: 'budapest', day: 6, order: 5, lat: 47.5022, lng: 19.0348, time: '16:00', note: 'Atardecer y encendido del Parlamento enfrente' },

        // Día 7 — Budapest
        { id: 'd7-andrassy', name: 'Avenida Andrássy y Metro M1', category: 'itinerary', city: 'budapest', day: 7, order: 1, lat: 47.5027, lng: 19.0583, time: '12:00', note: 'Línea histórica del Milenio (1896)' },
        { id: 'd7-heroes', name: 'Plaza de los Héroes (Hősök tere)', category: 'itinerary', city: 'budapest', day: 7, order: 2, lat: 47.5149, lng: 19.0779, time: '12:20', note: 'Monumento del Milenio y entrada a Városliget' },
        { id: 'd7-vajda', name: 'Castillo de Vajdahunyad y Pista de Hielo', category: 'itinerary', city: 'budapest', day: 7, order: 3, lat: 47.5152, lng: 19.0825, time: '13:00', note: 'Patio gratuito y estatua de Anonymus' },
        { id: 'd7-szechenyi', name: 'Balneario Széchenyi', category: 'itinerary', city: 'budapest', day: 7, order: 4, lat: 47.5186, lng: 19.0823, time: '14:15', note: 'Piscina termal exterior a 38 °C al anochecer' },
        { id: 'd7-karavan', name: 'Street Food Karaván', category: 'itinerary', city: 'budapest', day: 7, order: 5, lat: 47.4975, lng: 19.0631, time: '19:30', note: 'Patio de food trucks en Kazinczy u. 18' },

        // Día 8 — Budapest
        { id: 'd8-parlament-in', name: 'Interior del Parlamento (visita guiada)', category: 'itinerary', city: 'budapest', day: 8, order: 1, lat: 47.5074, lng: 19.0462, time: '10:00', note: 'Llevar DNI/pasaporte y carné universitario físicos' },
        { id: 'd8-vigado', name: 'Tranvía 2 · Vigadó tér y Váci utca', category: 'itinerary', city: 'budapest', day: 8, order: 2, lat: 47.4964, lng: 19.0504, time: '11:45', note: 'Ruta panorámica junto al Danubio, Princesita y Vörösmarty tér' },
        { id: 'd8-synagogue', name: 'Gran Sinagoga de Dohány y Barrio Judío', category: 'itinerary', city: 'budapest', day: 8, order: 3, lat: 47.4959, lng: 19.0606, time: '15:15', note: 'Fachada neomorisca (cerrada sábados) y arte urbano' },
        { id: 'd8-batthyany', name: 'Batthyány tér (vista frontal Parlamento)', category: 'itinerary', city: 'budapest', day: 8, order: 4, lat: 47.5063, lng: 19.0389, time: '16:45', note: 'Mejor foto nocturna simétrica del Parlamento / crucero' },

        // Ocio y Ruin Bars
        { id: 'nl-travelshack', name: 'Travel Shack (Gürtel)', category: 'nightlife', city: 'vienna', day: 1, lat: 48.1945, lng: 16.3388, note: 'Bar internacional junto al apartamento en Viena' },
        { id: 'nl-bermuda', name: 'Bermuda Dreieck (Schwedenplatz)', category: 'nightlife', city: 'vienna', day: 1, lat: 48.2116, lng: 16.3752, note: 'Zona de bares y pubs (Krah Krah) en el centro' },
        { id: 'nl-gozsdu', name: 'Gozsdu Udvar', category: 'nightlife', city: 'budapest', day: 5, lat: 47.4977, lng: 19.0580, note: 'Pasaje iluminado de bares a 2 min del apartamento' },
        { id: 'nl-morrisons', name: "Morrison's 2 (Crazy Thursday)", category: 'nightlife', city: 'budapest', day: 6, lat: 47.5117, lng: 19.0510, time: '20:30', note: 'Entrar antes de las 21:00 para barra libre 4.999 HUF (DNI físico)' },
        { id: 'nl-szimpla', name: 'Szimpla Kert', category: 'nightlife', city: 'budapest', day: 7, lat: 47.4969, lng: 19.0633, note: 'El Ruin Bar más emblemático de Budapest (Kazinczy u. 14)' },
        { id: 'nl-instant', name: 'Instant-Fogas', category: 'nightlife', city: 'budapest', day: 7, lat: 47.4998, lng: 19.0637, note: 'Macrocomplejo de Ruin Club abierto hasta las 06:00' },
        { id: 'nl-doboz', name: 'Doboz', category: 'nightlife', city: 'budapest', day: 7, lat: 47.4994, lng: 19.0644, note: 'Ruin Bar con gran patio interior en Klauzál u. 10' }
      ]
    }
  };

  function loadTripConfig() {
    var tripId = getTripId();
    // 1. Permite configuración JSON incrustada en cualquier página HTML
    var inlineJsonEl = document.getElementById('trip-tools-config');
    if (inlineJsonEl) {
      try {
        var parsed = JSON.parse(inlineJsonEl.textContent || '{}');
        if (parsed && typeof parsed === 'object') return parsed;
      } catch (e) {}
    }

    // 2. Catálogo integrado
    if (TRIP_PRESETS[tripId]) {
      return JSON.parse(JSON.stringify(TRIP_PRESETS[tripId]));
    }

    // 3. Fallback inteligente para viajes nuevos creados desde Atlas
    var heroTitle = (document.querySelector('.trip-hero-title') || {}).textContent || '';
    var heroCountry = (document.querySelector('.trip-hero-country') || {}).textContent || '';
    var combined = (heroTitle + ' ' + heroCountry).toLowerCase();

    var defaultFx = { from: 'USD', to: 'EUR', amount: 20 };
    if (combined.indexOf('hungr') !== -1 || combined.indexOf('budapest') !== -1) defaultFx = { from: 'HUF', to: 'EUR', amount: 5000 };
    else if (combined.indexOf('reino unido') !== -1 || combined.indexOf('londres') !== -1) defaultFx = { from: 'GBP', to: 'EUR', amount: 20 };
    else if (combined.indexOf('jap') !== -1 || combined.indexOf('tokio') !== -1) defaultFx = { from: 'JPY', to: 'EUR', amount: 2000 };
    else if (combined.indexOf('checa') !== -1 || combined.indexOf('praga') !== -1) defaultFx = { from: 'CZK', to: 'EUR', amount: 500 };
    else if (combined.indexOf('polonia') !== -1) defaultFx = { from: 'PLN', to: 'EUR', amount: 100 };
    else if (combined.indexOf('suiza') !== -1) defaultFx = { from: 'CHF', to: 'EUR', amount: 20 };

    return {
      defaultFx: defaultFx,
      autoGeocodeTitle: heroTitle.trim(),
      autoGeocodeCountry: heroCountry.trim(),
      cities: [],
      days: [],
      pois: []
    };
  }

  /* ======================================================================
     ESTILOS AUTOCONTENIDOS (COMPATIBLES CON LOS 6 TEMAS DE ATLAS)
     ====================================================================== */
  function injectStyles() {
    if (document.getElementById('trip-tools-styles')) return;
    var css = [
      '.trip-nav-actions { display:inline-flex; align-items:center; gap:8px; }',
      '.fx-nav-btn { display:inline-flex; align-items:center; justify-content:center; gap:4px; height:36px; padding:0 11px; border-radius:999px; background:var(--bg-surface); border:1px solid var(--border-subtle); color:var(--text-primary); font-size:12px; font-weight:700; box-shadow:var(--shadow-xs); cursor:pointer; transition:transform .15s ease, background .18s ease, color .18s ease; }',
      '.fx-nav-btn:hover { background:var(--accent-soft); color:var(--accent); }',
      '.fx-nav-btn:active { transform:scale(0.94); }',

      /* Conversor de divisas */
      '.fx-card { background:var(--bg-surface); border:1px solid var(--border-subtle); border-radius:var(--radius-lg); padding:18px; margin-bottom:16px; box-shadow:var(--shadow-sm); }',
      '.fx-header { display:flex; align-items:flex-start; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-bottom:12px; }',
      '.fx-title { margin:0; font-size:16px; font-weight:700; color:var(--text-primary); }',
      '.fx-meta { margin:2px 0 0; font-size:12px; color:var(--text-secondary); }',
      '.fx-refresh-btn { display:inline-flex; align-items:center; gap:6px; padding:6px 11px; border-radius:999px; background:var(--bg-surface-secondary); border:1px solid var(--border-subtle); color:var(--text-primary); font-size:12px; font-weight:600; cursor:pointer; transition:background .15s ease, color .15s ease; }',
      '.fx-refresh-btn:hover { background:var(--accent-soft); color:var(--accent); }',
      '.fx-refresh-btn.is-loading svg { animation:atlasSpin .85s linear infinite; }',
      '@keyframes atlasSpin { from { transform:rotate(0deg); } to { transform:rotate(360deg); } }',

      '.fx-grid { display:grid; grid-template-columns:1fr auto 1fr; gap:10px; align-items:center; }',
      '.fx-box { display:flex; flex-direction:column; gap:6px; padding:11px 12px; border-radius:14px; background:var(--bg-surface-secondary); border:1px solid var(--border-subtle); }',
      '.fx-box-top { display:flex; align-items:center; justify-content:space-between; gap:8px; }',
      '.fx-box-label { font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:.05em; color:var(--text-secondary); }',
      '.fx-select { padding:4px 8px; border-radius:8px; border:1px solid var(--border-subtle); background:var(--bg-surface); color:var(--text-primary); font-size:12.5px; font-weight:700; outline:none; }',
      '.fx-amount-input { width:100%; border:0; background:transparent; color:var(--text-primary); font-size:22px; font-weight:700; outline:none; padding:2px 0; }',
      '.fx-result-value { font-size:22px; font-weight:700; color:var(--accent); line-height:1.25; word-break:break-word; }',
      '.fx-swap-btn { width:38px; height:38px; border-radius:50%; background:var(--accent-soft); color:var(--accent); border:1px solid transparent; display:inline-flex; align-items:center; justify-content:center; cursor:pointer; transition:transform .2s ease, background .15s ease; }',
      '.fx-swap-btn:hover { background:var(--accent); color:#fff; }',
      '.fx-swap-btn:active { transform:rotate(180deg) scale(0.94); }',

      '.fx-presets { display:flex; flex-wrap:wrap; gap:6px; margin-top:11px; }',
      '.fx-preset-chip { padding:5px 10px; border-radius:999px; background:var(--bg-surface-secondary); border:1px solid var(--border-subtle); color:var(--text-secondary); font-size:12px; font-weight:600; cursor:pointer; transition:all .15s ease; }',
      '.fx-preset-chip:hover { background:var(--accent-soft); color:var(--accent); border-color:var(--accent); }',

      '.fx-footer { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-top:12px; padding-top:10px; border-top:1px solid var(--border-subtle); font-size:12px; color:var(--text-secondary); }',
      '.fx-rate-pill { font-weight:700; color:var(--text-primary); }',
      '.fx-use-btn { padding:6px 12px; border-radius:10px; background:var(--accent); color:#fff; font-size:12px; font-weight:600; border:0; cursor:pointer; }',
      '.fx-use-btn:hover { opacity:.92; }',

      /* Modal rápido de divisas */
      '.fx-modal-backdrop { position:fixed; inset:0; z-index:9990; background:rgba(0,0,0,.55); backdrop-filter:blur(5px); -webkit-backdrop-filter:blur(5px); display:flex; align-items:center; justify-content:center; padding:16px; }',
      '.fx-modal-backdrop[hidden] { display:none; }',
      '.fx-modal-dialog { width:100%; max-width:520px; border-radius:22px; background:var(--bg-surface); border:1px solid var(--border-subtle); box-shadow:var(--shadow-lg); overflow:hidden; }',
      '.fx-modal-head { display:flex; align-items:center; justify-content:space-between; padding:14px 18px; border-bottom:1px solid var(--border-subtle); }',
      '.fx-modal-head h3 { margin:0; font-size:16px; font-weight:700; }',
      '.fx-modal-body { padding:16px 18px 18px; }',
      '.fx-modal-body .fx-card { margin:0; padding:0; border:0; box-shadow:none; background:transparent; }',

      /* Previsión del tiempo por ciudad */
      '.wx-toolbar { display:flex; align-items:flex-start; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-bottom:14px; }',
      '.wx-overview-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(175px, 1fr)); gap:10px; margin-bottom:16px; }',
      '.wx-city-card { text-align:left; padding:13px 14px; border-radius:16px; background:var(--bg-surface); border:1.5px solid var(--border-subtle); box-shadow:var(--shadow-xs); cursor:pointer; transition:transform .15s ease, border-color .16s ease, background .16s ease; position:relative; }',
      '.wx-city-card:hover { transform:translateY(-2px); border-color:var(--border-strong); }',
      '.wx-city-card.active { border-color:var(--accent); background:var(--accent-soft); }',
      '.wx-city-top { display:flex; align-items:center; justify-content:space-between; gap:6px; }',
      '.wx-city-name { font-size:15px; font-weight:700; color:var(--text-primary); }',
      '.wx-city-icon { font-size:24px; line-height:1; }',
      '.wx-city-stay { font-size:11px; font-weight:600; color:var(--accent); margin-top:2px; }',
      '.wx-city-temp-row { display:flex; align-items:baseline; justify-content:space-between; margin-top:10px; }',
      '.wx-city-now { font-size:24px; font-weight:700; letter-spacing:-0.03em; color:var(--text-primary); }',
      '.wx-city-minmax { font-size:12px; color:var(--text-secondary); font-weight:600; }',
      '.wx-city-cond { font-size:12px; color:var(--text-secondary); margin-top:3px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }',
      '.wx-city-remove { position:absolute; top:8px; right:8px; width:22px; height:22px; border-radius:50%; background:var(--bg-surface-secondary); color:var(--text-secondary); font-size:11px; display:inline-flex; align-items:center; justify-content:center; }',

      '.wx-detail-hero { display:flex; align-items:center; justify-content:space-between; gap:16px; flex-wrap:wrap; padding-bottom:14px; border-bottom:1px solid var(--border-subtle); }',
      '.wx-detail-main { display:flex; align-items:center; gap:14px; }',
      '.wx-detail-emoji { font-size:46px; line-height:1; }',
      '.wx-detail-temp { font-size:38px; font-weight:700; letter-spacing:-0.03em; line-height:1; }',
      '.wx-detail-desc { font-size:14px; font-weight:600; color:var(--text-primary); margin-top:4px; }',
      '.wx-detail-sub { font-size:12.5px; color:var(--text-secondary); margin-top:2px; }',
      '.wx-metrics-grid { display:grid; grid-template-columns:repeat(2, minmax(110px, 1fr)); gap:8px; }',
      '.wx-metric { padding:8px 11px; border-radius:11px; background:var(--bg-surface-secondary); font-size:12px; color:var(--text-secondary); }',
      '.wx-metric strong { display:block; font-size:13.5px; color:var(--text-primary); margin-top:1px; }',

      '.wx-tip-banner { margin-top:12px; padding:10px 12px; border-radius:12px; background:var(--accent-soft); border-left:3px solid var(--accent); font-size:12.5px; color:var(--text-primary); line-height:1.45; }',
      '.wx-slots-grid { display:grid; grid-template-columns:repeat(4, 1fr); gap:8px; margin-top:14px; }',
      '.wx-slot { text-align:center; padding:10px 6px; border-radius:12px; background:var(--bg-surface-secondary); }',
      '.wx-slot-time { font-size:11.5px; font-weight:600; color:var(--text-secondary); }',
      '.wx-slot-icon { font-size:20px; margin:4px 0; }',
      '.wx-slot-temp { font-size:14px; font-weight:700; color:var(--text-primary); }',
      '.wx-slot-rain { font-size:11px; color:var(--accent); font-weight:600; margin-top:2px; }',

      '.wx-daily-header { display:flex; align-items:center; justify-content:space-between; gap:10px; margin:16px 0 10px; flex-wrap:wrap; }',
      '.wx-daily-list { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:7px; }',
      '.wx-day-row { display:grid; grid-template-columns:1.3fr auto auto 1.1fr; align-items:center; gap:10px; padding:10px 12px; border-radius:12px; background:var(--bg-surface-secondary); font-size:13px; }',
      '.wx-day-row.is-trip-day { background:var(--accent-soft); border:1px solid var(--accent); }',
      '.wx-day-name { font-weight:700; color:var(--text-primary); text-transform:capitalize; }',
      '.wx-day-badge { display:inline-block; margin-left:6px; font-size:10.5px; font-weight:700; padding:1px 6px; border-radius:999px; background:var(--accent); color:#fff; vertical-align:middle; }',
      '.wx-day-rain { font-size:12px; font-weight:600; color:var(--accent); min-width:44px; text-align:right; }',
      '.wx-temp-range { display:flex; align-items:center; gap:8px; justify-content:flex-end; font-weight:700; }',
      '.wx-temp-min { color:var(--text-secondary); font-weight:600; min-width:28px; text-align:right; }',
      '.wx-temp-max { color:var(--text-primary); min-width:28px; text-align:right; }',
      '.wx-temp-bar { flex:1; max-width:74px; height:6px; border-radius:999px; background:var(--border-subtle); position:relative; overflow:hidden; }',
      '.wx-temp-bar-fill { position:absolute; top:0; bottom:0; border-radius:999px; background:linear-gradient(90deg, #38bdf8, #f59e0b); }',

      '.wx-add-city-form { display:flex; gap:8px; margin-top:14px; }',
      '.wx-add-city-form input { flex:1; padding:9px 12px; border-radius:11px; border:1px solid var(--border-subtle); background:var(--bg-canvas); font-size:13.5px; outline:none; }',
      '.wx-add-city-form input:focus { border-color:var(--accent); }',

      /* Mapa unificado del viaje */
      '.umap-controls { display:flex; flex-direction:column; gap:10px; margin-bottom:12px; }',
      '.umap-row { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; }',
      '.umap-chips { display:flex; flex-wrap:wrap; gap:6px; }',
      '.umap-chip { display:inline-flex; align-items:center; gap:5px; padding:5px 11px; border-radius:999px; border:1px solid var(--border-subtle); background:var(--bg-surface-secondary); color:var(--text-secondary); font-size:12px; font-weight:600; cursor:pointer; transition:all .15s ease; }',
      '.umap-chip.active { background:var(--accent); border-color:var(--accent); color:#fff; }',
      '.umap-chip .umap-dot { width:8px; height:8px; border-radius:50%; display:inline-block; }',
      '.umap-chip.active .umap-dot { box-shadow:0 0 0 1.5px rgba(255,255,255,0.85); }',
      '.umap-select { padding:6px 10px; border-radius:10px; border:1px solid var(--border-subtle); background:var(--bg-canvas); color:var(--text-primary); font-size:12.5px; font-weight:600; outline:none; }',
      '.umap-actions { display:inline-flex; gap:6px; flex-wrap:wrap; }',
      '.umap-canvas { width:100%; height:430px; border-radius:16px; overflow:hidden; border:1px solid var(--border-subtle); background:var(--bg-surface-secondary); position:relative; z-index:1; isolation:isolate; }',
      '.umap-pin { width:28px; height:28px; border-radius:50% 50% 50% 4px; transform:rotate(-45deg); display:flex; align-items:center; justify-content:center; border:2px solid #fff; box-shadow:0 3px 10px rgba(0,0,0,.32); }',
      '.umap-pin span { transform:rotate(45deg); font-size:11px; font-weight:800; color:#fff; line-height:1; }',
      '.umap-list { list-style:none; margin:12px 0 0; padding:0; display:flex; flex-direction:column; gap:8px; max-height:360px; overflow-y:auto; }',
      '.umap-poi-row { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px 12px; border-radius:13px; background:var(--bg-surface-secondary); border:1px solid transparent; cursor:pointer; transition:border-color .15s ease; }',
      '.umap-poi-row:hover { border-color:var(--border-strong); }',
      '.umap-poi-left { display:flex; align-items:center; gap:10px; min-width:0; flex:1; }',
      '.umap-poi-badge { width:28px; height:28px; border-radius:9px; display:inline-flex; align-items:center; justify-content:center; color:#fff; font-size:12px; font-weight:800; flex-shrink:0; }',
      '.umap-poi-title { font-size:13.5px; font-weight:700; color:var(--text-primary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }',
      '.umap-poi-sub { font-size:12px; color:var(--text-secondary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-top:1px; }',

      /* Adaptación a temas personalizados */
      '[data-theme="cartoon"] .fx-card, [data-theme="cartoon"] .fx-box, [data-theme="cartoon"] .fx-modal-dialog, [data-theme="cartoon"] .wx-city-card, [data-theme="cartoon"] .wx-day-row, [data-theme="cartoon"] .wx-slot, [data-theme="cartoon"] .umap-canvas, [data-theme="cartoon"] .umap-poi-row, [data-theme="cartoon"] .umap-chip, [data-theme="cartoon"] .fx-preset-chip, [data-theme="cartoon"] .fx-nav-btn { border:2px solid #1E1B18; box-shadow:2.5px 2.5px 0 #1E1B18; }',
      '[data-theme="pixel"] .fx-card, [data-theme="pixel"] .fx-box, [data-theme="pixel"] .fx-modal-dialog, [data-theme="pixel"] .wx-city-card, [data-theme="pixel"] .wx-day-row, [data-theme="pixel"] .umap-canvas, [data-theme="pixel"] .umap-poi-row, [data-theme="pixel"] .umap-chip, [data-theme="pixel"] .fx-nav-btn { border:2px solid #F4F4F4; border-radius:0 !important; }',
      '[data-theme="journal"] .fx-card, [data-theme="journal"] .wx-city-card, [data-theme="journal"] .umap-canvas { border:1.5px dashed #9E8A6E; }',
      '[data-theme="cyber"] .umap-canvas .leaflet-tile-pane { filter:invert(94%) hue-rotate(180deg) saturate(1.25) brightness(0.88) contrast(1.05); }',
      '[data-theme="journal"] .umap-canvas .leaflet-tile-pane { filter:sepia(0.32) contrast(0.98) saturate(0.9); }',

      '@media (max-width: 640px) {',
      '  .fx-grid { grid-template-columns:1fr; }',
      '  .fx-swap-btn { justify-self:center; transform:rotate(90deg); }',
      '  .wx-slots-grid { grid-template-columns:repeat(2, 1fr); }',
      '  .wx-day-row { grid-template-columns:1fr auto auto; }',
      '  .wx-temp-bar { display:none; }',
      '  .umap-canvas { height:340px; }',
      '}'
    ].join('\n');

    var style = document.createElement('style');
    style.id = 'trip-tools-styles';
    style.textContent = css;
    document.head.appendChild(style);
  }

  /* ======================================================================
     1. MÓDULO: CONVERSOR DE DIVISAS RÁPIDO Y ACTUALIZABLE
     ====================================================================== */
  var CURRENCIES = [
    { code: 'EUR', name: 'Euro', symbol: '€', zeroDec: false },
    { code: 'HUF', name: 'Forinto húngaro', symbol: 'Ft', zeroDec: true },
    { code: 'USD', name: 'Dólar EE. UU.', symbol: '$', zeroDec: false },
    { code: 'GBP', name: 'Libra esterlina', symbol: '£', zeroDec: false },
    { code: 'CZK', name: 'Corona checa', symbol: 'Kč', zeroDec: false },
    { code: 'PLN', name: 'Złoty polaco', symbol: 'zł', zeroDec: false },
    { code: 'CHF', name: 'Franco suizo', symbol: 'Fr', zeroDec: false },
    { code: 'JPY', name: 'Yen japonés', symbol: '¥', zeroDec: true },
    { code: 'SEK', name: 'Corona sueca', symbol: 'kr', zeroDec: false },
    { code: 'NOK', name: 'Corona noruega', symbol: 'kr', zeroDec: false },
    { code: 'DKK', name: 'Corona danesa', symbol: 'kr', zeroDec: false },
    { code: 'RON', name: 'Leu rumano', symbol: 'lei', zeroDec: false },
    { code: 'TRY', name: 'Lira turca', symbol: '₺', zeroDec: false },
    { code: 'MXN', name: 'Peso mexicano', symbol: '$', zeroDec: false },
    { code: 'CAD', name: 'Dólar canadiense', symbol: '$', zeroDec: false },
    { code: 'AUD', name: 'Dólar australiano', symbol: '$', zeroDec: false }
  ];

  var DEFAULT_RATES_FROM_EUR = {
    EUR: 1,
    HUF: 400,
    USD: 1.08,
    GBP: 0.85,
    CZK: 25.2,
    PLN: 4.3,
    CHF: 0.94,
    JPY: 162,
    SEK: 11.4,
    NOK: 11.7,
    DKK: 7.46,
    RON: 4.97,
    TRY: 37.5,
    MXN: 21.5,
    CAD: 1.5,
    AUD: 1.65
  };

  function getCurrencyMeta(code) {
    return CURRENCIES.find(function (c) { return c.code === code; }) || { code: code, name: code, symbol: code, zeroDec: false };
  }

  function loadFxCache() {
    try {
      var raw = localStorage.getItem(FX_CACHE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.rates && typeof parsed.rates === 'object') {
          return {
            base: 'EUR',
            rates: Object.assign({}, DEFAULT_RATES_FROM_EUR, parsed.rates, { EUR: 1 }),
            updatedAt: parsed.updatedAt || 0,
            source: parsed.source || 'Caché local'
          };
        }
      }
    } catch (e) {}
    return {
      base: 'EUR',
      rates: Object.assign({}, DEFAULT_RATES_FROM_EUR),
      updatedAt: 0,
      source: 'Referencia offline'
    };
  }

  function saveFxCache(cache) {
    try {
      localStorage.setItem(FX_CACHE_KEY, JSON.stringify(cache));
    } catch (e) {}
  }

  function fetchLiveRates() {
    return fetch('https://api.frankfurter.app/latest?from=EUR', { headers: { Accept: 'application/json' } })
      .then(function (res) {
        if (!res.ok) throw new Error('Frankfurter HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (!data || !data.rates) throw new Error('Formato inesperado');
        return {
          base: 'EUR',
          rates: Object.assign({}, DEFAULT_RATES_FROM_EUR, data.rates, { EUR: 1 }),
          updatedAt: Date.now(),
          source: 'BCE (' + (data.date || 'en vivo') + ')'
        };
      })
      .catch(function () {
        return fetch('https://open.er-api.com/v6/latest/EUR', { headers: { Accept: 'application/json' } })
          .then(function (res) {
            if (!res.ok) throw new Error('ER-API HTTP ' + res.status);
            return res.json();
          })
          .then(function (data) {
            if (!data || !data.rates) throw new Error('Sin tipos');
            return {
              base: 'EUR',
              rates: Object.assign({}, DEFAULT_RATES_FROM_EUR, data.rates, { EUR: 1 }),
              updatedAt: Date.now(),
              source: 'Tipo de mercado'
            };
          });
      });
  }

  function getPresetsForCurrency(code) {
    if (code === 'HUF') return [500, 1000, 2000, 5000, 10000, 15000];
    if (code === 'JPY') return [500, 1000, 2000, 5000, 10000];
    if (code === 'CZK') return [100, 250, 500, 1000, 2000];
    if (code === 'TRY') return [100, 250, 500, 1000, 2500];
    if (code === 'PLN' || code === 'SEK' || code === 'NOK' || code === 'DKK' || code === 'RON') return [20, 50, 100, 200, 500];
    return [5, 10, 20, 50, 100];
  }

  function formatFxNumber(value, code) {
    var meta = getCurrencyMeta(code);
    var dec = meta.zeroDec ? 0 : 2;
    return Number(value || 0).toLocaleString('es-ES', {
      minimumFractionDigits: dec,
      maximumFractionDigits: dec
    });
  }

  function initCurrencyModule(config) {
    var fxCache = loadFxCache();
    var fxState = {
      from: (config.defaultFx && config.defaultFx.from) || 'HUF',
      to: (config.defaultFx && config.defaultFx.to) || 'EUR',
      amount: (config.defaultFx && config.defaultFx.amount) || 5000,
      loading: false
    };

    var widgets = [];

    function convertAmount(amount, fromCode, toCode) {
      var fromRate = Number(fxCache.rates[fromCode]) || 1;
      var toRate = Number(fxCache.rates[toCode]) || 1;
      return (amount / fromRate) * toRate;
    }

    function buildCurrencyOptionsHtml(selected) {
      return CURRENCIES.map(function (c) {
        return '<option value="' + c.code + '"' + (c.code === selected ? ' selected' : '') + '>' + c.code + ' (' + c.symbol + ')</option>';
      }).join('');
    }

    function buildWidgetHtml(instanceId, showUseInExpense) {
      return (
        '<div class="fx-card" data-fx-widget="' + instanceId + '">' +
          '<div class="fx-header">' +
            '<div>' +
              '<h2 class="fx-title">Conversor de divisas</h2>' +
              '<p class="fx-meta" data-fx-meta></p>' +
            '</div>' +
            '<button type="button" class="fx-refresh-btn" data-fx-refresh>' +
              '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>' +
              '<span>Actualizar</span>' +
            '</button>' +
          '</div>' +
          '<div class="fx-grid">' +
            '<div class="fx-box">' +
              '<div class="fx-box-top">' +
                '<span class="fx-box-label">Tienes</span>' +
                '<select class="fx-select" data-fx-from aria-label="Moneda origen">' + buildCurrencyOptionsHtml(fxState.from) + '</select>' +
              '</div>' +
              '<input type="number" inputmode="decimal" step="any" min="0" class="fx-amount-input tabular" data-fx-amount value="' + fxState.amount + '" aria-label="Cantidad a convertir">' +
            '</div>' +
            '<button type="button" class="fx-swap-btn" data-fx-swap aria-label="Invertir monedas" title="Invertir monedas">' +
              '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>' +
            '</button>' +
            '<div class="fx-box">' +
              '<div class="fx-box-top">' +
                '<span class="fx-box-label">Equivale a</span>' +
                '<select class="fx-select" data-fx-to aria-label="Moneda destino">' + buildCurrencyOptionsHtml(fxState.to) + '</select>' +
              '</div>' +
              '<div class="fx-result-value tabular" data-fx-result>—</div>' +
            '</div>' +
          '</div>' +
          '<div class="fx-presets tabular" data-fx-presets></div>' +
          '<div class="fx-footer tabular">' +
            '<span class="fx-rate-pill" data-fx-unit-rate></span>' +
            (showUseInExpense
              ? '<button type="button" class="fx-use-btn" data-fx-use-expense>Pasar a gastos</button>'
              : '<button type="button" class="fx-use-btn" data-fx-use-expense>Registrar como gasto</button>') +
          '</div>' +
        '</div>'
      );
    }

    function syncAllWidgets(skipInputEl) {
      var converted = convertAmount(fxState.amount, fxState.from, fxState.to);
      var toMeta = getCurrencyMeta(fxState.to);
      var fromMeta = getCurrencyMeta(fxState.from);
      var oneUnit = convertAmount(1, fxState.from, fxState.to);
      var inverseUnit = convertAmount(1, fxState.to, fxState.from);

      var unitText =
        oneUnit < 0.05
          ? '1 ' + fxState.to + ' = ' + inverseUnit.toLocaleString('es-ES', { maximumFractionDigits: 2 }) + ' ' + fxState.from
          : '1 ' + fxState.from + ' = ' + oneUnit.toLocaleString('es-ES', { maximumFractionDigits: 4 }) + ' ' + fxState.to;

      var metaText = fxCache.updatedAt
        ? fxCache.source + ' · ' + formatTimeAgo(fxCache.updatedAt) + (!navigator.onLine ? ' (sin conexión)' : '')
        : 'Tipos de referencia · Pulsa Actualizar con internet';

      var presets = getPresetsForCurrency(fxState.from);

      widgets.forEach(function (root) {
        var fromSel = root.querySelector('[data-fx-from]');
        var toSel = root.querySelector('[data-fx-to]');
        var amountInp = root.querySelector('[data-fx-amount]');
        var resultEl = root.querySelector('[data-fx-result]');
        var unitEl = root.querySelector('[data-fx-unit-rate]');
        var metaEl = root.querySelector('[data-fx-meta]');
        var presetsEl = root.querySelector('[data-fx-presets]');
        var refreshBtn = root.querySelector('[data-fx-refresh]');

        if (fromSel && fromSel.value !== fxState.from) fromSel.value = fxState.from;
        if (toSel && toSel.value !== fxState.to) toSel.value = fxState.to;
        if (amountInp && amountInp !== skipInputEl) amountInp.value = fxState.amount === 0 ? '' : fxState.amount;
        if (resultEl) resultEl.textContent = formatFxNumber(converted, fxState.to) + ' ' + toMeta.symbol;
        if (unitEl) unitEl.textContent = unitText;
        if (metaEl) metaEl.textContent = metaText;
        if (refreshBtn) {
          refreshBtn.classList.toggle('is-loading', fxState.loading);
          refreshBtn.disabled = fxState.loading;
        }
        if (presetsEl) {
          presetsEl.innerHTML = presets
            .map(function (val) {
              return (
                '<button type="button" class="fx-preset-chip" data-fx-preset="' +
                val +
                '">' +
                val.toLocaleString('es-ES') +
                ' ' +
                escapeHtml(fromMeta.symbol) +
                '</button>'
              );
            })
            .join('');
        }
      });
    }

    function refreshRates(manual) {
      if (fxState.loading) return;
      if (!navigator.onLine) {
        if (manual) showToast('Sin conexión: usando últimos tipos guardados');
        return;
      }
      fxState.loading = true;
      syncAllWidgets();

      fetchLiveRates()
        .then(function (fresh) {
          fxCache = fresh;
          saveFxCache(fxCache);
          window.dispatchEvent(new CustomEvent('atlas:rates-updated', { detail: fxCache }));
          if (manual) showToast('Tipos de cambio actualizados');
        })
        .catch(function () {
          if (manual) showToast('No se pudo actualizar el cambio ahora');
        })
        .finally(function () {
          fxState.loading = false;
          syncAllWidgets();
        });
    }

    function bindWidget(root, onUseInExpense) {
      widgets.push(root);

      root.addEventListener('input', function (e) {
        if (e.target.matches('[data-fx-amount]')) {
          var v = parseFloat(e.target.value);
          fxState.amount = Number.isFinite(v) && v >= 0 ? v : 0;
          syncAllWidgets(e.target);
        }
      });

      root.addEventListener('change', function (e) {
        if (e.target.matches('[data-fx-from]')) {
          fxState.from = e.target.value;
          syncAllWidgets();
        } else if (e.target.matches('[data-fx-to]')) {
          fxState.to = e.target.value;
          syncAllWidgets();
        }
      });

      root.addEventListener('click', function (e) {
        var swapBtn = e.target.closest('[data-fx-swap]');
        if (swapBtn) {
          var tmp = fxState.from;
          fxState.from = fxState.to;
          fxState.to = tmp;
          syncAllWidgets();
          return;
        }

        var presetBtn = e.target.closest('[data-fx-preset]');
        if (presetBtn) {
          fxState.amount = parseFloat(presetBtn.getAttribute('data-fx-preset')) || 0;
          syncAllWidgets();
          return;
        }

        var refreshBtn = e.target.closest('[data-fx-refresh]');
        if (refreshBtn) {
          refreshRates(true);
          return;
        }

        var useBtn = e.target.closest('[data-fx-use-expense]');
        if (useBtn) {
          onUseInExpense();
        }
      });
    }

    function sendToExpenseForm() {
      var modal = document.getElementById('fx-quick-modal');
      if (modal) modal.hidden = true;
      document.body.style.overflow = '';

      if (typeof window.__ATLAS_SWITCH_TAB__ === 'function') {
        window.__ATLAS_SWITCH_TAB__('expenses');
      }

      var amountInput = document.getElementById('expense-amount');
      var currencySelect = document.getElementById('expense-currency');
      var titleInput = document.getElementById('expense-title');

      if (currencySelect) {
        var exists = Array.from(currencySelect.options).some(function (opt) {
          return opt.value === fxState.from;
        });
        if (!exists) {
          var meta = getCurrencyMeta(fxState.from);
          var opt = document.createElement('option');
          opt.value = fxState.from;
          opt.textContent = fxState.from + ' (' + meta.symbol + ')';
          currencySelect.appendChild(opt);
        }
        currencySelect.value = fxState.from;
      }

      if (amountInput && fxState.amount > 0) {
        amountInput.value = fxState.amount;
      }

      if (titleInput) {
        titleInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(function () { titleInput.focus(); }, 200);
      }

      showToast('Importe copiado al formulario de gastos');
    }

    // A) Insertar tarjeta dentro de la pestaña Gastos
    var expensesPanel = document.querySelector('.trip-tab-panel[data-panel="expenses"]');
    if (expensesPanel && !document.getElementById('trip-fx-inline-root')) {
      var inlineWrap = document.createElement('div');
      inlineWrap.id = 'trip-fx-inline-root';
      inlineWrap.innerHTML = buildWidgetHtml('inline', true);
      expensesPanel.insertBefore(inlineWrap, expensesPanel.firstChild);
      bindWidget(inlineWrap, sendToExpenseForm);
    }

    // B) Insertar botón rápido en la barra superior + modal accesible desde cualquier pestaña
    var navInner = document.querySelector('.trip-page-nav-inner');
    var shareBtn = document.getElementById('btn-share-trip');
    if (navInner && !document.getElementById('btn-open-fx-modal')) {
      var fxNavBtn = document.createElement('button');
      fxNavBtn.type = 'button';
      fxNavBtn.id = 'btn-open-fx-modal';
      fxNavBtn.className = 'fx-nav-btn';
      fxNavBtn.setAttribute('aria-label', 'Conversor rápido de divisas');
      fxNavBtn.innerHTML =
        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>' +
        '<span>Divisas</span>';

      if (shareBtn && shareBtn.parentNode === navInner) {
        var actionsWrap = document.createElement('div');
        actionsWrap.className = 'trip-nav-actions';
        navInner.insertBefore(actionsWrap, shareBtn);
        actionsWrap.appendChild(fxNavBtn);
        actionsWrap.appendChild(shareBtn);
      } else {
        navInner.appendChild(fxNavBtn);
      }

      var modal = document.createElement('div');
      modal.id = 'fx-quick-modal';
      modal.className = 'fx-modal-backdrop';
      modal.hidden = true;
      modal.innerHTML =
        '<div class="fx-modal-dialog" role="dialog" aria-modal="true" aria-label="Conversor rápido de divisas">' +
          '<div class="fx-modal-head">' +
            '<h3>Conversor rápido</h3>' +
            '<button type="button" class="icon-btn" id="fx-modal-close" aria-label="Cerrar">' +
              '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>' +
            '</button>' +
          '</div>' +
          '<div class="fx-modal-body">' + buildWidgetHtml('modal', false) + '</div>' +
        '</div>';
      document.body.appendChild(modal);

      bindWidget(modal.querySelector('.fx-modal-body'), sendToExpenseForm);

      var closeModal = function () {
        modal.hidden = true;
        document.body.style.overflow = '';
      };

      fxNavBtn.addEventListener('click', function () {
        modal.hidden = false;
        document.body.style.overflow = 'hidden';
        syncAllWidgets();
        var inp = modal.querySelector('[data-fx-amount]');
        if (inp) setTimeout(function () { inp.focus(); inp.select(); }, 60);
      });

      modal.querySelector('#fx-modal-close').addEventListener('click', closeModal);
      modal.addEventListener('click', function (e) {
        if (e.target === modal) closeModal();
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !modal.hidden) closeModal();
      });
    }

    syncAllWidgets();

    // Actualizar automáticamente en segundo plano si no hay caché o tiene más de 6 horas
    var SIX_HOURS = 6 * 60 * 60 * 1000;
    if (navigator.onLine && (!fxCache.updatedAt || Date.now() - fxCache.updatedAt > SIX_HOURS)) {
      refreshRates(false);
    }

    window.__ATLAS_FX__ = {
      refresh: function () { refreshRates(true); },
      getRates: function () { return fxCache; }
    };
  }

  /* ======================================================================
     2. MÓDULO: PREVISIÓN DEL TIEMPO POR CIUDAD (OPEN-METEO)
     ====================================================================== */
  function describeWmoCode(code) {
    var map = {
      0: { icon: '☀️', label: 'Despejado' },
      1: { icon: '🌤️', label: 'Mayormente despejado' },
      2: { icon: '⛅', label: 'Parcialmente nublado' },
      3: { icon: '☁️', label: 'Nublado' },
      45: { icon: '🌫️', label: 'Niebla' },
      48: { icon: '🌫️', label: 'Niebla con escarcha' },
      51: { icon: '🌦️', label: 'Llovizna ligera' },
      53: { icon: '🌦️', label: 'Llovizna moderada' },
      55: { icon: '🌧️', label: 'Llovizna intensa' },
      56: { icon: '🌧️', label: 'Llovizna helada' },
      57: { icon: '🌧️', label: 'Llovizna helada fuerte' },
      61: { icon: '🌧️', label: 'Lluvia ligera' },
      63: { icon: '🌧️', label: 'Lluvia moderada' },
      65: { icon: '🌧️', label: 'Lluvia intensa' },
      66: { icon: '🌨️', label: 'Lluvia helada' },
      67: { icon: '🌨️', label: 'Lluvia helada fuerte' },
      71: { icon: '🌨️', label: 'Nieve ligera' },
      73: { icon: '❄️', label: 'Nieve moderada' },
      75: { icon: '❄️', label: 'Nevada intensa' },
      77: { icon: '🌨️', label: 'Granizo fino' },
      80: { icon: '🌦️', label: 'Chubascos ligeros' },
      81: { icon: '🌧️', label: 'Chubascos moderados' },
      82: { icon: '⛈️', label: 'Chubascos fuertes' },
      85: { icon: '🌨️', label: 'Chubascos de nieve' },
      86: { icon: '❄️', label: 'Nevadas fuertes' },
      95: { icon: '⛈️', label: 'Tormenta' },
      96: { icon: '⛈️', label: 'Tormenta con granizo' },
      99: { icon: '⛈️', label: 'Tormenta severa' }
    };
    return map[code] || { icon: '🌡️', label: 'Variable' };
  }

  function loadWeatherCache() {
    try {
      return JSON.parse(localStorage.getItem(WEATHER_CACHE_KEY) || '{}') || {};
    } catch (e) {
      return {};
    }
  }

  function saveWeatherCache(cache) {
    try {
      localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(cache));
    } catch (e) {}
  }

  function fetchCityForecast(city) {
    var url =
      'https://api.open-meteo.com/v1/forecast?latitude=' +
      encodeURIComponent(city.lat) +
      '&longitude=' +
      encodeURIComponent(city.lon) +
      '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,precipitation' +
      '&hourly=temperature_2m,weather_code,precipitation_probability' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,sunrise,sunset' +
      '&timezone=auto&forecast_days=14';

    return fetch(url, { headers: { Accept: 'application/json' } })
      .then(function (res) {
        if (!res.ok) throw new Error('Open-Meteo HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        return {
          fetchedAt: Date.now(),
          current: data.current || {},
          hourly: data.hourly || {},
          daily: data.daily || {}
        };
      });
  }

  function geocodeCityName(query) {
    var url =
      'https://geocoding-api.open-meteo.com/v1/search?name=' +
      encodeURIComponent(query) +
      '&count=1&language=es&format=json';
    return fetch(url, { headers: { Accept: 'application/json' } })
      .then(function (res) {
        if (!res.ok) throw new Error('Geocoding HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (!data || !Array.isArray(data.results) || !data.results.length) return null;
        var r = data.results[0];
        return {
          id: 'custom-' + r.id,
          name: r.name,
          country: r.country || '',
          lat: r.latitude,
          lon: r.longitude,
          zoom: 13,
          stayLabel: r.country || 'Ciudad añadida',
          custom: true
        };
      });
  }

  function initWeatherModule(panel, config) {
    var tripId = getTripId();
    var customCitiesKey = 'atlas_weather_custom_cities_' + tripId + '_v1';

    function loadCustomCities() {
      try {
        var arr = JSON.parse(localStorage.getItem(customCitiesKey) || '[]');
        return Array.isArray(arr) ? arr : [];
      } catch (e) {
        return [];
      }
    }

    function saveCustomCities(list) {
      try {
        localStorage.setItem(customCitiesKey, JSON.stringify(list));
      } catch (e) {}
    }

    var baseCities = Array.isArray(config.cities) ? config.cities.slice() : [];
    var customCities = loadCustomCities();
    var cities = baseCities.concat(customCities);
    var activeCityId = cities[0] ? cities[0].id : null;
    var show14Days = false;
    var weatherCache = loadWeatherCache();
    var isRefreshing = false;

    panel.innerHTML =
      '<div class="card-panel" style="margin-bottom:16px;">' +
        '<div class="wx-toolbar">' +
          '<div>' +
            '<h2 style="margin:0;font-size:16px;">Previsión del tiempo por ciudad</h2>' +
            '<p class="fx-meta" id="wx-status-line">Cargando previsión...</p>' +
          '</div>' +
          '<button type="button" class="fx-refresh-btn" id="wx-refresh-btn">' +
            '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>' +
            '<span>Actualizar</span>' +
          '</button>' +
        '</div>' +
        '<div class="wx-overview-grid" id="wx-overview-grid"></div>' +
        '<form class="wx-add-city-form" id="wx-add-city-form">' +
          '<input type="text" id="wx-add-city-input" placeholder="Añadir otra ciudad (ej. Praga, Salzburgo, Madrid)..." required>' +
          '<button type="submit" class="btn btn-secondary" id="wx-add-city-btn">Añadir</button>' +
        '</form>' +
      '</div>' +
      '<div class="card-panel" id="wx-detail-panel"></div>';

    var statusLine = panel.querySelector('#wx-status-line');
    var refreshBtn = panel.querySelector('#wx-refresh-btn');
    var overviewGrid = panel.querySelector('#wx-overview-grid');
    var detailPanel = panel.querySelector('#wx-detail-panel');
    var addCityForm = panel.querySelector('#wx-add-city-form');
    var addCityInput = panel.querySelector('#wx-add-city-input');
    var addCityBtn = panel.querySelector('#wx-add-city-btn');

    function getCacheKey(city) {
      return city.lat.toFixed(3) + ',' + city.lon.toFixed(3);
    }

    function buildAdvice(current, daily) {
      var tips = [];
      var tempNow = current.temperature_2m;
      var minToday = daily.temperature_2m_min ? daily.temperature_2m_min[0] : tempNow;
      var maxRain = daily.precipitation_probability_max ? daily.precipitation_probability_max[0] : 0;
      var wind = daily.wind_speed_10m_max ? daily.wind_speed_10m_max[0] : 0;

      if (typeof minToday === 'number' && minToday <= 2) {
        tips.push('Frío intenso (mín. ' + Math.round(minToday) + ' °C): abrigo térmico, guantes y gorro recomendados.');
      } else if (typeof minToday === 'number' && minToday <= 10) {
        tips.push('Ambiente fresco: viste por capas.');
      }
      if (maxRain >= 45) {
        tips.push('Probabilidad de lluvia/nieve del ' + Math.round(maxRain) + '% hoy: lleva paraguas o chubasquero.');
      }
      if (wind >= 30) {
        tips.push('Rachas de viento fuertes (' + Math.round(wind) + ' km/h): la sensación térmica será más baja.');
      }
      return tips.length ? tips.join(' ') : 'Condiciones cómodas para caminar y hacer turismo al aire libre.';
    }

    function renderWeather() {
      refreshBtn.classList.toggle('is-loading', isRefreshing);
      refreshBtn.disabled = isRefreshing;

      if (!cities.length) {
        statusLine.textContent = 'Añade una ciudad para consultar la previsión.';
        overviewGrid.innerHTML = '';
        detailPanel.innerHTML = '<div class="expense-empty">Todavía no hay ciudades configuradas en este viaje. Usa el buscador superior para añadir tu destino.</div>';
        return;
      }

      if (!activeCityId || !cities.some(function (c) { return c.id === activeCityId; })) {
        activeCityId = cities[0].id;
      }

      var latestFetch = 0;
      overviewGrid.innerHTML = cities
        .map(function (city) {
          var data = weatherCache[getCacheKey(city)];
          if (data && data.fetchedAt > latestFetch) latestFetch = data.fetchedAt;
          var isActive = city.id === activeCityId;
          var wmo = data && data.current ? describeWmoCode(data.current.weather_code) : { icon: '⏳', label: 'Sin datos' };
          var nowTemp = data && data.current && typeof data.current.temperature_2m === 'number'
            ? Math.round(data.current.temperature_2m) + '°'
            : '—';
          var minMax =
            data && data.daily && data.daily.temperature_2m_min
              ? Math.round(data.daily.temperature_2m_min[0]) + '° / ' + Math.round(data.daily.temperature_2m_max[0]) + '°'
              : '—';

          return (
            '<div class="wx-city-card' + (isActive ? ' active' : '') + '" role="button" tabindex="0" data-wx-select="' + escapeHtml(city.id) + '">' +
              (city.custom
                ? '<button type="button" class="wx-city-remove" data-wx-remove="' + escapeHtml(city.id) + '" aria-label="Quitar ciudad">✕</button>'
                : '') +
              '<div class="wx-city-top">' +
                '<div>' +
                  '<div class="wx-city-name">' + escapeHtml(city.name) + '</div>' +
                  '<div class="wx-city-stay">' + escapeHtml(city.stayLabel || city.country || '') + '</div>' +
                '</div>' +
                '<span class="wx-city-icon">' + wmo.icon + '</span>' +
              '</div>' +
              '<div class="wx-city-temp-row tabular">' +
                '<span class="wx-city-now">' + nowTemp + '</span>' +
                '<span class="wx-city-minmax">' + minMax + '</span>' +
              '</div>' +
              '<div class="wx-city-cond">' + escapeHtml(wmo.label) + '</div>' +
            '</div>'
          );
        })
        .join('');

      statusLine.textContent = latestFetch
        ? 'Open-Meteo · Actualizado ' + formatTimeAgo(latestFetch) + (!navigator.onLine ? ' (caché sin conexión)' : '')
        : (!navigator.onLine ? 'Sin conexión a internet para consultar el tiempo' : 'Pulsa Actualizar para cargar el tiempo');

      var activeCity = cities.find(function (c) { return c.id === activeCityId; }) || cities[0];
      var data = weatherCache[getCacheKey(activeCity)];

      if (!data || !data.daily || !Array.isArray(data.daily.time)) {
        detailPanel.innerHTML =
          '<div class="expense-empty">' +
          (navigator.onLine
            ? 'Cargando previsión detallada de ' + escapeHtml(activeCity.name) + '...'
            : 'Sin conexión y sin previsión guardada para ' + escapeHtml(activeCity.name) + '.') +
          '</div>';
        return;
      }

      var cur = data.current || {};
      var daily = data.daily;
      var hourly = data.hourly || {};
      var curWmo = describeWmoCode(cur.weather_code);

      // Franjas de hoy: 09:00, 14:00, 18:00, 22:00
      var todayIso = daily.time[0];
      var targetHours = [
        { hour: '09:00', label: 'Mañana' },
        { hour: '14:00', label: 'Mediodía' },
        { hour: '18:00', label: 'Tarde' },
        { hour: '22:00', label: 'Noche' }
      ];
      var slotsHtml = targetHours
        .map(function (slot) {
          var key = todayIso + 'T' + slot.hour;
          var idx = Array.isArray(hourly.time) ? hourly.time.indexOf(key) : -1;
          var temp = idx !== -1 && hourly.temperature_2m ? Math.round(hourly.temperature_2m[idx]) + '°' : '—';
          var rain = idx !== -1 && hourly.precipitation_probability ? Math.round(hourly.precipitation_probability[idx]) + '%' : '—';
          var icon = idx !== -1 && hourly.weather_code ? describeWmoCode(hourly.weather_code[idx]).icon : '🌡️';
          return (
            '<div class="wx-slot tabular">' +
              '<div class="wx-slot-time">' + slot.label + ' · ' + slot.hour + '</div>' +
              '<div class="wx-slot-icon">' + icon + '</div>' +
              '<div class="wx-slot-temp">' + temp + '</div>' +
              '<div class="wx-slot-rain">💧 ' + rain + '</div>' +
            '</div>'
          );
        })
        .join('');

      // Calcular escala min/max global para las barras de temperatura
      var dayCount = show14Days ? Math.min(14, daily.time.length) : Math.min(7, daily.time.length);
      var allMin = Math.min.apply(null, daily.temperature_2m_min.slice(0, dayCount));
      var allMax = Math.max.apply(null, daily.temperature_2m_max.slice(0, dayCount));
      var span = Math.max(1, allMax - allMin);

      var hasOverlapWithTrip = false;
      var daysHtml = daily.time
        .slice(0, dayCount)
        .map(function (iso, idx) {
          var dObj = new Date(iso + 'T12:00:00');
          var dayName =
            idx === 0
              ? 'Hoy'
              : idx === 1
                ? 'Mañana'
                : dObj.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
          var w = describeWmoCode(daily.weather_code[idx]);
          var tMin = Math.round(daily.temperature_2m_min[idx]);
          var tMax = Math.round(daily.temperature_2m_max[idx]);
          var rainPct = Math.round(daily.precipitation_probability_max[idx] || 0);
          var leftPct = ((daily.temperature_2m_min[idx] - allMin) / span) * 100;
          var widthPct = Math.max(8, ((daily.temperature_2m_max[idx] - daily.temperature_2m_min[idx]) / span) * 100);

          var isTripDay =
            activeCity.startDate &&
            activeCity.endDate &&
            iso >= activeCity.startDate &&
            iso <= activeCity.endDate;
          if (isTripDay) hasOverlapWithTrip = true;

          return (
            '<li class="wx-day-row tabular' + (isTripDay ? ' is-trip-day' : '') + '">' +
              '<div>' +
                '<span class="wx-day-name">' + escapeHtml(dayName) + '</span>' +
                (isTripDay ? '<span class="wx-day-badge">En viaje</span>' : '') +
              '</div>' +
              '<span title="' + escapeHtml(w.label) + '" style="font-size:19px;line-height:1;">' + w.icon + '</span>' +
              '<span class="wx-day-rain">' + (rainPct > 0 ? '💧 ' + rainPct + '%' : '—') + '</span>' +
              '<div class="wx-temp-range">' +
                '<span class="wx-temp-min">' + tMin + '°</span>' +
                '<div class="wx-temp-bar"><div class="wx-temp-bar-fill" style="left:' + leftPct.toFixed(1) + '%;width:' + widthPct.toFixed(1) + '%;"></div></div>' +
                '<span class="wx-temp-max">' + tMax + '°</span>' +
              '</div>' +
            '</li>'
          );
        })
        .join('');

      var sunrise = daily.sunrise && daily.sunrise[0] ? daily.sunrise[0].slice(11, 16) : '—';
      var sunset = daily.sunset && daily.sunset[0] ? daily.sunset[0].slice(11, 16) : '—';
      var tripWindowNote =
        activeCity.startDate && !hasOverlapWithTrip
          ? ' Mostrando previsión en vivo; los días exactos de tu estancia (' + escapeHtml(activeCity.stayLabel) + ') se marcarán automáticamente 14 días antes.'
          : '';

      detailPanel.innerHTML =
        '<div class="wx-detail-hero">' +
          '<div class="wx-detail-main">' +
            '<span class="wx-detail-emoji">' + curWmo.icon + '</span>' +
            '<div>' +
              '<div class="wx-detail-temp tabular">' + (typeof cur.temperature_2m === 'number' ? Math.round(cur.temperature_2m) + '°C' : '—') + '</div>' +
              '<div class="wx-detail-desc">' + escapeHtml(activeCity.name) + ' · ' + escapeHtml(curWmo.label) + '</div>' +
              '<div class="wx-detail-sub tabular">Sensación térmica: ' + (typeof cur.apparent_temperature === 'number' ? Math.round(cur.apparent_temperature) + '°C' : '—') + '</div>' +
            '</div>' +
          '</div>' +
          '<div class="wx-metrics-grid tabular">' +
            '<div class="wx-metric">Viento<strong>' + Math.round(cur.wind_speed_10m || 0) + ' km/h</strong></div>' +
            '<div class="wx-metric">Humedad<strong>' + Math.round(cur.relative_humidity_2m || 0) + '%</strong></div>' +
            '<div class="wx-metric">Amanecer<strong>' + sunrise + '</strong></div>' +
            '<div class="wx-metric">Atardecer<strong>' + sunset + '</strong></div>' +
          '</div>' +
        '</div>' +
        '<div class="wx-tip-banner">' + escapeHtml(buildAdvice(cur, daily)) + tripWindowNote + '</div>' +
        '<div class="wx-slots-grid">' + slotsHtml + '</div>' +
        '<div class="wx-daily-header">' +
          '<h3 style="margin:0;font-size:15px;">Próximos ' + dayCount + ' días</h3>' +
          '<button type="button" class="fx-refresh-btn" id="wx-toggle-days">' + (show14Days ? 'Ver 7 días' : 'Ver 14 días') + '</button>' +
        '</div>' +
        '<ul class="wx-daily-list">' + daysHtml + '</ul>';

      var toggleBtn = detailPanel.querySelector('#wx-toggle-days');
      if (toggleBtn) {
        toggleBtn.addEventListener('click', function () {
          show14Days = !show14Days;
          renderWeather();
        });
      }
    }

    function refreshAllCities(manual) {
      if (isRefreshing || !cities.length) return;
      if (!navigator.onLine) {
        if (manual) showToast('Sin conexión: mostrando última previsión guardada');
        renderWeather();
        return;
      }

      isRefreshing = true;
      renderWeather();

      Promise.all(
        cities.map(function (city) {
          return fetchCityForecast(city)
            .then(function (result) {
              weatherCache[getCacheKey(city)] = result;
            })
            .catch(function () {});
        })
      ).finally(function () {
        saveWeatherCache(weatherCache);
        isRefreshing = false;
        renderWeather();
        if (manual) showToast('Previsión meteorológica actualizada');
      });
    }

    overviewGrid.addEventListener('click', function (e) {
      var removeBtn = e.target.closest('[data-wx-remove]');
      if (removeBtn) {
        e.stopPropagation();
        var remId = removeBtn.getAttribute('data-wx-remove');
        customCities = customCities.filter(function (c) { return c.id !== remId; });
        saveCustomCities(customCities);
        cities = baseCities.concat(customCities);
        if (activeCityId === remId) activeCityId = cities[0] ? cities[0].id : null;
        renderWeather();
        showToast('Ciudad eliminada');
        return;
      }

      var card = e.target.closest('[data-wx-select]');
      if (card) {
        activeCityId = card.getAttribute('data-wx-select');
        renderWeather();
      }
    });

    refreshBtn.addEventListener('click', function () {
      refreshAllCities(true);
    });

    addCityForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var q = addCityInput.value.trim();
      if (!q) return;
      if (!navigator.onLine) {
        showToast('Necesitas internet para buscar una ciudad nueva');
        return;
      }

      addCityBtn.disabled = true;
      addCityBtn.textContent = 'Buscando...';

      geocodeCityName(q)
        .then(function (found) {
          if (!found) {
            showToast('No encontré esa ciudad');
            return;
          }
          if (!cities.some(function (c) { return c.id === found.id; })) {
            customCities.push(found);
            saveCustomCities(customCities);
            cities = baseCities.concat(customCities);
          }
          activeCityId = found.id;
          addCityInput.value = '';
          return fetchCityForecast(found).then(function (res) {
            weatherCache[getCacheKey(found)] = res;
            saveWeatherCache(weatherCache);
            renderWeather();
            showToast(found.name + ' añadida');
          });
        })
        .catch(function () {
          showToast('Error al buscar la ciudad');
        })
        .finally(function () {
          addCityBtn.disabled = false;
          addCityBtn.textContent = 'Añadir';
        });
    });

    // Si es un viaje nuevo sin ciudades preconfiguradas, geocodifica automáticamente el título
    var autoLoaded = false;
    window.addEventListener('atlas:tab-changed', function (e) {
      if (!e.detail || e.detail.tab !== 'weather') return;

      if (!cities.length && config.autoGeocodeTitle && !autoLoaded && navigator.onLine) {
        autoLoaded = true;
        geocodeCityName(config.autoGeocodeTitle)
          .then(function (found) {
            if (!found) return;
            found.custom = true;
            customCities.push(found);
            saveCustomCities(customCities);
            cities = baseCities.concat(customCities);
            activeCityId = found.id;
            refreshAllCities(false);
          })
          .catch(function () {});
        return;
      }

      var ONE_HOUR = 60 * 60 * 1000;
      var needsRefresh = cities.some(function (c) {
        var entry = weatherCache[getCacheKey(c)];
        return !entry || Date.now() - entry.fetchedAt > ONE_HOUR;
      });
      if (needsRefresh && navigator.onLine) {
        refreshAllCities(false);
      } else {
        renderWeather();
      }
    });

    renderWeather();
  }

  /* ======================================================================
     3. MÓDULO: MAPA UNIFICADO DEL VIAJE (LEAFLET + OPENSTREETMAP)
     ====================================================================== */
  var CATEGORY_META = {
    itinerary: { label: 'Itinerario', color: '#0071E3', short: '★' },
    stay: { label: 'Alojamiento', color: '#10B981', short: '⌂' },
    transport: { label: 'Transporte', color: '#6366F1', short: '✈' },
    restaurant: { label: 'Restaurantes', color: '#F59E0B', short: '🍽' },
    nightlife: { label: 'Ocio / Bares', color: '#EC4899', short: '🍸' }
  };

  function initUnifiedMapModule(panel, config) {
    var cities = Array.isArray(config.cities) ? config.cities : [];
    var days = Array.isArray(config.days) ? config.days : [];
    var basePois = Array.isArray(config.pois) ? config.pois : [];

    var activeCity = 'ALL';
    var activeDay = 'ALL';
    var activeLayers = {
      itinerary: true,
      stay: true,
      transport: true,
      restaurant: true,
      nightlife: true,
      route: true
    };

    var map = null;
    var markersLayer = null;
    var routeLayer = null;
    var userLocMarker = null;
    var markerById = new Map();

    var dayOptionsHtml =
      '<option value="ALL">Todos los días</option>' +
      days
        .map(function (d) {
          return '<option value="' + d.id + '">' + escapeHtml(d.label) + '</option>';
        })
        .join('');

    var cityChipsHtml =
      '<button type="button" class="umap-chip active" data-umap-city="ALL">Todo el viaje</button>' +
      cities
        .map(function (c) {
          return '<button type="button" class="umap-chip" data-umap-city="' + escapeHtml(c.id) + '">' + escapeHtml(c.name) + '</button>';
        })
        .join('');

    var layerChipsHtml = Object.keys(CATEGORY_META)
      .map(function (key) {
        var meta = CATEGORY_META[key];
        return (
          '<button type="button" class="umap-chip active" data-umap-layer="' + key + '">' +
            '<span class="umap-dot" style="background:' + meta.color + ';"></span>' +
            escapeHtml(meta.label) +
          '</button>'
        );
      })
      .join('') +
      '<button type="button" class="umap-chip active" data-umap-layer="route">Ruta del día</button>';

    panel.innerHTML =
      '<div class="card-panel">' +
        '<div class="umap-controls">' +
          '<div class="umap-row">' +
            '<div>' +
              '<h2 style="margin:0;font-size:16px;">Mapa unificado del viaje</h2>' +
              '<p class="fx-meta" id="umap-count-label">Itinerario, alojamientos, transporte, bares y restaurantes guardados.</p>' +
            '</div>' +
            '<div class="umap-actions">' +
              '<button type="button" class="fx-refresh-btn" id="umap-locate-btn">Mi ubicación</button>' +
              '<button type="button" class="fx-refresh-btn" id="umap-fit-btn">Encuadrar</button>' +
            '</div>' +
          '</div>' +
          '<div class="umap-row">' +
            '<div class="umap-chips" id="umap-city-chips">' + cityChipsHtml + '</div>' +
            (days.length
              ? '<select class="umap-select" id="umap-day-select" aria-label="Filtrar por día">' + dayOptionsHtml + '</select>'
              : '') +
          '</div>' +
          '<div class="umap-chips" id="umap-layer-chips">' + layerChipsHtml + '</div>' +
        '</div>' +
        '<div class="umap-canvas" id="unified-trip-map" aria-label="Mapa unificado del viaje"></div>' +
        '<ul class="umap-list" id="umap-poi-list"></ul>' +
      '</div>';

    var mapEl = panel.querySelector('#unified-trip-map');
    var listEl = panel.querySelector('#umap-poi-list');
    var countLabel = panel.querySelector('#umap-count-label');
    var cityChipsEl = panel.querySelector('#umap-city-chips');
    var layerChipsEl = panel.querySelector('#umap-layer-chips');
    var daySelect = panel.querySelector('#umap-day-select');
    var locateBtn = panel.querySelector('#umap-locate-btn');
    var fitBtn = panel.querySelector('#umap-fit-btn');

    function countryCodeToCityId(code) {
      if (code === 'AT') return 'vienna';
      if (code === 'SK') return 'bratislava';
      if (code === 'HU') return 'budapest';
      return 'other';
    }

    function getAllPois() {
      var list = basePois.slice();
      var savedRests = typeof window.__ATLAS_GET_RESTAURANTS__ === 'function'
        ? window.__ATLAS_GET_RESTAURANTS__()
        : [];

      savedRests.forEach(function (r) {
        if (typeof r.lat !== 'number' || typeof r.lng !== 'number') return;
        list.push({
          id: 'rest-' + r.id,
          name: r.name,
          category: 'restaurant',
          city: countryCodeToCityId(r.country),
          lat: r.lat,
          lng: r.lng,
          note: [r.address, r.note].filter(Boolean).join(' · ') || 'Restaurante guardado'
        });
      });

      return list;
    }

    function getFilteredPois() {
      var selectedDayNum = activeDay === 'ALL' ? null : Number(activeDay);
      return getAllPois().filter(function (poi) {
        if (!activeLayers[poi.category]) return false;
        if (activeCity !== 'ALL' && poi.city !== activeCity) return false;
        if (selectedDayNum !== null) {
          // Al filtrar por un día concreto, mostrar las paradas de ese día + alojamientos de esa ciudad
          if (poi.category === 'stay') {
            var dayObj = days.find(function (d) { return d.id === selectedDayNum; });
            return !dayObj || poi.city === dayObj.city;
          }
          if (poi.category === 'restaurant') {
            var dayObj2 = days.find(function (d) { return d.id === selectedDayNum; });
            return !dayObj2 || poi.city === dayObj2.city;
          }
          return poi.day === selectedDayNum;
        }
        return true;
      });
    }

    function createPinIcon(poi) {
      var meta = CATEGORY_META[poi.category] || CATEGORY_META.itinerary;
      var text = poi.category === 'itinerary' && activeDay !== 'ALL' && poi.order
        ? String(poi.order)
        : meta.short;
      return window.L.divIcon({
        className: 'umap-div-icon',
        html: '<div class="umap-pin" style="background:' + meta.color + ';"><span>' + escapeHtml(text) + '</span></div>',
        iconSize: [28, 28],
        iconAnchor: [14, 28],
        popupAnchor: [0, -28]
      });
    }

    function initMapIfNeeded() {
      if (map) {
        setTimeout(function () { map.invalidateSize(); }, 100);
        return;
      }

      if (typeof window.L === 'undefined') {
        mapEl.innerHTML =
          '<div class="restaurant-map-offline">El mapa requiere conexión a internet para cargarse, pero puedes ver todos los puntos del viaje en la lista inferior.</div>';
        return;
      }

      var initialCenter = cities[0] ? [cities[0].lat, cities[0].lon] : [48.2082, 16.3738];
      map = window.L.map(mapEl, {
        zoomControl: true,
        scrollWheelZoom: false
      }).setView(initialCenter, 12);

      window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19
      }).addTo(map);

      routeLayer = window.L.layerGroup().addTo(map);
      markersLayer = window.L.layerGroup().addTo(map);

      renderUnifiedMap(true);
      setTimeout(function () { map.invalidateSize(); }, 120);
    }

    function renderUnifiedMap(shouldFit) {
      var pois = getFilteredPois();
      countLabel.textContent =
        pois.length + (pois.length === 1 ? ' punto visible' : ' puntos visibles') +
        (activeDay !== 'ALL' ? ' · Ordenados por recorrido del día' : '');

      // Render lista inferior
      if (!pois.length) {
        listEl.innerHTML = '<li class="expense-empty">No hay puntos visibles con los filtros actuales. Activa alguna categoría o cambia de ciudad.</li>';
      } else {
        listEl.innerHTML = pois
          .map(function (poi) {
            var meta = CATEGORY_META[poi.category] || CATEGORY_META.itinerary;
            var badgeText = poi.category === 'itinerary' && activeDay !== 'ALL' && poi.order ? poi.order : meta.short;
            var prefix = [];
            if (poi.day) prefix.push('Día ' + poi.day);
            if (poi.time) prefix.push(poi.time);
            prefix.push(meta.label);
            var subText = prefix.join(' · ') + (poi.note ? ' — ' + poi.note : '');

            return (
              '<li class="umap-poi-row" data-umap-focus="' + escapeHtml(poi.id) + '">' +
                '<div class="umap-poi-left">' +
                  '<span class="umap-poi-badge" style="background:' + meta.color + ';">' + escapeHtml(badgeText) + '</span>' +
                  '<div style="min-width:0;flex:1;">' +
                    '<div class="umap-poi-title">' + escapeHtml(poi.name) + '</div>' +
                    '<div class="umap-poi-sub">' + escapeHtml(subText) + '</div>' +
                  '</div>' +
                '</div>' +
                '<a class="restaurant-maps-link" href="' + buildExternalMapsUrl(poi.lat, poi.lng, poi.name) + '" target="_blank" rel="noopener" data-stop-umap="true">Ir</a>' +
              '</li>'
            );
          })
          .join('');
      }

      if (!map || !markersLayer || typeof window.L === 'undefined') return;

      markersLayer.clearLayers();
      routeLayer.clearLayers();
      markerById.clear();

      var coords = [];
      pois.forEach(function (poi) {
        var meta = CATEGORY_META[poi.category] || CATEGORY_META.itinerary;
        var dayLine = [poi.day ? 'Día ' + poi.day : '', poi.time || '', meta.label].filter(Boolean).join(' · ');
        var popupHtml =
          '<div style="min-width:170px;font-family:-apple-system,BlinkMacSystemFont,sans-serif;">' +
            '<span style="font-size:11px;font-weight:700;color:' + meta.color + ';text-transform:uppercase;">' + escapeHtml(dayLine) + '</span>' +
            '<strong style="font-size:14px;display:block;margin:2px 0;">' + escapeHtml(poi.name) + '</strong>' +
            (poi.note ? '<div style="font-size:12px;color:#555;line-height:1.35;">' + escapeHtml(poi.note) + '</div>' : '') +
            '<a href="' + buildExternalMapsUrl(poi.lat, poi.lng, poi.name) + '" target="_blank" rel="noopener" style="display:inline-block;margin-top:7px;font-size:12px;font-weight:700;color:#0071E3;text-decoration:none;">Cómo llegar →</a>' +
          '</div>';

        var marker = window.L.marker([poi.lat, poi.lng], { icon: createPinIcon(poi) }).bindPopup(popupHtml);
        marker.addTo(markersLayer);
        markerById.set(poi.id, marker);
        coords.push([poi.lat, poi.lng]);
      });

      // Dibujar línea de ruta del día si hay un día seleccionado y la capa ruta está activa
      if (activeLayers.route && activeDay !== 'ALL') {
        var dayStops = pois
          .filter(function (p) { return p.day === Number(activeDay) && typeof p.order === 'number'; })
          .sort(function (a, b) { return a.order - b.order; })
          .map(function (p) { return [p.lat, p.lng]; });

        if (dayStops.length >= 2) {
          window.L.polyline(dayStops, {
            color: '#0071E3',
            weight: 3.5,
            opacity: 0.78,
            dashArray: '7, 7'
          }).addTo(routeLayer);
        }
      }

      if (!shouldFit) return;

      if (coords.length === 1) {
        map.flyTo(coords[0], 15, { duration: 0.6 });
      } else if (coords.length > 1) {
        map.fitBounds(coords, { padding: [36, 36], maxZoom: 15 });
      } else if (activeCity !== 'ALL') {
        var cityObj = cities.find(function (c) { return c.id === activeCity; });
        if (cityObj) map.flyTo([cityObj.lat, cityObj.lon], cityObj.zoom || 13, { duration: 0.6 });
      }
    }

    cityChipsEl.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-umap-city]');
      if (!btn) return;
      activeCity = btn.getAttribute('data-umap-city') || 'ALL';
      activeDay = 'ALL';
      if (daySelect) daySelect.value = 'ALL';
      cityChipsEl.querySelectorAll('[data-umap-city]').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
      renderUnifiedMap(true);
    });

    if (daySelect) {
      daySelect.addEventListener('change', function () {
        activeDay = daySelect.value;
        if (activeDay !== 'ALL') {
          var dayObj = days.find(function (d) { return String(d.id) === String(activeDay); });
          if (dayObj && dayObj.city) {
            activeCity = dayObj.city;
            cityChipsEl.querySelectorAll('[data-umap-city]').forEach(function (b) {
              b.classList.toggle('active', b.getAttribute('data-umap-city') === activeCity);
            });
          }
        }
        renderUnifiedMap(true);
      });
    }

    layerChipsEl.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-umap-layer]');
      if (!btn) return;
      var key = btn.getAttribute('data-umap-layer');
      activeLayers[key] = !activeLayers[key];
      btn.classList.toggle('active', activeLayers[key]);
      renderUnifiedMap(false);
    });

    listEl.addEventListener('click', function (e) {
      if (e.target.closest('[data-stop-umap]')) return;
      var row = e.target.closest('[data-umap-focus]');
      if (!row || !map) return;
      var id = row.getAttribute('data-umap-focus');
      var marker = markerById.get(id);
      if (marker) {
        map.flyTo(marker.getLatLng(), 16, { duration: 0.6 });
        marker.openPopup();
        mapEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });

    fitBtn.addEventListener('click', function () {
      renderUnifiedMap(true);
    });

    locateBtn.addEventListener('click', function () {
      if (!navigator.geolocation) {
        showToast('Tu navegador no permite geolocalización');
        return;
      }
      locateBtn.disabled = true;
      locateBtn.textContent = 'Ubicando...';
      navigator.geolocation.getCurrentPosition(
        function (pos) {
          locateBtn.disabled = false;
          locateBtn.textContent = 'Mi ubicación';
          var lat = pos.coords.latitude;
          var lng = pos.coords.longitude;
          if (map && window.L) {
            if (userLocMarker) map.removeLayer(userLocMarker);
            userLocMarker = window.L.circleMarker([lat, lng], {
              radius: 9,
              color: '#ffffff',
              weight: 3,
              fillColor: '#0071E3',
              fillOpacity: 1
            })
              .bindPopup('<strong>Tu ubicación actual</strong>')
              .addTo(map);
            map.flyTo([lat, lng], 15, { duration: 0.7 });
            userLocMarker.openPopup();
          }
        },
        function () {
          locateBtn.disabled = false;
          locateBtn.textContent = 'Mi ubicación';
          showToast('No se pudo obtener tu ubicación GPS');
        },
        { enableHighAccuracy: true, timeout: 10000 }
      );
    });

    // Sincronizar automáticamente cuando el usuario añade o borra restaurantes
    window.addEventListener('atlas:restaurants-updated', function () {
      renderUnifiedMap(false);
    });

    window.addEventListener('atlas:tab-changed', function (e) {
      if (e.detail && e.detail.tab === 'map') {
        setTimeout(function () {
          initMapIfNeeded();
          renderUnifiedMap(true);
        }, 80);
      }
    });

    renderUnifiedMap(false);
  }

  /* ======================================================================
     INICIALIZACIÓN GLOBAL DEL MÓDULO
     ====================================================================== */
  function initTripTools() {
    if (!document.body || document.body.dataset.toolsInitialized === 'true') return;
    document.body.dataset.toolsInitialized = 'true';

    injectStyles();
    var config = loadTripConfig();

    // 1. Conversor de divisas (barra superior + tarjeta en Gastos)
    initCurrencyModule(config);

    // 2. Crear pestañas y paneles de Mapa unificado y Tiempo justo tras Itinerario
    var tabList = document.querySelector('.trip-tabs-wrap .segmented-control');
    var mainContainer = document.querySelector('.trip-page-container');

    if (tabList && mainContainer) {
      var itineraryTabBtn = tabList.querySelector('[data-trip-tab="itinerary"]');

      var mapTabBtn = tabList.querySelector('[data-trip-tab="map"]');
      if (!mapTabBtn) {
        mapTabBtn = document.createElement('button');
        mapTabBtn.className = 'segment-btn';
        mapTabBtn.type = 'button';
        mapTabBtn.setAttribute('data-trip-tab', 'map');
        mapTabBtn.textContent = 'Mapa';
        if (itineraryTabBtn && itineraryTabBtn.nextSibling) {
          tabList.insertBefore(mapTabBtn, itineraryTabBtn.nextSibling);
        } else {
          tabList.appendChild(mapTabBtn);
        }
      }

      var weatherTabBtn = tabList.querySelector('[data-trip-tab="weather"]');
      if (!weatherTabBtn) {
        weatherTabBtn = document.createElement('button');
        weatherTabBtn.className = 'segment-btn';
        weatherTabBtn.type = 'button';
        weatherTabBtn.setAttribute('data-trip-tab', 'weather');
        weatherTabBtn.textContent = 'Tiempo';
        if (mapTabBtn.nextSibling) {
          tabList.insertBefore(weatherTabBtn, mapTabBtn.nextSibling);
        } else {
          tabList.appendChild(weatherTabBtn);
        }
      }

      var mapPanel = mainContainer.querySelector('.trip-tab-panel[data-panel="map"]');
      if (!mapPanel) {
        mapPanel = document.createElement('section');
        mapPanel.className = 'trip-tab-panel';
        mapPanel.setAttribute('data-panel', 'map');
        mapPanel.id = 'trip-unified-map-root';
        mainContainer.appendChild(mapPanel);
      }

      var weatherPanel = mainContainer.querySelector('.trip-tab-panel[data-panel="weather"]');
      if (!weatherPanel) {
        weatherPanel = document.createElement('section');
        weatherPanel.className = 'trip-tab-panel';
        weatherPanel.setAttribute('data-panel', 'weather');
        weatherPanel.id = 'trip-weather-root';
        mainContainer.appendChild(weatherPanel);
      }

      initUnifiedMapModule(mapPanel, config);
      initWeatherModule(weatherPanel, config);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initTripTools);
  } else {
    initTripTools();
  }
})();