// ============================================================
// rx.js — "Write prescription" drawer with medicine name search
// Usage: Rx.open({ patientId, patientName, onSaved }) (doctors only)
// ============================================================
const Rx = {
  built: false,
  lineNo: 0,
  lines: [],
  opts: {},

  build() {
    if (this.built) return;
    this.built = true;
    const wrap = document.createElement('div');
    wrap.className = 'overlay drawer';
    wrap.id = 'rx-drawer';
    wrap.innerHTML = String(html`
      <form class="modal" id="rx-form" novalidate aria-labelledby="rx-title">
        <div class="modal-head"><h3 id="rx-title">New prescription</h3><button type="button" class="btn btn-ghost btn-sm" id="rx-close" aria-label="Close">×</button></div>
        <div class="modal-body stack">
          <div id="rx-error" class="form-error hidden" role="alert"></div>
          <p class="req-note">Fields marked <b>*</b> are required.</p>
          <div class="form-grid">
            <div class="field full" id="rx-patient-field"><label for="rx-patient">Patient</label><select class="select" id="rx-patient" name="patient_id" required data-msg="Choose the patient"></select></div>
            <div class="field"><label for="rx-valid">Valid for (days)</label><input class="input num" id="rx-valid" name="valid_days" type="number" inputmode="numeric" min="1" max="365" step="1" value="30" required></div>
            <div class="field"><label for="rx-notes">Notes for the patient</label><textarea class="textarea" id="rx-notes" name="notes" maxlength="1000" rows="2" placeholder="Rest, fluids, review in a week"></textarea></div>
          </div>
          <div class="stack" id="rx-lines"></div>
          <button type="button" class="btn btn-secondary btn-sm" id="rx-add" style="align-self:flex-start">${icon('plus')} Add medicine</button>
        </div>
        <div class="modal-foot" style="justify-content:space-between">
          <div><div class="small muted">Pharmacy bill estimate</div><strong class="num" id="rx-total">PKR 0</strong></div>
          <div class="row"><button type="button" class="btn btn-secondary" id="rx-cancel">Cancel</button><button class="btn" id="rx-save" type="submit">Save prescription</button></div>
        </div>
      </form>`);
    document.body.appendChild(wrap);
    $('#rx-close').onclick = $('#rx-cancel').onclick = () => Modal.close('rx-drawer');
    $('#rx-add').onclick = () => this.addLine();
    $('#rx-form').addEventListener('submit', (e) => { e.preventDefault(); this.save(); });
    $('#rx-lines').addEventListener('input', (e) => {
      const line = e.target.closest('.rx-line'); if (!line) return;
      if (e.target.classList.contains('rx-name')) { line.dataset.medicineId = ''; line.dataset.price = '0'; this.search(line, e.target.value); }
      this.recalc();
    });
    $('#rx-lines').addEventListener('click', (e) => {
      const item = e.target.closest('.combo-item');
      if (item) { this.pick(item.closest('.rx-line'), JSON.parse(item.dataset.med)); return; }
      const del = e.target.closest('.rx-del');
      if (del) { del.closest('.rx-line').remove(); this.recalc(); }
    });
    document.addEventListener('click', (e) => { if (!e.target.closest('.combo')) $$('.combo-list').forEach((l) => l.classList.add('hidden')); });
  },

  async open({ patientId = null, patientName = '', onSaved = null } = {}) {
    this.build();
    this.opts = { patientId, onSaved };
    Form.clear($('#rx-form'));
    $('#rx-lines').innerHTML = '';
    $('#rx-notes').value = '';
    $('#rx-valid').value = 30;
    const pf = $('#rx-patient-field');
    if (patientId) {
      pf.classList.add('hidden');
      $('#rx-patient').innerHTML = String(html`<option value="${patientId}">${patientName}</option>`);
    } else {
      pf.classList.remove('hidden');
      $('#rx-patient').innerHTML = '<option value="">Loading…</option>';
      try {
        const pats = await API.get('/patients');
        $('#rx-patient').innerHTML = '<option value="">Select a patient</option>' + pats.map((p) => html`<option value="${p.Patient_ID}">${p.Full_Name} (ID ${p.Patient_ID})</option>`).join('');
      } catch (e) { Toast.error(e.message); }
    }
    this.addLine();
    this.recalc();
    Modal.open('rx-drawer');
  },

  addLine() {
    const div = document.createElement('div');
    const n = ++this.lineNo;
    div.className = 'rx-line';
    div.dataset.medicineId = '';
    div.dataset.price = '0';
    div.innerHTML = String(html`
      <div class="field combo"><label for="rx${n}-n">Medicine name</label>
        <input class="input rx-name" id="rx${n}-n" name="medicine_name" autocomplete="off" maxlength="200" minlength="2" required placeholder="Search, for example Panadol or Amoxicillin">
        <div class="combo-list hidden"></div></div>
      <div class="form-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">
        <div class="field"><label for="rx${n}-d">Dose</label><input class="input rx-dose" id="rx${n}-d" name="dosage" maxlength="100" required placeholder="1 tablet"></div>
        <div class="field"><label for="rx${n}-f">How often</label><input class="input rx-freq" id="rx${n}-f" name="frequency" maxlength="100" list="rx-freqs" required placeholder="Twice daily"></div>
        <div class="field"><label for="rx${n}-u">For how long</label><input class="input rx-dur" id="rx${n}-u" name="duration" maxlength="100" required placeholder="7 days"></div>
        <div class="field"><label for="rx${n}-q">Quantity</label><input class="input num rx-qty" id="rx${n}-q" name="quantity" type="number" inputmode="numeric" min="1" max="1000" step="1" value="1" required></div>
      </div>
      <div class="row"><div class="field" style="flex:1"><label for="rx${n}-i">Instructions (optional)</label><input class="input rx-ins" id="rx${n}-i" name="instructions" maxlength="500" placeholder="After meals"></div>
        <button type="button" class="btn btn-ghost btn-sm rx-del" aria-label="Remove medicine" style="align-self:flex-end">${icon('x')}</button></div>
      <div class="hint rx-price"></div>`);
    $('#rx-lines').appendChild(div);
    if (!$('#rx-freqs')) {
      const dl = document.createElement('datalist'); dl.id = 'rx-freqs';
      dl.innerHTML = ['Once daily', 'Twice daily', 'Three times daily', 'Every 6 hours', 'Every 8 hours', 'Once at night', 'When needed'].map((o) => `<option>${o}</option>`).join('');
      document.body.appendChild(dl);
    }
    $('.rx-name', div).focus();
  },

  search: debounce(async function (line, q) {
    const list = $('.combo-list', line);
    if (q.trim().length < 2) { list.classList.add('hidden'); return; }
    try {
      const meds = await API.get('/medicines?q=' + encodeURIComponent(q.trim()));
      list.innerHTML = meds.length
        ? String(meds.map((m) => html`<div class="combo-item" data-med="${JSON.stringify(m)}"><span><strong>${m.Name}</strong> ${m.Strength || ''} <span class="muted small">${m.Form}${m.Generic_Name ? ' · ' + m.Generic_Name : ''}</span></span><span class="num small muted">${Fmt.currency(m.Unit_Price)}</span></div>`).map(String).join(''))
        : '<div class="combo-item muted">No match. The name you typed will be used as written.</div>';
      list.classList.remove('hidden');
    } catch { list.classList.add('hidden'); }
  }, 220),

  pick(line, m) {
    $('.rx-name', line).value = `${m.Name}${m.Strength ? ' ' + m.Strength : ''}`;
    line.dataset.medicineId = m.Medicine_ID;
    line.dataset.price = m.Unit_Price;
    $('.combo-list', line).classList.add('hidden');
    $('.rx-price', line).textContent = `${m.Form}${m.Generic_Name ? ', ' + m.Generic_Name : ''}. ${Fmt.currency(m.Unit_Price)} each.`;
    $('.rx-dose', line).focus();
    this.recalc();
  },

  recalc() {
    const total = $$('.rx-line', $('#rx-lines')).reduce((a, l) => a + Number(l.dataset.price || 0) * Number($('.rx-qty', l).value || 0), 0);
    $('#rx-total').textContent = Fmt.currency(total);
  },

  async save() {
    const patient_id = Number($('#rx-patient').value);
    const items = $$('.rx-line', $('#rx-lines')).map((l) => {
      const name = $('.rx-name', l).value.trim();
      const it = {
        dosage: $('.rx-dose', l).value.trim() || null, frequency: $('.rx-freq', l).value.trim() || null,
        duration: $('.rx-dur', l).value.trim() || null, instructions: $('.rx-ins', l).value.trim() || null,
        quantity: Number($('.rx-qty', l).value) || 1,
      };
      if (l.dataset.medicineId) it.medicine_id = Number(l.dataset.medicineId); else it.medicine_name = name;
      return { name, it };
    }).filter((x) => x.name).map((x) => x.it);
    if (!items.length) return Form.fail($('#rx-form'), new Error('Add at least one medicine.'));
    try {
      await withBusy($('#rx-save'), async () => {
        const r = await API.post('/prescriptions', { patient_id, items, valid_days: Number($('#rx-valid').value) || 30, notes: $('#rx-notes').value.trim() || null });
        Toast.success(r.bill_id ? `Prescription #${r.prescription_id} saved. Pharmacy bill #${r.bill_id} created.` : `Prescription #${r.prescription_id} saved.`);
        Modal.close('rx-drawer');
        if (this.opts.onSaved) this.opts.onSaved(r);
      });
    } catch (ex) { Form.fail($('#rx-form'), ex); }
  },
};
