// frontend/js/admin.js — admin helpers
async function loadDashboard(){
  try{
    const data = await API.get('/resources/dashboard');
    const grid = document.getElementById('occ-grid'); grid.innerHTML = '';
    data.department_occupancy.forEach(d=>{
      const card = document.createElement('div'); card.className='card';
      card.innerHTML = `<h4>${d.Department}</h4><div style="margin-top:8px">${d.Occupied_Beds}/${d.Total_Beds} beds</div>`;
      grid.appendChild(card);
    });
    const eq = document.getElementById('equip-list'); eq.innerHTML = data.equipment_summary.map(e=>`<div class="card">${e.Equipment_Type} · ${e.Total} total · ${e.In_Use} in use</div>`).join('');
    const adm = document.getElementById('admissions'); if (adm) adm.innerHTML = `<div class="card">Active Admissions: ${data.active_admissions}</div>`;
    await populateAdmitForm();
    await loadAdmissions();
  }catch(e){ Toast.error('Failed to load dashboard'); }
}

function logoutAdmin(){ Auth.clear(); window.location.href='login.html'; }

document.addEventListener('DOMContentLoaded', ()=>{ if(document.body.contains(document.getElementById('occ-grid'))){ Auth.requireAdmin(); loadDashboard(); } });

async function populateAdmitForm(){
  try{
    const docs = await API.get('/doctors');
    const patients = await API.get('/patients');
    const depts = await API.get('/resources/departments');
    
    const psel = document.getElementById('adm-patient');
    const dsel = document.getElementById('adm-doctor'); 
    const desel = document.getElementById('adm-dept');
    
    if(psel) { psel.innerHTML = '<option value=\"\">Select patient</option>' + patients.map(p=>`<option value=\"${p.Patient_ID}\">${p.Patient_ID} — ${p.Full_Name}</option>`).join(''); }
    if(dsel) { dsel.innerHTML = '<option value=\"\">Select doctor</option>' + docs.map(d=>`<option value=\"${d.Doctor_ID}\">${d.Full_Name} — ${d.Specialization}</option>`).join(''); }
    if(desel) { desel.innerHTML = '<option value=\"\">Select department</option>' + depts.map(d=>`<option value=\"${d.Department_ID}\">${d.Name}</option>`).join(''); }
  }catch(e){ console.warn('populateAdmitForm failed', e); }
}

async function admitPatient(){
  const pid = parseInt(document.getElementById('adm-patient').value);
  const doctor_id = parseInt(document.getElementById('adm-doctor').value);
  const department_id = parseInt(document.getElementById('adm-dept').value);
  const room_type = document.getElementById('adm-roomtype').value;
  const admission_type = document.getElementById('adm-type').value;
  const diagnosis = document.getElementById('adm-diagnosis').value;
  if(!pid||!doctor_id||!department_id||!diagnosis) return Toast.error('Please fill all required fields');
  try{
    const res = await API.post(`/patients/${pid}/admit`, { doctor_id, department_id, room_type, admission_type, diagnosis });
    Toast.success('Patient admitted: ' + res.admission_id);
    loadDashboard();
  }catch(e){ Toast.error(e.message||'Admit failed'); }
}

async function loadAdmissions(){
  try{
    const rows = await API.get('/resources/admissions/current');
    const el = document.getElementById('admissions-list');
    if(!el) return;
    el.innerHTML = rows.map(r=>`
      <div class="card" style="display:flex;justify-content:space-between;align-items:center">
        <div>
          <div><strong>#${r.Admission_ID}</strong> ${r.Patient_Name} · ${r.Department} · ${r.Room_Number} · Bed ${r.Bed_Number}</div>
          <div style="font-size:.85rem;color:var(--slate)">${r.Diagnosis}</div>
        </div>
        <div style="display:flex;gap:8px">
          <button class="btn" onclick="discharge(${r.Admission_ID})">Discharge</button>
          <button class="btn btn-primary" onclick="generateBill(${r.Admission_ID})">Generate Bill</button>
        </div>
      </div>`).join('');
  }catch(e){ Toast.error('Failed to load admissions'); }
}

async function discharge(admissionId){
  if(!confirm('Confirm discharge?')) return;
  try{
    await API.post(`/patients/admissions/${admissionId}/discharge`, { notes: 'Discharged via admin' });
    Toast.success('Discharged'); loadDashboard();
  }catch(e){ Toast.error('Discharge failed'); }
}

async function generateBill(admissionId){
  try{
    await API.post(`/billing/generate/${admissionId}`, { payment_method: 'Cash' });
    Toast.success('Bill generated'); loadDashboard();
  }catch(e){ Toast.error('Generate bill failed'); }
}
