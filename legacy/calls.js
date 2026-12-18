const RING_INTERVAL_MS = 2000;
const RING_TIMEOUT_MS = 8000;
const RING_TIMEOUT_DIFF_MS = 3500;
const TYPE_DELAY_MS = 14;

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function setPhoneButtons(html) {
  $('ph-btns').innerHTML = html;
}

function startCall() {
  if (phone || incidents.some(i => i.active)) return;

  const inc = build();
  phone = { inc, D: pick(DIAL[inc.kind]), R: shuffle(pick(REPSETS)) };

  const ph = $('phone');
  ph.hidden = false;
  ph.className = 'ring';
  $('ph-ico').textContent = '📞';
  $('ph-who').textContent = 'Połączenie przychodzące';
  $('ph-sub').textContent = 'Numer alarmowy 112';
  $('ph-log').innerHTML = '';
  setPhoneButtons(
    '<button data-ph="ans" class="act">Odbierz</button><button data-ph="rej">Odrzuć</button>'
  );

    SFX.ring();
  phone.rt = setInterval(SFX.ring, RING_INTERVAL_MS);
  phone.to = setTimeout(
    () => missed(false),
    RING_TIMEOUT_MS - Math.round(diff() * RING_TIMEOUT_DIFF_MS)
  );
  say('Dzwoni telefon alarmowy!');
}

function stopRing() {
  if (!phone) return;
  clearInterval(phone.rt);
  clearTimeout(phone.to);
}

// Wypisuje wypowiedź litera po literze; cls 'c' = dzwoniący (czytany głosem).
function bubble(cls, text, cb, pitch) {
  const log = $('ph-log');
  const d = document.createElement('div');
  d.className = 'b ' + cls;
  log.appendChild(d);
  if (cls === 'c') speak(text, pitch);

  const ph = phone;
  let n = 0;
  const iv = setInterval(() => {
    if (phone !== ph) return clearInterval(iv); // rozmowa zakończona
    d.textContent = text.slice(0, ++n);
    if (n % 3 === 0) SFX.blip();
    log.scrollTop = log.scrollHeight;
    if (n >= text.length) {
      clearInterval(iv);
      if (cb) cb();
    }
  }, TYPE_DELAY_MS);
}

function answer() {
  stopRing();
  SFX.pick();
  const { D, R } = phone;
  $('phone').className = '';
  $('ph-ico').textContent = '☎️';
  $('ph-who').textContent = D.who;
  $('ph-sub').textContent = 'Rozmowa w toku';
  setPhoneButtons('');
  bubble('c', pick(PRE) + D.open, () => {
    setPhoneButtons(
      R.map((r, k) => `<button data-ph="r" data-k="${k}">${r[0]}</button>`).join('')
    );
  }, D.p);
}
