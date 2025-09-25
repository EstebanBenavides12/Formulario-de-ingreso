/* script.js - versión robusta para tomar la URL del profesor
   - Carga la URL: https://raw.githubusercontent.com/CesarMCuellarCha/apis/main/SENA-CTPI.matriculados.json
   - Detecta arrays dentro del JSON, extrae fichas y otros campos (sede, nivel, programa, estado, documento, nombre)
   - Rellena <select> de fichas y renderiza la tabla
   - Guarda en localStorage la ficha seleccionada (código, programa, nivel, estado)
*/

(() => {
  const DATA_URL = "https://raw.githubusercontent.com/CesarMCuellarCha/apis/main/SENA-CTPI.matriculados.json";

  // DOM
  const loginScreen = document.getElementById('login-screen');
  const appScreen = document.getElementById('app-screen');
  const loginForm = document.getElementById('login-form');
  const usernameInput = document.getElementById('username');
  const passwordInput = document.getElementById('password');
  const displayUsername = document.getElementById('display-username');
  const logoutBtn = document.getElementById('logout-btn');

  const fichaSelect = document.getElementById('ficha-select');
  const consultBtn = document.getElementById('consult-btn');
  const tablaBody = document.querySelector('#aprendices-table tbody');

  const messageBox = document.getElementById('message'); // opcional (puede ser null)
  const lsCodigo = document.getElementById('ls-codigo');
  const lsPrograma = document.getElementById('ls-programa');
  const lsNivel = document.getElementById('ls-nivel');
  const lsEstado = document.getElementById('ls-estado');

  // LocalStorage keys
  const LS_KEYS = {
    username: 'username',
    ficha_codigo: 'ficha_codigo',
    ficha_programa: 'ficha_programa',
    ficha_nivel: 'ficha_nivel',
    ficha_estado: 'ficha_estado'
  };

  let aprendices = []; // array final con los registros (objetos)

  /* ---------------- utilidades ---------------- */
  function showMessage(text) {
    if (messageBox) {
      messageBox.textContent = text;
      messageBox.classList.remove('hidden');
    } else {
      // si no existe el elemento, usamos console
      console.info('MESSAGE:', text);
    }
  }
  function hideMessage() {
    if (messageBox) { messageBox.textContent = ''; messageBox.classList.add('hidden'); }
  }

  function escapeHtml(unsafe) {
    if (unsafe === null || unsafe === undefined) return '';
    return String(unsafe)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  // Busca y devuelve el primer array que contenga objetos dentro del JSON (BFS)
  function findFirstArrayWithObjects(root) {
    const queue = [root];
    const visited = new Set();
    while (queue.length) {
      const node = queue.shift();
      if (!node || visited.has(node)) continue;
      visited.add(node);

      if (Array.isArray(node) && node.length > 0 && node.some(el => typeof el === 'object')) {
        return node;
      }
      if (typeof node === 'object') {
        for (const k of Object.keys(node)) {
          queue.push(node[k]);
        }
      }
    }
    return null;
  }

  // Extrae un valor de 'ficha' de un registro intentando distintas claves
  function extractFichaFromRecord(rec) {
    if (!rec || typeof rec !== 'object') return '';
    // primer intento: claves que contienen la palabra "ficha"
    for (const k of Object.keys(rec)) {
      if (k.toLowerCase().includes('ficha') && rec[k] !== null && rec[k] !== undefined && String(rec[k]).trim() !== '') {
        return String(rec[k]).trim();
      }
    }
    // segundo intento: claves que contienen 'codigo' o 'code'
    for (const k of Object.keys(rec)) {
      if ((k.toLowerCase().includes('codigo') || k.toLowerCase().includes('code')) && rec[k]) {
        return String(rec[k]).trim();
      }
    }
    // tercer intento: valor numérico con longitud plausible
    for (const k of Object.keys(rec)) {
      const v = rec[k];
      if (typeof v === 'string' && /^\d{4,10}$/.test(v.trim())) return v.trim();
      if (typeof v === 'number' && Number.isInteger(v)) return String(v);
    }
    return '';
  }

  // Extrae un campo genérico verificando keys candidatos (flexible)
  function extractField(rec, candidates) {
    if (!rec || typeof rec !== 'object') return '';
    // first exact key match (case-insensitive)
    const keys = Object.keys(rec);
    for (const name of candidates) {
      const keyExact = keys.find(k => k.toLowerCase() === name.toLowerCase());
      if (keyExact && rec[keyExact] != null) return rec[keyExact];
    }
    // second: key contains candidate
    for (const name of candidates) {
      const keyContains = keys.find(k => k.toLowerCase().includes(name.toLowerCase()));
      if (keyContains && rec[keyContains] != null) return rec[keyContains];
    }
    // nothing found
    return '';
  }

  /* ---------------- lógica fetch y procesamiento ---------------- */
  async function fetchDataAndProcess() {
    showMessage('Cargando datos remotos — intentando: ' + DATA_URL);
    try {
      const resp = await fetch(DATA_URL);
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const json = await resp.json();
      console.debug('JSON raw recibido:', json);

      // intentar usar el array directamente si viene como array
      let arr = null;
      if (Array.isArray(json)) {
        arr = json;
      } else {
        // buscar primer array de objetos dentro del JSON
        arr = findFirstArrayWithObjects(json);
      }

      if (!arr || arr.length === 0) {
        // No se encontró array; fallback: intentar interpretar si el objeto tiene una propiedad 'data' u 'aprendices'
        if (json && typeof json === 'object') {
          const possible = json.data || json.aprendices || json.matriculados || json.records;
          if (Array.isArray(possible) && possible.length > 0) arr = possible;
        }
      }

      if (!arr || arr.length === 0) {
        // si no encontramos datos válidos
        showMessage('No se detectó una lista de aprendices en el JSON remoto. Revisa la consola (F12).');
        console.error('No se detectó array de objetos dentro del JSON recibido del servidor.');
        aprendices = [];
        populateFichaOptions(); // vacía o deja aviso
        renderTable([]);
        return;
      }

      // Normalizamos: convertir cada elemento a objeto plano (no modificar)
      aprendices = arr.map(x => x || {});
      console.info('Registros detectados:', aprendices.length, 'Ejemplo:', aprendices[0]);
      hideMessage();
      populateFichaOptions();
      renderTable(aprendices); // mostrar todo por defecto
    } catch (err) {
      console.error('Error al fetch:', err);
      showMessage('Error al cargar datos remotos. Revisa la consola y la URL. (CORS, network o archivo inaccesible)');
      aprendices = [];
      populateFichaOptions();
      renderTable([]);
    }
  }

  // Llena el select de fichas encontradas en los registros
  function populateFichaOptions() {
    fichaSelect.innerHTML = '';
    if (!Array.isArray(aprendices) || aprendices.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = '-- No hay fichas en los datos --';
      fichaSelect.appendChild(opt);
      return;
    }
    const set = new Set();
    aprendices.forEach(rec => {
      const ficha = extractFichaFromRecord(rec);
      if (ficha) set.add(String(ficha).trim());
    });
    const fichas = Array.from(set);
    if (fichas.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = '-- No hay fichas detectadas --';
      fichaSelect.appendChild(opt);
      return;
    }
    // ordenar (numéricamente si posible)
    fichas.sort((a,b)=>{
      const na = Number(String(a).replace(/\D/g,'')) || 0;
      const nb = Number(String(b).replace(/\D/g,'')) || 0;
      return na - nb || String(a).localeCompare(b);
    });

    const defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.textContent = '-- Seleccionar ficha --';
    fichaSelect.appendChild(defaultOpt);

    fichas.forEach(f=>{
      const opt = document.createElement('option');
      opt.value = f;
      opt.textContent = f;
      fichaSelect.appendChild(opt);
    });
  }

  // Renderiza la tabla con los registros pasados
  function renderTable(lista) {
    tablaBody.innerHTML = '';
    if (!Array.isArray(lista) || lista.length === 0) {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td colspan="6" style="text-align:center; padding:18px;">No hay registros para mostrar</td>`;
      tablaBody.appendChild(tr);
      return;
    }

    lista.forEach(item => {
      // extraer campos flexiblemente
      const documento = extractField(item, ['documento','Documento','num_documento','identificacion','idDocumento']) || '';
      const nombre = extractField(item, ['nombre','Nombre','nombres','nombre_completo']) || '';
      const ficha = extractFichaFromRecord(item) || '';
      const programa = extractField(item, ['programa','Programa','nombrePrograma','nombre_programa','programa_formacion']) || '';
      const nivel = extractField(item, ['nivel','Nivel','nivel_formacion','nivelFormacion']) || '';
      const estado = extractField(item, ['estado','Estado','estadoFicha','estado_aprendiz']) || '';
      const sede = extractField(item, ['sede','Sede','centro','centro_formacion']) || '';

      const tr = document.createElement('tr');
      if (String(estado).toLowerCase().includes('retiro')) {
        tr.classList.add('retiro');
      }

      tr.innerHTML = `
        <td>${escapeHtml(documento)}</td>
        <td>${escapeHtml(nombre)}</td>
        <td>${escapeHtml(ficha)}</td>
        <td>${escapeHtml(programa)}</td>
        <td>${escapeHtml(nivel)}</td>
        <td>${escapeHtml(estado)} ${sede ? `(${escapeHtml(sede)})` : ''}</td>
      `;
      tablaBody.appendChild(tr);
    });
  }

  /* ---------------- eventos UI ---------------- */
  function showLoginIfNeeded() {
    const savedUser = localStorage.getItem(LS_KEYS.username);
    if (savedUser) {
      displayUsername.textContent = savedUser;
      loginScreen.classList.add('hidden');
      appScreen.classList.remove('hidden');
    } else {
      loginScreen.classList.remove('hidden');
      appScreen.classList.add('hidden');
    }
  }

  loginForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const nombre = usernameInput.value.trim();
    const pass = passwordInput.value.trim();
    if (!nombre) return alert('Ingresa nombre de usuario');
    if (pass !== 'adso3064975') return alert('Contraseña incorrecta');
    localStorage.setItem(LS_KEYS.username, nombre);
    displayUsername.textContent = nombre;
    loginScreen.classList.add('hidden');
    appScreen.classList.remove('hidden');
  });

  logoutBtn.addEventListener('click', () => {
    // eliminar solo las claves que usamos
    Object.values(LS_KEYS).forEach(k => localStorage.removeItem(k));
    showLoginIfNeeded();
    fichaSelect.innerHTML = '<option value="">-- Cargando fichas... --</option>';
    tablaBody.innerHTML = '';
    aprendices = [];
    hideMessage();
  });

  consultBtn.addEventListener('click', () => {
    const ficha = fichaSelect.value;
    if (!ficha) return alert('Selecciona primero una ficha.');
    // filtrar aprendices por ficha comparando de forma flexible
    const filtrados = aprendices.filter(r => {
      const f = extractFichaFromRecord(r);
      return String(f) === String(ficha);
    });
    renderTable(filtrados);

    if (filtrados.length > 0) {
      const first = filtrados[0];
      const codigoFicha = extractFichaFromRecord(first) || ficha;
      const programa = extractField(first, ['programa','Programa','nombrePrograma','programa_formacion']) || '';
      const nivel = extractField(first, ['nivel','Nivel']) || '';
      const estado = extractField(first, ['estado','Estado']) || '';

      localStorage.setItem(LS_KEYS.ficha_codigo, codigoFicha);
      localStorage.setItem(LS_KEYS.ficha_programa, programa);
      localStorage.setItem(LS_KEYS.ficha_nivel, nivel);
      localStorage.setItem(LS_KEYS.ficha_estado, estado);
      updateFichaDisplay();
    } else {
      // limpia LS si no hay registros
      localStorage.removeItem(LS_KEYS.ficha_codigo);
      localStorage.removeItem(LS_KEYS.ficha_programa);
      localStorage.removeItem(LS_KEYS.ficha_nivel);
      localStorage.removeItem(LS_KEYS.ficha_estado);
      updateFichaDisplay();
      alert('No se encontraron aprendices para la ficha seleccionada.');
    }
  });

  function updateFichaDisplay() {
    lsCodigo && (lsCodigo.textContent = localStorage.getItem(LS_KEYS.ficha_codigo) || '-');
    lsPrograma && (lsPrograma.textContent = localStorage.getItem(LS_KEYS.ficha_programa) || '-');
    lsNivel && (lsNivel.textContent = localStorage.getItem(LS_KEYS.ficha_nivel) || '-');
    lsEstado && (lsEstado.textContent = localStorage.getItem(LS_KEYS.ficha_estado) || '-');
  }

  /* ---------------- inicio ---------------- */
  showLoginIfNeeded();
  updateFichaDisplay();
  fetchDataAndProcess();

})();
