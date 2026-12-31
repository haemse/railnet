(() => {
  const el = id => document.getElementById(id);
  const dialog = el('community-dialog');
  const form = el('community-form');
  const mode = () => form.elements['community-mode'].value;
  const layer = el('community-layer');
  const status = el('community-map-status');
  const feedback = el('community-feedback');
  let current = null, fix = null, viewport = null, request = 0, lastWindow = '';
  let busy = false, firstRunShown = false;

  function updateForm() {
    el('community-choices').hidden = mode() !== 'contributor';
    el('community-invite-field').hidden = current?.enrolled && el('community-url').value === current.url;
  }
  function open(firstRun) {
    if (dialog.open) return;
    form.elements['community-mode'].value = firstRun && !current.needsConfirmation ? 'contributor' : current.mode;
    el('community-url').value = current.url || '';
    el('community-model').checked = current.model;
    el('community-provider').checked = current.provider;
    el('community-invite').value = '';
    el('community-cancel').hidden = firstRun;
    feedback.textContent = current.needsConfirmation ? 'Bitte bestätige deine Auswahl erneut. Beim Mitmachen werden ab jetzt genaue Koordinaten übertragen.' : '';
    updateForm();
    dialog.showModal();
  }
  function receive(s) {
    const changed = s.url !== current?.url || s.onboarded !== current?.onboarded;
    current = s;
    el('community-status').textContent = s.status + (s.queued ? ' · ' + s.queued + ' warten lokal' : '');
    if (changed) {
      request++;
      lastWindow = '';
      communityLines = [];
      drawPast();
      void refresh();
    }
    if (!s.onboarded && !firstRunShown) {
      firstRunShown = true;
      open(true);
    }
  }
  form.onchange = updateForm;
  el('community-url').oninput = updateForm;
  el('community-cancel').onclick = () => dialog.close();
  el('community-edit').onclick = () => { if (current) open(!current.onboarded); };
  dialog.addEventListener('cancel', event => { if (busy || !current?.onboarded) event.preventDefault(); });
  form.onsubmit = async event => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    el('community-save').disabled = true;
    el('community-cancel').disabled = true;
    feedback.textContent = 'Wird gespeichert …';
    try {
      receive(await window.rail.community({ mode: mode(), url: el('community-url').value,
        invite: el('community-invite').value,
        model: el('community-model').checked, provider: el('community-provider').checked }));
      el('community-invite').value = '';
      dialog.close();
      void window.rail.communitySync();
    } catch (error) { feedback.textContent = error.message; }
    finally {
      busy = false;
      el('community-save').disabled = false;
      el('community-cancel').disabled = false;
    }
  };
  el('community-erase').onclick = async () => {
    if (!confirm('Eigene Community-Beiträge löschen und diese Einladung deaktivieren? Für weitere Beiträge brauchst du eine neue Einladung. Die lokalen Fahrtaufzeichnungen bleiben verfügbar.')) return;
    try { receive(await window.rail.communityErase()); }
    catch (error) { el('community-status').textContent = error.message; }
  };

  function lineFor(row) {
    const [y, x] = row.cell.split(':').map(Number);
    const lat = (y + 0.5) * 150 / 111320;
    const lon = (x + 0.5) * 150 / (111320 * Math.cos(lat * Math.PI / 180));
    const kinds = ['offline', 'poor', 'fair', 'good'];
    const count = kinds.reduce((sum, k) => sum + row[k], 0);
    if (!count) return null;
    const score = kinds.reduce((sum, k, i) => sum + i * row[k], 0) / count;
    const kind = kinds[Math.round(score)];
    return { ...row, community: true, kind, color: RailQuality.colors[kind],
      points: [[lat, lon - .0003], [lat, lon + .0003]] };
  }
  async function refresh(force = false) {
    if (!current?.onboarded || !current.url || !layer.checked) {
      status.textContent = !layer.checked ? 'Ausgeblendet' : 'Pilot-Server in den Einstellungen wählen.';
      return;
    }
    const p = following && fix ? fix : viewport || fix || map.getCenter();
    const lat = Math.floor(p.lat * 111320 / 38400);
    const lon = Math.floor((p.lon ?? p.lng) * 111320 * Math.cos(p.lat * Math.PI / 180) / 38400);
    const key = [lat, lon].join(':');
    if (!force && key === lastWindow) return;
    lastWindow = key;
    const generation = ++request;
    const rows = await window.rail.communityCoverage({lat:p.lat, lon:p.lon ?? p.lng}).catch(() => []);
    if (generation !== request || !layer.checked) return;
    communityLines = rows.map(lineFor).filter(Boolean);
    status.textContent = communityLines.length ? communityLines.length + ' Rasterwerte aus der Community' :
      'Für diese Region sind noch keine Community-Daten verfügbar.';
    drawPast();
  }
  layer.onchange = () => {
    request++;
    communityLines = [];
    drawPast();
    void refresh(true);
  };
  let manuallyBrowsing = false;
  map.on('dragstart', () => { manuallyBrowsing = true; });
  map.on('moveend', () => {
    if (!manuallyBrowsing) return;
    manuallyBrowsing = false;
    viewport = map.getCenter();
    void refresh();
  });
  window.railCommunityViewport = next => { viewport = next; void refresh(); };
  window.railCommunityPosition = next => { fix = next; void refresh(); };
  window.railCommunityState = receive;
  setInterval(() => { if (layer.checked) void refresh(true); }, 15 * 60000);
  window.rail.state().then(s => { if (s.community) receive(s.community); });
})();
